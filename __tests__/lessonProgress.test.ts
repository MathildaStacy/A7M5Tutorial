import React from 'react';
import {act, create, type ReactTestRenderer} from 'react-test-renderer';
import {lessons} from '../src/lessons/catalog';
import {afterSection, lessonPath, resumeSection, startIndex} from '../src/lessons/progress';
import {readLessonProgress, recordLessonSection, writeSetting} from '../src/data/db';
import {useAcademy} from '../src/camera/store';
import {LearnTab} from '../src/ui/LearnTab';
import {PhotoForm} from '../src/ui/PhotoReviewScreen';
import {Button, Txt} from '../src/ui/theme';
import type {TabProps} from '../src/ui/routes';

jest.mock('../src/data/db', () => ({
  readSetting: (_key: string, fallback: unknown) => fallback,
  readLessonProgress: jest.fn(),
  writeSetting: jest.fn(),
  recordLessonSection: jest.fn(),
}));
jest.mock('../src/data/learning', () => ({
  recordAttempt: jest.fn(),
  readLearning: () => ({mistakes: [], reviews: 0, topics: [], habits: []}),
}));
jest.mock('react-native', () => ({
  Modal: 'Modal',
  Pressable: 'Pressable',
  ScrollView: 'ScrollView',
  StyleSheet: {create: (styles: unknown) => styles},
  Text: 'Text',
  View: 'View',
}));
jest.mock('../src/ui/CameraStage', () => ({CameraViewport: () => null}));
jest.mock('../src/ui/PhotoReviewScreen', () => ({PhotoForm: () => null}));
jest.mock('@react-navigation/native', () => ({useFocusEffect: jest.fn()}));
jest.mock('lucide-react-native', () => ({
  ArrowUpRight: 'Arrow',
  Camera: 'Camera',
  ChevronRight: 'Chevron',
}));
jest.mock('react-native-safe-area-context', () => ({SafeAreaView: 'SafeAreaView'}));

const done = {complete: true, cursor: 1};
const full = {demo: done, read: done, practice: done, task: done};

test('全局找键满分保留，前一课四段完成后才解锁下一课', () => {
  const saved = {L1: {task: done}};
  const preview = lessonPath(lessons, saved)[1];
  expect(preview).toMatchObject({unlocked: false, completed: 0});
  expect(resumeSection(preview, 'task')).toBe('demo');
  const path = lessonPath(lessons, {...saved, L0: full});
  expect(path[1]).toMatchObject({unlocked: true, completed: 1, next: 'demo'});
  expect(path[2].unlocked).toBe(false);
  expect(resumeSection(path[1], 'task')).toBe('demo');
});

test('跳过已完成的段，补完后展示通关入口，重学按原顺序', () => {
  const [entry] = lessonPath(lessons, {L0: {read: done, task: done}});
  expect(afterSection(entry, 'demo')).toBe('practice');
  expect(afterSection(entry, 'practice')).toBe('demo');
  const [last] = lessonPath(lessons, {L0: {...full, read: undefined}});
  expect(afterSection(last, 'read')).toBe('task');
  const path = lessonPath(lessons, Object.fromEntries(lessons.map((lesson) => [lesson.id, full])));
  expect(path.every((item) => item.unlocked && !item.next)).toBe(true);
  expect(afterSection(path[0], 'demo')).toBe('read');
});

test('旧版练习断点不会越界，重做从第一题开始', () => {
  for (const [cursor, expected] of [
    [-1, 0],
    [1.5, 0],
    [12, 7],
    [5, 5],
  ]) {
    expect(startIndex({practice: {cursor, complete: false}}, 'practice', 8)).toBe(expected);
  }
  expect(startIndex(full, 'practice', 8)).toBe(0);
});

let view: ReactTestRenderer;
async function mount() {
  await act(async () => {
    view = create(React.createElement(LearnTab, {} as TabProps<'学习'>));
  });
}
function button(label: string) {
  return view.root.findAllByType(Button).find((node) => node.props.children === label);
}
async function press(label: string) {
  await act(async () => button(label)!.props.onPress());
}
afterEach(async () => {
  if (view) await act(async () => view.unmount());
  useAcademy.setState({lesson: null});
  jest.clearAllMocks();
});

test('查看任务不覆盖练习断点，错题可重做或继续，进入下一题才写进度', async () => {
  jest.mocked(readLessonProgress).mockReturnValue({
    L0: {demo: done, read: done, practice: {cursor: 4, complete: false}},
  });
  await mount();
  await press('查看任务');
  await press('返回学习');
  expect(writeSetting).not.toHaveBeenCalled();
  await press('继续练习 · 第 5 / 8 题');
  const question = lessons[0].sections[2].items[4];
  if (question.type !== 'choice') throw new Error('本题应为选择题');
  await press(question.options[(question.answer + 1) % question.options.length]);
  await press('重做这题');
  expect(recordLessonSection).not.toHaveBeenCalled();
  await press(question.options[(question.answer + 1) % question.options.length]);
  await press('下一题');
  expect(recordLessonSection).toHaveBeenCalledWith('L0', 'practice', 5, false);
});

test('预习不保存书签或答题进度，不从未解锁的任务发起计分', async () => {
  jest.mocked(readLessonProgress).mockReturnValue({});
  useAcademy.setState({lesson: 'L1'});
  await mount();
  await press('下一步');
  await press('任务');
  expect(button('开始十题找键')).toBeUndefined();
  expect(writeSetting).not.toHaveBeenCalled();
  expect(recordLessonSection).not.toHaveBeenCalled();
});

test('补完最后缺的段后可直接进入已解锁的下一课', async () => {
  jest.mocked(readLessonProgress).mockReturnValue({L0: {...full, read: undefined}});
  await mount();
  await press('阅读讲义');
  jest.mocked(readLessonProgress).mockReturnValue({L0: full});
  await press('读完，进入任务');
  expect(recordLessonSection).toHaveBeenCalledWith('L0', 'read', 1, true);
  await press('进入下一课');
  expect(useAcademy.getState().lesson).toBe('L1');
  expect(button('下一步')).toBeDefined();
});

test('选图后返回学习、切换章节、进入下一课都要先让照片页检查未保存内容', async () => {
  jest.mocked(readLessonProgress).mockReturnValue({L0: full});
  useAcademy.setState({lesson: 'L0'});
  await mount();
  await press('任务 ✓');
  const guard = jest.fn();
  view.root.findByType(PhotoForm).props.exitRef.current = guard;
  await press('任务 ✓');
  expect(guard).not.toHaveBeenCalled();
  await press('返回学习');
  await press('讲义 ✓');
  await press('进入下一课');
  expect(guard).toHaveBeenCalledTimes(3);
  expect(useAcademy.getState().lesson).toBe('L0');
  await act(async () => guard.mock.calls[2][0]());
  expect(useAcademy.getState().lesson).toBe('L1');
});

test.each([
  ['L2', 4, '回放 2/2　倍率 2×'],
  ['L4', 4, '光圈已开到 F2.8，仍然欠曝'],
] as const)('预习 %s 时演示卡展示实际的回放或测光状态', async (id, index, text) => {
  jest.mocked(readLessonProgress).mockReturnValue({});
  useAcademy.setState({lesson: id});
  await mount();
  for (let i = 0; i < index; i++) await press('下一步');
  expect(view.root.findAllByType(Txt).some((n) => String(n.props.children).includes(text))).toBe(
    true,
  );
  expect(recordLessonSection).not.toHaveBeenCalled();
});
