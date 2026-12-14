import {byId, controls} from './controls';
export interface Practice {
  questions: string[];
  index: number;
  score: number;
  started: number;
  ended: number | null;
  feedback: string;
  correction: string | null;
  pickedAt: number | null;
}
export function startPractice(now = Date.now(), random = Math.random): Practice {
  const ids = controls.map((c) => c.id);
  for (let i = ids.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [ids[i], ids[j]] = [ids[j], ids[i]];
  }
  return {
    questions: ids.slice(0, 10),
    index: 0,
    score: 0,
    started: now,
    ended: null,
    feedback: '',
    correction: null,
    pickedAt: null,
  };
}
export function answerPractice(p: Practice, id: string, now = Date.now()): Practice {
  if (p.ended !== null) return p;
  // The model also uses a double tap to reset the view.
  if (p.pickedAt !== null && now - p.pickedAt < 350 && p.questions[p.index - 1] === id) return p;
  const target = p.questions[p.index],
    correct = target === id,
    index = p.index + 1;
  return {
    ...p,
    index,
    score: p.score + Number(correct),
    ended: index === p.questions.length ? now : null,
    pickedAt: now,
    correction: correct ? null : target,
    feedback: correct
      ? '答对了'
      : '你点到了' +
        (byId[id]?.name ?? '其他部件') +
        '。' +
        byId[target].name +
        '在' +
        byId[target].where +
        '。',
  };
}
