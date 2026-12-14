import {
  clearReports,
  db,
  readLessonProgress,
  readReports,
  recordLessonSection,
  saveReport,
} from '../src/data/db';
import type {Report} from '../src/ai/photoReview';

jest.mock('@op-engineering/op-sqlite', () => require('./support/sqlite'));

const passed: Report = {
  review: {title: '练习', scores: [], fixes: [], goods: [], tags: []},
  grade: {passed: true, summary: '通过', unmet: []},
};

test('回看和重做不会让已完成的段或最远断点回退', () => {
  recordLessonSection('L0', 'practice', 5, false);
  recordLessonSection('L0', 'practice', 3, false);
  expect(readLessonProgress().L0.practice).toEqual({cursor: 5, complete: false});
  recordLessonSection('L0', 'practice', 8, true);
  recordLessonSection('L0', 'practice', 1, false);
  expect(readLessonProgress().L0.practice).toEqual({cursor: 8, complete: true});
});

test('任务进度写入失败时撤销复盘记录，再次保存只产生一份，清除评语保留已完成进度', () => {
  const conn = db();
  conn.executeSync(`CREATE TEMP TRIGGER fail_task BEFORE INSERT ON lesson_progress
    WHEN NEW.section='task' BEGIN SELECT RAISE(ABORT, '模拟写入失败'); END`);
  try {
    expect(() => saveReport(passed, 'L0')).toThrow('模拟写入失败');
    expect(readReports()).toHaveLength(0);
    expect(readLessonProgress().L0?.task).toBeUndefined();
  } finally {
    conn.executeSync('DROP TRIGGER fail_task');
  }
  saveReport(passed, 'L0');
  expect(readReports()).toHaveLength(1);
  saveReport({...passed, grade: {passed: false, summary: '重拍', unmet: ['清晰']}}, 'L0');
  expect(readReports('L0')[0].report.grade?.passed).toBe(false);
  clearReports();
  expect(readReports()).toHaveLength(0);
  expect(readLessonProgress().L0.task?.complete).toBe(true);
});
