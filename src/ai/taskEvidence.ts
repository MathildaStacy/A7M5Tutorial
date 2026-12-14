import type {FieldTask} from '../lessons/engine';
import type {Grade, PreparedPhoto} from './photoReview';

type Conflict = {criterion: string; advice: string};
type Exif = PreparedPhoto['exif'];

const code = (value: unknown) => (typeof value === 'string' ? value.trim().toUpperCase() : '');
const positive = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value) && value > 0;

function conflictingModes(photos: Exif[], field: 'mode' | 'focus_mode', excluded: string[]) {
  return photos
    .flatMap((photo, i) => {
      const value = code(photo[field]);
      return excluded.includes(value) ? [`照片 ${i + 1} 为 ${value}`] : [];
    })
    .join('，');
}

function shutterLabel(seconds: number) {
  const denominator = 1 / seconds;
  return (Number.isInteger(denominator) && denominator > 1 ? '1/' + denominator : seconds) + ' 秒';
}

// Compare only the EXIF fields explicitly required by the lesson rubric.
// Unknown codes, missing settings and the visual assessment stay with the coach.
export function taskConflicts(
  lessonId: string | undefined,
  task: FieldTask | undefined,
  photos: Pick<PreparedPhoto, 'exif'>[],
): Conflict[] {
  const rubric = task?.ai_rubric;
  if (!lessonId || !rubric || photos.length !== task.photos) return [];
  const issues: Conflict[] = [];
  function flag(index: number, advice: string) {
    const criterion = rubric?.[index];
    if (criterion) issues.push({criterion, advice});
  }
  const exif: Exif[] = photos.map((photo) => photo.exif ?? {});
  const [first = {}, second = {}] = exif;
  switch (lessonId) {
    case 'L0': {
      const model = code(first.camera).replace(/^SONY\s+/, '');
      const recognized =
        /^(ILCE-\d[A-Z0-9]*|IPHONE \d[\w ]*|(?:CANON EOS|NIKON) [\w -]*\d[\w -]*)$/;
      if (model !== 'ILCE-7M5' && model.length <= 40 && recognized.test(model))
        flag(0, '机型记录为 ' + model + '。请选取用 α7 V（ILCE-7M5）拍摄的杯子原始 JPEG。');
      break;
    }
    case 'L2': {
      const modes = conflictingModes(exif, 'mode', ['M', 'A', 'S']);
      if (modes) flag(0, `${modes}。请换用 P 档或智能自动，半按快门合焦后再拍。`);
      break;
    }
    case 'L3': {
      // A third stop changes the f-number by 2^(1/6). Also accept rounded
      // dial labels (e.g. F3.2 and F13). The rubric does not fix the order.
      const third = 2 ** (1 / 6);
      const group = ({aperture}: Exif) => {
        if (!positive(aperture)) return undefined;
        if (aperture >= 2.8 / third && aperture <= 3.2) return 'wide';
        if (aperture >= 11 / third && aperture <= 13) return 'narrow';
        return 'other';
      };
      const a = group(first),
        b = group(second);
      if (a === 'other' || b === 'other' || (a && a === b)) {
        const values = exif.map(({aperture}) => (positive(aperture) ? 'F' + aperture : '未知'));
        flag(
          0,
          `两张光圈分别为 ${values.join('、')}。请保持构图，用 A 档分别拍 F2.8 和 F11 各一张。`,
        );
      }
      break;
    }
    case 'L4': {
      const portrait = code(first.mode),
        water = code(second.mode);
      if (portrait === 'S' && water === 'A') {
        const advice =
          '照片 1 为 S 档，照片 2 为 A 档。若先选了流水，将人像移到第一张，流水放第二张。';
        flag(0, advice);
        flag(1, advice);
        break;
      }
      const wrongPortrait = [
        ['P', 'M', 'S', 'AUTO'].includes(portrait) && portrait + ' 档',
        positive(first.aperture) && first.aperture > 4 && 'F' + first.aperture,
      ].filter(Boolean);
      const wrongWater = [
        ['P', 'M', 'A', 'AUTO'].includes(water) && water + ' 档',
        positive(second.shutter_seconds) &&
          second.shutter_seconds < 0.25 &&
          shutterLabel(second.shutter_seconds),
      ].filter(Boolean);
      if (wrongPortrait.length)
        flag(
          0,
          `照片 1 记录为 ${wrongPortrait.join(
            '、',
          )}。拍人像请用 A 档，将光圈开到 F4 或更大，例如 F2.8。`,
        );
      if (wrongWater.length)
        flag(
          1,
          `照片 2 记录为 ${wrongWater.join('、')}。拍流水请固定相机，用 S 档设为 1/4 秒或更慢。`,
        );
      break;
    }
    case 'L5': {
      const modes = conflictingModes(exif, 'focus_mode', ['AF-S', 'AF-A', 'DMF', 'MF']);
      if (modes) flag(0, `${modes}。请切换到 AF-C，半按快门跟住人物，眼睛出现识别框后连拍。`);
      break;
    }
  }
  return issues;
}

export const adviceFor = (issues: Conflict[]) => [...new Set(issues.map((issue) => issue.advice))];

// Only refine a valid AI assessment. Never turn a failure into a pass or
// discard paid-for review details when a model overlooks a camera setting.
export function reconcileGrade(grade: Grade, issues: Conflict[]): Grade {
  if (!issues.length) return grade;
  const summary = '本机核对拍摄参数发现差异。' + adviceFor(issues).join('');
  return {
    passed: false,
    unmet: [...new Set([...grade.unmet, ...issues.map((issue) => issue.criterion)])],
    summary: grade.passed ? summary : grade.summary + '\n\n' + summary,
  };
}
