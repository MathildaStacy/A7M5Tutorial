import React from 'react';
import {act, create, type ReactTestRenderer} from 'react-test-renderer';
import {initialCamera} from '../src/camera/state';
import {lessons} from '../src/lessons/catalog';
import {exposureIssue, exposureMatches, type Question} from '../src/lessons/engine';
import {CameraViewport} from '../src/ui/CameraStage';
import {LessonPractice} from '../src/ui/LessonPractice';
import {Button, Txt} from '../src/ui/theme';

jest.mock('../src/ui/CameraStage', () => ({CameraViewport: () => null}));

const questions = lessons.map((lesson) => lesson.sections[2].items);
const onAttempt = jest.fn(),
  onAdvance = jest.fn();
let view: ReactTestRenderer;
async function mount(items: Question[], start = 0) {
  await act(async () => {
    view = create(
      React.createElement(LessonPractice, {
        items,
        start,
        onAttempt,
        onAdvance,
        finishLabel: '回到错题本',
      }),
    );
  });
}
const button = (text: string) =>
  view.root
    .findAllByType(Button)
    .find(({props}) => props.children === text || props.label === text);
async function press(text: string) {
  const target = button(text)!;
  expect(target.props.disabled).toBeFalsy();
  await act(async () => target.props.onPress());
}
const pick = async (id: string) => {
  await act(async () => view.root.findByType(CameraViewport).props.onPick(id));
};
const feedback = () =>
  view.root
    .findAllByType(Txt)
    .map((t) => t.props.children)
    .join('');

afterEach(async () => {
  if (view) await act(async () => view.unmount());
  jest.clearAllMocks();
});

test('找键和选择题分别上报每次答案，重做本身不计作答，错题仍可继续', async () => {
  await mount(questions[0], 3);
  await pick('shutter');
  expect(feedback()).toContain('取景器右侧');
  expect(button('重做这题')?.props.primary).toBe(true);
  await press('重做这题');
  await pick('diopter');
  await press('下一题');
  await press('打开菜单');
  await press('下一题');
  expect(onAttempt.mock.calls).toEqual([
    [3, false],
    [3, true],
    [4, false],
  ]);
  expect(onAdvance.mock.calls).toEqual([[4], [5]]);
});

test('模式转盘中间档位不算答错，显式检查和达到目标时才记录', async () => {
  await mount([questions[1][10]]);
  await press('顺时针一格');
  expect(onAttempt).not.toHaveBeenCalled();
  await press('检查操作');
  expect(feedback()).toContain('目前是 P 档');
  await press('顺时针一格');
  expect(onAttempt.mock.calls).toEqual([
    [0, false],
    [0, true],
  ]);
  await press('回到错题本');
  expect(onAdvance).toHaveBeenCalledWith(1);
});

test('C3 的待选值须先确认，重新打开时不重复记对', async () => {
  await mount([questions[5][4]]);
  await press('按下 C3 自定义键');
  await press('下一项');
  expect(button('检查操作')).toBeUndefined();
  expect(onAttempt).not.toHaveBeenCalled();
  await press('确认选择');
  expect(onAttempt.mock.calls).toEqual([[0, true]]);
  await press('按下 C3 自定义键');
  expect(button('回到错题本')).toBeUndefined();
  expect(onAttempt).toHaveBeenCalledTimes(1);
});

test('ISO 可调时说明自动 ISO 实际选择，调节过程不报错', async () => {
  await mount([questions[3][7]]);
  await press('检查曝光');
  expect(feedback()).toContain('还要调亮');
  expect(button('检查曝光')?.props.disabled).toBe(true);
  await press('ISO减少一格');
  expect(onAttempt.mock.calls).toEqual([[0, false]]);
  await press('检查曝光');
  expect(onAttempt.mock.calls).toEqual([
    [0, false],
    [0, true],
  ]);
  expect(feedback()).toContain('相机自动选了 ISO 800');
});

test('L4 逆光题按显示精度判定，补偿 3–5 格均正确，范围外不通过', () => {
  const q = questions[4][6];
  if (q.type !== 'set_exposure') throw new Error('应为曝光题');
  for (let steps = 2; steps <= 6; steps++) {
    const settings = {
      ...initialCamera(),
      ...q.start,
      mode: q.mode,
      scene_ev: q.scene_ev,
      ev: steps / 3,
    };
    expect(exposureMatches(settings, q.goal)).toBe(steps >= 3 && steps <= 5);
  }
});

test('测光正常时仍须检查景深与快门速度，提示具体未达标项', () => {
  for (const i of [4, 5]) {
    const q = questions[4][i];
    if (q.type !== 'set_exposure') throw new Error('应为曝光题');
    const settings = {...initialCamera(), ...q.start, mode: q.mode, scene_ev: q.scene_ev};
    expect(exposureIssue(settings, q.goal)).toContain(i === 4 ? '收小光圈' : '快门加快到 1/1000');
  }
});

test('连续点同一选项或同一个机身部件不会把一次失误重复记入错题本', async () => {
  await mount(questions[0], 3);
  await pick('shutter');
  await pick('shutter');
  expect(onAttempt.mock.calls).toEqual([[3, false]]);
  await pick('diopter');
  await press('下一题');
  await press('打开菜单');
  await press('打开菜单');
  expect(onAttempt.mock.calls).toEqual([
    [3, false],
    [3, true],
    [4, false],
  ]);
  await press('重做这题');
  await press('打开菜单');
  expect(onAttempt.mock.calls).toHaveLength(4);
});
