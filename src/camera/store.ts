import {create} from 'zustand';
import {act, initialCamera, type CameraState, type Operation} from './state';
import {byId} from './controls';
import {readSetting, writeSetting, recordPractice} from '../data/db';
import {answerPractice, startPractice, type Practice} from './practice';
import type {ViewName} from '../bridge/camera';

interface Academy {
  animation: {control: string; kind: string; dir: number; steps: number} | null;
  camera: CameraState;
  selected: string | null;
  known: string[];
  best: number;
  quiz: Practice | null;
  view: ViewName;
  viewRevision: number;
  closeUp: boolean;
  showView: (view: ViewName, closeUp?: boolean) => void;
  clearSelection: () => void;
  labels: boolean;
  lcd: boolean;
  topic: string | null;
  lesson: string | null;
  operate: (id: string, op?: Operation) => void;
  select: (id: string, locate?: boolean) => void;
  startQuiz: () => void;
  endQuiz: () => void;
  nextQuestion: () => void;
}
function clearControl(camera: CameraState) {
  return {
    selected: null,
    lcd: false,
    closeUp: false,
    animation: null,
    camera: camera.choice || camera.notice ? {...camera, choice: null, notice: ''} : camera,
  };
}

export const useAcademy = create<Academy>((set, get) => ({
  animation: null,
  camera: initialCamera(),
  selected: null,
  known: readSetting<string[]>('known', []),
  best: readSetting('find-best', 0),
  quiz: null,
  view: 'overview',
  viewRevision: 0,
  closeUp: false,
  showView: (view, closeUp = false) =>
    set((state) => ({view, closeUp, viewRevision: state.viewRevision + 1})),
  clearSelection: () => set(({camera}) => clearControl(camera)),
  labels: false,
  lcd: false,
  topic: null,
  lesson: null,
  operate: (id, op = 'click') =>
    set((state) => {
      const next = act(state.camera, id, op),
        kind = byId[id]?.actions[0];
      const transient =
        op !== 'release' &&
        (kind === 'press' ||
          id === 'joystick' ||
          (id === 'wheel' && op !== 'plus' && op !== 'minus'));
      return {
        camera: next,
        animation:
          transient && state.camera.power
            ? {control: id, kind, dir: op === 'minus' || op === 'left' ? -1 : 1, steps: 1}
            : null,
      };
    }),
  select: (id, locate = false) => {
    const c = byId[id];
    if (!c) return;
    const {quiz, known, camera, selected, viewRevision} = get();
    if (quiz) {
      if (quiz.ended !== null || quiz.correction) return;
      const next = answerPractice(quiz, id);
      if (next === quiz) return;
      set({
        quiz: next,
        ...(next.correction ? {view: byId[next.correction].zone as ViewName, closeUp: true} : {}),
        ...(next.ended !== null ? {best: recordPractice(next.score)} : {}),
      });
      return;
    }
    if (selected === id && !locate) return;
    const next = known.includes(id) ? known : [...known, id];
    if (next !== known) writeSetting('known', next);
    const keepChoice = !locate && camera.choice && ['wheel', 'joystick', 'btn_center'].includes(id);
    set({
      ...clearControl(camera),
      ...(keepChoice ? {camera} : {}),
      known: next,
      selected: id,
      lcd: id === 'lcd',
      ...(locate ? {view: c.zone as ViewName, viewRevision: viewRevision + 1} : {}),
    });
  },
  startQuiz: () =>
    set(({camera, viewRevision}) => ({
      ...clearControl(camera),
      quiz: startPractice(),
      labels: false,
      view: 'overview',
      viewRevision: viewRevision + 1,
    })),
  nextQuestion: () => {
    const {quiz} = get();
    if (!quiz?.correction || quiz.ended !== null) return;
    set({quiz: {...quiz, correction: null, feedback: ''}, closeUp: false, view: 'overview'});
  },
  endQuiz: () => set({quiz: null, closeUp: false}),
}));
