import React, {useMemo, useRef, useState} from 'react';
import {ScrollView, View} from 'react-native';
import {byId, zones} from '../camera/controls';
import {act, initialCamera, screenState, type Operation} from '../camera/state';
import {formatEV} from '../camera/exposure';
import {views, type ViewName} from '../bridge/camera';
import {
  applyLessonSettings,
  exposureIssue,
  operationMatches,
  type Question,
} from '../lessons/engine';
import {CameraViewport} from './CameraStage';
import {ExposureDials} from './ExposureDials';
import {Button, Card, Txt, color, styles as s} from './theme';

function startCamera(item: Question) {
  if (item.type === 'operate') return applyLessonSettings(initialCamera(), item.start);
  if (item.type === 'set_exposure')
    return {...initialCamera(), ...item.start, scene_ev: item.scene_ev, mode: item.mode};
  return initialCamera();
}
function initialView(item: Question): ViewName {
  return item.type === 'operate' ? (byId[item.control].zone as ViewName) : 'overview';
}

export function LessonPractice({
  items,
  start,
  onAdvance,
  onAttempt,
  finishLabel = '完成练习',
}: {
  items: Question[];
  start: number;
  onAdvance: (count: number) => void;
  onAttempt?: (index: number, correct: boolean) => void;
  finishLabel?: string;
}) {
  const scroll = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const [index, setIndex] = useState(start);
  const item = items[index];
  const [camera, setCamera] = useState(() => startCamera(item));
  const [viewRevision, refreshView] = useState(0);
  const [view, setView] = useState(() => initialView(item));
  const [feedback, setFeedback] = useState<{correct: boolean; text: string} | null>(null);
  const [touched, setTouched] = useState(false);
  const [answer, setAnswer] = useState<number | null>(null);
  const lastAnswer = useRef<string | number | null>(null);
  const liveCamera = useRef(camera);
  liveCamera.current = camera;
  const choosing = !!camera.choice;
  const selection = useMemo(
    () => (item.type !== 'operate' ? [] : choosing ? ['wheel', 'btn_center'] : [item.control]),
    [item, choosing],
  );
  const options = useMemo(() => {
    if (item.type !== 'choice') return [];
    const order = item.options.map((label, index) => ({label, index}));
    for (let i = order.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [order[i], order[j]] = [order[j], order[i]];
    }
    return order;
  }, [item]);
  const useModel = item.type === 'find_control' || item.type === 'operate';
  const screen = screenState(camera);
  function answerQuestion(correct: boolean, text: string, selection?: string | number) {
    if (selection !== undefined && lastAnswer.current === selection) return;
    lastAnswer.current = selection ?? null;
    setFeedback({correct, text});
    onAttempt?.(index, correct);
  }
  function reset(next: number) {
    scroll.current?.scrollTo({y: 0, animated: false});
    lastAnswer.current = null;
    setIndex(next);
    setCamera(startCamera(items[next]));
    setView(initialView(items[next]));
    refreshView((n) => n + 1);
    setFeedback(null);
    setAnswer(null);
    setTouched(false);
  }
  function operate(id: string, op: Operation) {
    const current = liveCamera.current;
    if (
      item.type !== 'operate' ||
      (id !== item.control && !(current.choice && ['wheel', 'btn_center'].includes(id)))
    )
      return;
    const next = act(current, id, op);
    liveCamera.current = next;
    if (next.choice && !current.choice) setView('back');
    setCamera(next);
    setTouched(true);
    if (!operationMatches(next, item.expect)) setFeedback(null);
    else if (!operationMatches(current, item.expect))
      answerQuestion(true, '相机已调到题目要求的设置。');
  }
  function pick(id: string) {
    if (item.type === 'find_control')
      answerQuestion(
        id === item.target,
        id === item.target
          ? byId[id].default_function
          : '你点到了' + byId[id].name + '。目标在' + byId[item.target].where + '。',
        id,
      );
  }
  function checkExposure() {
    if (item.type !== 'set_exposure') return;
    const issue = exposureIssue(camera, item.goal);
    const explanation =
      !issue && camera.iso === 'AUTO' && !item.lock.includes('iso')
        ? `相机自动选了 ISO ${screen.iso}。也可以重做这题，试着手动调到这个数值。`
        : item.explain;
    answerQuestion(!issue, issue ? issue + '\n' + explanation : explanation);
  }
  return (
    <ScrollView ref={scroll} contentContainerStyle={s.pad} keyboardShouldPersistTaps="handled">
      <View>
        <Txt style={s.eyebrow}>
          第 {index + 1} / {items.length} 题
        </Txt>
        <Txt style={s.h2}>
          {item.type === 'find_control'
            ? '在模型上找到' + byId[item.target].name
            : item.type === 'choice'
            ? item.q
            : item.prompt}
        </Txt>
      </View>
      {useModel && (
        <>
          <View style={{height: 235}}>
            <CameraViewport
              compact
              camera={camera}
              view={view}
              viewRevision={viewRevision}
              onResetView={() => setView('overview')}
              highlight={selection}
              onPick={pick}
              onInput={operate}
            />
          </View>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={{gap: 6}}
          >
            {(Object.keys(views) as ViewName[]).map((v) => (
              <Button
                key={v}
                active={v === view}
                onPress={() => {
                  setView(v);
                  refreshView((n) => n + 1);
                }}
              >
                {views[v]}
              </Button>
            ))}
          </ScrollView>
        </>
      )}
      {item.type === 'find_control' && (
        <Txt style={s.sub}>
          点按部件作答。可以拖动模型，或切换到{zones[byId[item.target].zone]}视角。
        </Txt>
      )}
      {item.type === 'choice' && (
        <Card>
          {options.map(({label: option, index: i}) => (
            <Button
              key={option}
              active={answer === i}
              onPress={() => {
                setAnswer(i);
                answerQuestion(i === item.answer, item.explain, i);
              }}
            >
              {option}
            </Button>
          ))}
        </Card>
      )}
      {item.type === 'operate' && (
        <Card>
          <Txt style={s.num}>
            {camera.choice
              ? camera.choice.title + '　' + camera.choice.options[camera.choice.index]
              : screen.mode + '　' + screen.focus + '　' + screen.area}
          </Txt>
          <View style={s.wrap}>
            {camera.choice ? (
              <>
                <Button onPress={() => operate('wheel', 'minus')}>上一项</Button>
                <Button onPress={() => operate('wheel', 'plus')}>下一项</Button>
                <Button onPress={() => operate('btn_center', 'click')}>确认选择</Button>
              </>
            ) : byId[item.control].actions.includes('rotate') ? (
              <>
                <Button onPress={() => operate(item.control, 'minus')}>逆时针一格</Button>
                <Button onPress={() => operate(item.control, 'plus')}>顺时针一格</Button>
              </>
            ) : (
              <Button onPress={() => operate(item.control, 'click')}>
                {'按下 ' + byId[item.control].name}
              </Button>
            )}
          </View>
          {camera.choice ? (
            <Txt style={s.sub}>用控制拨轮选好后，按中央按钮或「确认选择」让设置生效。</Txt>
          ) : (
            !feedback && (
              <Button
                disabled={!touched}
                onPress={() => {
                  const correct = operationMatches(camera, item.expect);
                  const hint = item.expect.mode
                    ? `目前是 ${screen.mode} 档，继续转动模式转盘到 ${item.expect.mode} 档。`
                    : '重新按下' + byId[item.control].name + '，选好后按中央按钮确认。';
                  answerQuestion(
                    correct,
                    correct ? '相机已调到题目要求的设置。' : hint + item.hint,
                  );
                }}
              >
                检查操作
              </Button>
            )
          )}
        </Card>
      )}
      {item.type === 'set_exposure' && (
        <Card>
          <Txt style={s.num}>
            {screen.mode}　F{screen.aperture}　{screen.shutter}　ISO {screen.iso}
          </Txt>
          <Txt>测光 {formatEV(screen.bias)} EV</Txt>
          <ExposureDials
            settings={camera}
            locked={item.lock}
            onChange={(settings) => {
              setCamera({...camera, ...settings});
              setFeedback(null);
            }}
          />
          <Button disabled={!!feedback} onPress={checkExposure}>
            检查曝光
          </Button>
        </Card>
      )}
      {feedback && (
        <Card>
          <Txt
            accessibilityLiveRegion="polite"
            style={{color: feedback.correct ? color.good : color.accent}}
          >
            {feedback.correct ? '答对了' : '再试一次，也可以继续'}
          </Txt>
          <Txt>{feedback.text}</Txt>
          <View style={s.wrap}>
            <Button primary={!feedback.correct} onPress={() => reset(index)}>
              重做这题
            </Button>
            <Button
              primary={feedback.correct}
              onPress={() => {
                const next = index + 1;
                onAdvance(next);
                if (next < items.length) reset(next);
              }}
            >
              {index === items.length - 1 ? finishLabel : '下一题'}
            </Button>
          </View>
        </Card>
      )}
    </ScrollView>
  );
}
