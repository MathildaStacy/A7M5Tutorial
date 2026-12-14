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
