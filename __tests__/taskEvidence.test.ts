import {adviceFor, reconcileGrade, taskConflicts} from '../src/ai/taskEvidence';
import type {PreparedPhoto} from '../src/ai/photoReview';
import {lessons} from '../src/lessons/catalog';

const check = (level: number, ...photos: PreparedPhoto['exif'][]) => {
  const {id, sections} = lessons[level];
  return taskConflicts(
    id,
    sections[3],
    photos.map((exif) => ({exif})),
  );
};

test('L0 只拦截已知的其他机型，空值和无法识别的机型留给教练判断', () => {
  for (const camera of ['SONY ILCE-7M5', ' ilce-7m5 ', null, '未知', 'ILCE-UNKNOWN'])
    expect(check(0, {camera})).toEqual([]);
  for (const camera of ['ILCE-7M4', 'iPhone 16 Pro', 'Canon EOS R6', 'Nikon Z 8'])
    expect(check(0, {camera})[0].criterion).toBe(lessons[0].sections[3].ai_rubric![0]);
});

test('L2 逐张核对 M、A、S，P、AUTO 和未知代码不触发本机否决', () => {
  expect(check(2, {mode: 'P'}, {mode: 'AUTO'}, {mode: 9}, {})).toEqual([]);
  const issues = check(2, {mode: 'A'}, {mode: 'S'}, {}, {mode: 'M'});
  expect(issues).toHaveLength(1);
  expect(issues[0].advice).toMatch(/照片 1 为 A.*照片 2 为 S.*照片 4 为 M/);
  expect(reconcileGrade({passed: true, summary: '通过', unmet: []}, issues).unmet).toEqual([
    lessons[2].sections[3].ai_rubric![0],
  ]);
});

test('L3 不限顺序，兼容真实拨盘的 1/3 档标称值与缺失数据', () => {
  for (const [a, b] of [
    [11, 2.8],
    [3.2, 13],
    [10, 2.5],
    [null, 11],
    [0, NaN],
  ])
    expect(check(3, {aperture: a}, {aperture: b})).toEqual([]);
  for (const [a, b] of [
    [2.8, 2.8],
    [10, 13],
    [3.5, 11],
    [2.8, 9],
    [14, null],
  ])
    expect(check(3, {aperture: a}, {aperture: b})[0].criterion).toContain('F11');
});

test('L4 人像光圈和流水快门按图序核对，F4、1/4 秒达标，未知值不会误判', () => {
  expect(check(4, {mode: 'A', aperture: 4}, {mode: 'S', shutter_seconds: 0.25})).toEqual([]);
  expect(check(4, {mode: '?', aperture: 2.8}, {mode: 'S', shutter_seconds: 1})).toEqual([]);
  expect(check(4, {mode: '?', aperture: null}, {mode: '?', shutter_seconds: 0})).toEqual([]);
  expect(check(4, {mode: 'M'}, {mode: 'P'})).toHaveLength(2);
  const issues = check(4, {aperture: 5.6}, {shutter_seconds: 1 / 125});
  expect(issues.map((issue) => issue.criterion)).toEqual(
    lessons[4].sections[3].ai_rubric!.slice(0, 2),
  );
  expect(issues[0].advice).toContain('F5.6');
  expect(issues[1].advice).toContain('1/125 秒');
  const reversed = check(4, {mode: 'S'}, {mode: 'A'});
  expect(adviceFor(reversed)).toHaveLength(1);
  expect(adviceFor(reversed)[0]).toContain('移到第一张');
});

test('L5 不猜测对焦模式，AI 已有的失败反馈和判定原文完整保留', () => {
  expect(check(5, {focus_mode: null}, {focus_mode: '?'})).toEqual([]);
  const issues = check(5, {focus_mode: 'AF-C'}, {focus_mode: 'AF-S'});
  expect(issues[0].advice).toContain('照片 2');
  const rubric = lessons[5].sections[3].ai_rubric!;
  const grade = {passed: false, unmet: [rubric[1]], summary: '眼部虚焦'};
  expect(reconcileGrade(grade, [])).toEqual(grade);
  const combined = reconcileGrade(grade, issues);
  expect(combined.passed).toBe(false);
  expect(combined.summary).toContain(grade.summary);
  expect(combined.summary).toContain('AF-C');
  expect(combined.unmet).toEqual([rubric[1], rubric[0]]);
});
