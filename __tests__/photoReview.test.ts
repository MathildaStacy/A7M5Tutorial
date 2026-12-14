import {evaluatePhotos, type PreparedPhoto} from '../src/ai/photoReview';
import type {AiService} from '../src/ai/types';
import type {FetchLike} from '../src/ai/http';
import {lessons} from '../src/lessons/catalog';
import {addPhotos} from '../src/photo/selection';

const service: AiService = {
  id: 'local',
  model: 'shutter-mock',
  protocol: 'anthropic',
  baseUrl: 'http://localhost',
  disabled: [],
  effort: 'medium',
};
const photo: PreparedPhoto = {
  jpeg: 'QUJD',
  width: 600,
  height: 400,
  format: 'image/jpeg',
  exif: {camera: 'ILCE-7M5', iso: 100, GPSLatitude: 'private', serial: 'secret'},
  histogram: {p50: 100, unknown: 42},
};
const task = lessons[0].sections[3];
const evaluate = (fetchImpl: FetchLike, photos = [photo], course = true) =>
  evaluatePhotos(
    photos,
    course ? task : undefined,
    '',
    service,
    '',
    new AbortController().signal,
    () => {},
    () => {},
    fetchImpl,
  );

test('补选保留原有照片和成功项，跳过同 URI、相同缩图、损坏文件和超出数量的照片', async () => {
  const original = [{...photo, uri: '1'}];
  const prepare = jest.fn(async (uri: string) => {
    if (uri === 'bad') throw new Error('unreadable');
    return {...photo, jpeg: uri === 'copy' ? photo.jpeg : uri};
  });
  const {photos, notice} = await addPhotos(
    original,
    ['1', 'bad', 'copy', '2', '2', '3', '4'].map((uri) => ({uri})),
    3,
    prepare,
    new AbortController().signal,
  );
  expect(original).toHaveLength(1);
  expect(photos.map((p) => p.uri)).toEqual(['1', '2', '3']);
  expect(prepare.mock.calls.flat()).toEqual(['bad', 'copy', '2', '3']);
  expect(notice).toMatch(/3 张重复.*1 张无法读取.*1 张未添加/);
});

test('预处理途中离开时不再解码后续照片', async () => {
  const controller = new AbortController();
  const prepare = jest.fn(async () => {
    controller.abort();
    return photo;
  });
  const result = await addPhotos([], [{uri: '1'}, {uri: '2'}], 4, prepare, controller.signal);
  expect(prepare).toHaveBeenCalledTimes(1);
  expect(result.photos).toEqual([]);
});

test('自由复盘只发送允许的拍摄数据，按用户最终顺序排列，不提供课程验收工具', async () => {
  const fetchImpl = jest.fn<ReturnType<FetchLike>, Parameters<FetchLike>>(async () => ({
    status: 200,
    text: async () => JSON.stringify({content: [], stop_reason: 'end_turn'}),
  }));
  const a = {...photo, uri: 'file:///album', jpeg: 'REVG', exif: {iso: 200}};
  await expect(evaluate(fetchImpl, [a, photo], false)).rejects.toThrow('未返回完整');
  const body = JSON.parse(fetchImpl.mock.calls[0][1].body);
  const [first, second, prompt] = body.messages[0].content;
  expect([first.source.data, second.source.data]).toEqual([a.jpeg, photo.jpeg]);
  const metadata = JSON.parse(prompt.text.split('照片数据（按图序）：')[1]);
  expect(metadata[0].exif).toEqual({iso: 200});
  expect(metadata[1].exif).toEqual({camera: 'ILCE-7M5', iso: 100});
  expect(metadata[1].histogram).toEqual({p50: 100});
  expect(prompt.text).not.toContain(a.uri);
  expect(body.tools.map((tool: {name: string}) => tool.name)).not.toContain('grade_task');
});

test.each(['grade_task', 'submit_review'])(
  '后续 %s 参数无效时不能沿用旧的通过结论',
  async (name) => {
    const review = {
      title: '杯子',
      fixes: [],
      goods: [],
      tags: [],
      scores: ['exposure', 'focus', 'light'].map((dimension) => ({dimension, score: 4})),
    };
    const calls = [
      {name: 'submit_review', input: review},
      {name: 'grade_task', input: {passed: true, summary: '通过', unmet: []}},
      {name, input: {}},
    ];
    let round = 0;
    const transport: FetchLike = async () => {
      const call = calls[round++];
      const content = call ? [{type: 'tool_use', id: 'tool' + round, ...call}] : [];
      return {
        status: 200,
        text: async () => JSON.stringify({content, stop_reason: call ? 'tool_use' : 'end_turn'}),
      };
    };
    await expect(evaluate(transport)).rejects.toThrow('未返回完整');
    expect(round).toBe(4);
  },
);

test('开箱任务按原图的格式验收，HEIF 即使生成了 JPEG 缩图也不上传', async () => {
  const transport = jest.fn();
  await expect(evaluate(transport, [{...photo, format: 'image/heif'}])).rejects.toThrow('JPEG');
  expect(transport).not.toHaveBeenCalled();
});

const {message} = require('../scripts/mock-ai.cjs');
const mockReview = async (exifs: PreparedPhoto['exif'][], level?: number) => {
  const requests: string[] = [];
  const transport: FetchLike = async (_url, init) => {
    requests.push(init.body);
    return {status: 200, text: async () => JSON.stringify(message(JSON.parse(init.body), true))};
  };
  const lesson = level === undefined ? undefined : lessons[level];
  const report = await evaluatePhotos(
    exifs.map((exif, i) => ({...photo, exif, jpeg: ['QUJD', 'REVG', 'R0hJ', 'SktM'][i]})),
    lesson?.sections[3],
    '',
    service,
    '',
    new AbortController().signal,
    () => {},
    () => {},
    transport,
    {lessonId: lesson?.id, learningSummary: '上次练习过构图'},
  );
  return {report, requests};
};

test('模型判过但光圈明显不符时保留 AI 点评，课程不通过且不增加模型请求', async () => {
  const exifs = [{aperture: 2.8}, {aperture: 5.6}];
  const {report, requests} = await mockReview(exifs, 3);
  expect(report.review.fixes).toHaveLength(1);
  expect(report.review.goods).toHaveLength(1);
  expect(report.grade?.passed).toBe(false);
  expect(report.grade?.unmet).toEqual([lessons[3].sections[3].ai_rubric![0]]);
  expect(report.grade?.summary).toContain('F5.6');
  expect(report.grade?.summary).not.toContain('通过');
  expect(requests).toHaveLength(3);
  expect(requests[0]).toContain('上次练习过构图');
  expect(requests[0]).toContain('本机核对提示');
  const free = await mockReview(exifs);
  expect(free.report.grade).toBeNull();
  expect(free.requests[0]).not.toContain('本机核对提示');
});

test('只汇总有效档位与镜头焦段，保留重复观测，未知 EXIF 不写入报告', async () => {
  const {report} = await mockReview([
    {mode: ' m ', focal_length: 24, serial: 'abc', gps: 'unknown'},
    {mode: 'M', focal_length: 39.6},
    {mode: 'P', focal_length: 70},
    {mode: 'AUTO', focal_length: 70.1},
  ]);
  expect(report.capture).toEqual({modes: ['M', 'M', 'P'], focalLengths: [24, 40, 70]});
  const empty = await mockReview([{mode: '?', focal_length: NaN}, {focal_length: 23.9}, {}]);
  expect(empty.report).not.toHaveProperty('capture');
});

test.each([true, false])(
  '同一复盘有矛盾验收结论时不写入通过记录，首个结论通过为 %s',
  async (firstPass) => {
    const grade = (passed: boolean) => ({
      name: 'grade_task',
      input: {passed, summary: passed ? '通过' : '重拍', unmet: passed ? [] : [task.ai_rubric![1]]},
    });
    const calls = [
      {
        name: 'submit_review',
        input: {
          title: '杯子',
          fixes: [],
          goods: [],
          tags: [],
          scores: ['exposure', 'focus', 'light'].map((dimension) => ({dimension, score: 4})),
        },
      },
      grade(firstPass),
      grade(!firstPass),
      grade(true),
    ];
    let round = 0;
    const transport: FetchLike = async () => {
      const content =
        round++ === 0 ? calls.map((call, i) => ({type: 'tool_use', id: 't' + i, ...call})) : [];
      return {
        status: 200,
        text: async () =>
          JSON.stringify({content, stop_reason: content.length ? 'tool_use' : 'end_turn'}),
      };
    };
    await expect(evaluate(transport)).rejects.toThrow('未返回完整');
    expect(round).toBe(2);
  },
);
