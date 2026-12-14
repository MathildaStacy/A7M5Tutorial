import React from 'react';
import {Modal} from 'react-native';
import {act, create, type ReactTestRenderer} from 'react-test-renderer';
import type {Report} from '../src/ai/photoReview';
import {lessons} from '../src/lessons/catalog';
import {
  clearReports,
  db,
  readLessonProgress,
  recordLessonSection,
  saveReport,
} from '../src/data/db';
import {
  clearMistakes,
  describeLearning,
  learningFor,
  readLearning,
  recordAttempt,
  setSharing,
} from '../src/data/learning';
import {LearnTab} from '../src/ui/LearnTab';
import {Button, Txt} from '../src/ui/theme';
import type {TabProps} from '../src/ui/routes';

jest.mock('@op-engineering/op-sqlite', () => require('./support/sqlite'));
jest.mock('@react-navigation/native', () => ({useFocusEffect: jest.fn()}));
jest.mock('react-native-safe-area-context', () => ({SafeAreaView: require('react-native').View}));
jest.mock('lucide-react-native', () => ({
  ArrowUpRight: () => null,
  Camera: () => null,
  ChevronRight: () => null,
}));
jest.mock('../src/ui/CameraStage', () => ({CameraViewport: () => null}));
jest.mock('../src/ui/PhotoReviewScreen', () => ({PhotoForm: () => null}));

const report = (tags: string[]): Report => ({
  review: {title: '不能写入摘要的原始评语', tags, scores: [], fixes: [], goods: []},
  grade: null,
});
beforeEach(() => {
  db().executeSync('DELETE FROM settings');
  db().executeSync('DELETE FROM lesson_progress');
  clearReports();
});

test('54 道课内练习逐题记录，按次数排序，未解锁不显示，清空不修改进度', () => {
  for (const lesson of lessons)
    lesson.sections[2].items.forEach((_, i) => recordAttempt(lesson, i, false));
  expect(readLearning().mistakes).toHaveLength(8);
  for (const lesson of lessons) {
    for (const section of ['demo', 'read', 'practice', 'task'] as const)
      recordLessonSection(lesson.id, section, 1, true);
  }
  recordAttempt(lessons[4], 3, false);
  const data = readLearning();
  expect(data.mistakes).toHaveLength(54);
  expect(data.mistakes[0]).toMatchObject({lesson: {id: 'L4'}, index: 3, count: 2});
  expect(data.mistakes[1].count).toBe(1);
  expect(data.completed).toBe(6);
  expect(data.passed).toBe(5);
  expect(data.next).toBeUndefined();
  expect(describeLearning(data).split('待复习')).toHaveLength(4);
  clearMistakes();
  expect(readLearning()).toMatchObject({mistakes: [], completed: 6, passed: 5});
});

test('只统计最近十份复盘，按报告去重，档位与焦距分别计数，兼容没有参数的旧版评语', () => {
  saveReport(report(['missed_focus']));
  for (let i = 0; i < 8; i++) saveReport(report(['other', 'model string']));
  saveReport({
    ...report(['camera_shake', 'camera_shake', 'underexposed']),
    capture: {modes: ['S', 'A'], focalLengths: [24, 35, 40]},
  });
  saveReport({...report(['camera_shake']), capture: {modes: ['S'], focalLengths: [48, 70]}});
  const data = readLearning();
  expect(data.reviews).toBe(10);
  expect(data.topics.map((t) => [t.label, t.count])).toEqual([
    ['手抖', 2],
    ['欠曝', 1],
  ]);
  expect(data.habits).toEqual(['S 档 2/3 张', '35–49mm 3/5 张']);
  expect(describeLearning(data)).not.toMatch(/原始评语|model string/);
  clearReports();
  expect(readLearning()).toMatchObject({reviews: 0, topics: [], habits: []});
});

test('学习摘要默认关闭，按协议和地址区分，关闭后不再返回', () => {
  const id = 'anthropic@https://abc.example';
  expect(learningFor(id)).toBeUndefined();
  setSharing(id, true);
  expect(learningFor(id)).toContain('当前 L0');
  expect(learningFor('openai@https://abc.example')).toBeUndefined();
  expect(learningFor(id + '/other')).toBeUndefined();
  setSharing(id, false);
  expect(learningFor(id)).toBeUndefined();
});

test('答错后直接关闭课程仍然记题，重练时系统返回保留错题，答对移出且不改变书签和断点', async () => {
  recordLessonSection('L0', 'demo', 1, true);
  recordLessonSection('L0', 'read', 1, true);
  recordLessonSection('L0', 'practice', 4, false);
  const before = readLessonProgress();
  let view!: ReactTestRenderer;
  const button = (name: string) =>
    view.root.findAllByType(Button).find((t) => t.props.children === name);
  const press = async (name: string) => {
    await act(async () => button(name)!.props.onPress());
  };
  const pick = async () => {
    await act(async () =>
      view.root
        .find((p) => p.props.accessibilityLabel?.startsWith('重练 ') && !!p.props.onPress)
        .props.onPress(),
    );
  };
  const q = lessons[0].sections[2].items[4];
  if (q.type !== 'choice') throw new Error('应为选择题');
  await act(async () => {
    view = create(React.createElement(LearnTab, {} as TabProps<'学习'>));
  });
  try {
    await press('继续练习 · 第 5 / 8 题');
    await press(q.options[(q.answer + 1) % q.options.length]);
    await press('返回学习');
    await press('错题本 · 1 题');
    await pick();
    await act(async () => view.root.findByType(Modal).props.onRequestClose());
    expect(readLearning().mistakes).toHaveLength(1);
    await pick();
    await press(q.options[q.answer]);
    await press('返回错题本');
    expect(view.root.findAllByType(Txt).some((t) => t.props.children === '错题已全部答对。')).toBe(
      true,
    );
    await press('返回学习');
    expect(button('错题本 · 1 题')).toBeUndefined();
    expect(button('继续练习 · 第 5 / 8 题')).toBeDefined();
    expect(readLearning().mistakes).toHaveLength(0);
    expect(readLessonProgress()).toEqual(before);
    expect(
      db().executeSync("SELECT k FROM settings WHERE k LIKE 'lesson-section-%'").rows,
    ).toHaveLength(0);
  } finally {
    await act(async () => view.unmount());
  }
});

test('损坏的报告不会阻断学习页，样本数并列时不猜偏好', () => {
  saveReport({...report(['wb_cast']), capture: {modes: ['A', 'S'], focalLengths: [24, 70]}});
  for (const raw of ['{', 'null', '{}'])
    db().executeSync('INSERT INTO photo_reviews(report,created_at) VALUES(?,?)', [raw, '2026']);
  const data = readLearning();
  expect(data.reviews).toBe(1);
  expect(data.topics[0].label).toBe('偏色');
  expect(data.habits).toEqual([]);
  expect(db().executeSync('SELECT id FROM photo_reviews').rows).toHaveLength(4);
});
