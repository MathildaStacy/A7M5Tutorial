import {byId} from '../camera/controls';
import {lessons} from '../lessons/catalog';
import type {Lesson, Question} from '../lessons/engine';
import {lessonPath} from '../lessons/progress';
import {readLessonProgress, readReports, readSetting, writeSetting} from './db';

const mistakeKey = 'course-mistakes-v1';
export interface Mistake {
  lesson: Lesson;
  index: number;
  label: string;
  count: number;
}

function questionLabel(q: Question) {
  switch (q.type) {
    case 'choice':
      return q.q;
    case 'find_control':
      return '找到' + byId[q.target].name;
    default:
      return q.prompt;
  }
}

// Reordering the curriculum must not transfer a mistake to a different exercise.
const keyFor = (lesson: Lesson, q: Question) =>
  JSON.stringify([lesson.id, q.type, q.type === 'find_control' ? q.target : questionLabel(q)]);
const readMistakes = () => readSetting<Record<string, number>>(mistakeKey, {});

export function recordAttempt(lesson: Lesson, index: number, correct: boolean) {
  const question = lesson.sections[2].items[index];
  if (!question) return;
  const key = keyFor(lesson, question);
  const counts = readMistakes();
  if (correct) {
    if (!counts[key]) return;
    delete counts[key];
  } else {
    counts[key] = (counts[key] ?? 0) + 1;
  }
  writeSetting(mistakeKey, counts);
}

export const clearMistakes = () => writeSetting(mistakeKey, {});

// Only fixed labels enter the context. Never quote model output or old prompts.
const guidance: Record<string, [string, string]> = {
  underexposed: ['欠曝', '用 A 档同一构图拍两张，第二张加 2/3 档曝光补偿，比较主体暗部和高光。'],
  overexposed: ['过曝', '在 A 档减少 2/3 档曝光补偿，观察亮部纹理有没有回来。'],
  highlight_clipped: ['高光溢出', '拍窗边的白色物体，逐步减曝光，观察亮部纹理和直方图右端。'],
  shadow_crushed: ['暗部丢失', '给背光主体补一点光，比较阴影细节。'],
  missed_focus: ['对焦失误', '用小对焦区域拍前后两个物体，回放放大确认清晰位置。'],
  shallow_dof: ['景深不足', '在 A 档固定机位和对焦点，比较 F2.8 与 F8 的清晰范围。'],
  camera_shake: ['手抖', '固定焦距拍同一静物，用 S 档比较 1/30 秒和 1/250 秒。'],
  motion_blur: ['运动拖影', '用 S 档拍同一移动主体，比较 1/60 秒和 1/500 秒的轮廓。'],
  high_noise: ['噪点偏多', '给静物补光，保持光圈和快门，观察自动 ISO 和暗部颗粒。'],
  tilted_horizon: ['水平线倾斜', '把远处水平线与取景画面的横边对齐后再拍。'],
  subject_cut: ['主体被切断', '退后一步，按快门前沿画面四边检查一圈。'],
  cluttered_background: ['背景杂乱', '左右各移动一步，比较主体背后的线条和亮点。'],
  harsh_light: ['光线过硬', '把主体移到明暗交界的阴影里，比较阴影边缘。'],
  wb_cast: ['偏色', '在同一光线下，用自动白平衡和对应光源预设各拍一张白纸。'],
  wrong_mode: ['模式选择', '先想要控制清晰范围还是运动轨迹，再分别试 A 档或 S 档。'],
};

function rank(counts: Map<string, number>) {
  return [...counts].sort((a, b) => b[1] - a[1]);
}
function tally(map: Map<string, number>, key: string) {
  map.set(key, (map.get(key) ?? 0) + 1);
}

export function readLearning(progress = readLessonProgress()) {
  const path = lessonPath(lessons, progress);
  const counts = readMistakes();
  const mistakes: Mistake[] = [];
  for (const {lesson, unlocked} of path) {
    if (!unlocked) continue;
    lesson.sections[2].items.forEach((q, index) => {
      const count = counts[keyFor(lesson, q)];
      if (Number.isSafeInteger(count) && count > 0)
        mistakes.push({lesson, index, label: questionLabel(q), count});
    });
  }
  mistakes.sort((a, b) => b.count - a.count);

  const recent = readReports(undefined, 10);
  const tags = new Map<string, number>();
  const modes = new Map<string, number>();
  const focal = new Map<string, number>();
  for (const {report} of recent) {
    for (const tag of new Set(report.review.tags)) {
      if (typeof tag === 'string' && Object.prototype.hasOwnProperty.call(guidance, tag))
        tally(tags, tag);
    }
    const capture = report.capture;
    for (const mode of Array.isArray(capture?.modes) ? capture.modes : [])
      if (['M', 'A', 'S', 'P'].includes(mode)) tally(modes, mode + ' 档');
    for (const mm of Array.isArray(capture?.focalLengths) ? capture.focalLengths : [])
      if (Number.isInteger(mm) && mm >= 24 && mm <= 70)
        tally(focal, mm < 35 ? '24–34mm' : mm < 50 ? '35–49mm' : '50–70mm');
  }
  const topics = rank(tags)
    .slice(0, 3)
    .map(([tag, count]) => ({
      label: guidance[tag][0],
      suggestion: guidance[tag][1],
      count,
    }));
  const habits = [modes, focal].flatMap((values) => {
    const [top, second] = rank(values);
    if (!top || top[1] === second?.[1]) return [];
    const total = [...values.values()].reduce((sum, n) => sum + n, 0);
    return [top[0] + ' ' + top[1] + '/' + total + ' 张'];
  });
  return {
    mistakes,
    topics,
    habits,
    reviews: recent.length,
    completed: path.filter((item) => !item.next).length,
    next: path.find((item) => item.next)?.lesson.id,
    passed: path.filter(
      (item) => item.lesson.sections[3].complete_by === 'ai' && item.progress.task?.complete,
    ).length,
  };
}

export type Learning = ReturnType<typeof readLearning>;

export function describeLearning(data: Learning) {
  return [
    '课程已完成 ' +
      data.completed +
      '/' +
      lessons.length +
      '，实拍任务已通过 ' +
      data.passed +
      ' 个' +
      (data.next ? '，当前 ' + data.next : ''),
    ...data.mistakes
      .slice(0, 3)
      .map((m) => m.lesson.id + ' 待复习 · ' + m.label + '（错 ' + m.count + ' 次）'),
    data.topics.length &&
      '最近 ' +
        data.reviews +
        ' 次复盘中出现的问题 · ' +
        data.topics.map((t) => t.label + ' ' + t.count + ' 次').join('、'),
    data.habits.length && '最近复盘照片中有记录的参数 · ' + data.habits.join('，'),
  ]
    .filter(Boolean)
    .join('\n');
}

const sharingKey = (serviceId: string) => 'learning-context-' + serviceId;
export const isSharing = (serviceId: string) =>
  readSetting<boolean>(sharingKey(serviceId), false) === true;
export const setSharing = (serviceId: string, enabled: boolean) =>
  writeSetting(sharingKey(serviceId), enabled);

export function learningFor(serviceId: string) {
  if (!isSharing(serviceId)) return undefined;
  return describeLearning(readLearning());
}
