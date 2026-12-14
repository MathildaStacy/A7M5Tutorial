import React, {useMemo, useRef, useState} from 'react';
import {Modal, ScrollView, View} from 'react-native';
import {SafeAreaView} from 'react-native-safe-area-context';
import {demoFrames, sectionIds, type Lesson, type SectionId} from '../lessons/engine';
import {recordAttempt} from '../data/learning';
import {readSetting, writeSetting} from '../data/db';
import {afterSection, resumeSection, startIndex, type LessonEntry} from '../lessons/progress';
import {formatEV} from '../camera/exposure';
import {act, screenState, type CameraState} from '../camera/state';
import {CameraViewport} from './CameraStage';
import {LessonReading} from './LessonReading';
import {LessonPractice} from './LessonPractice';
import {PhotoForm, type PhotoExitGuard} from './PhotoReviewScreen';
import type {Protocol} from '../ai/types';
import {Button, Card, Txt, color, styles as s} from './theme';

export const sectionNames = {demo: '演示', read: '讲义', practice: '练习', task: '任务'};
function Demo({
  lesson,
  progress,
  advance,
}: {
  lesson: Lesson;
  progress: LessonEntry['progress'];
  advance: (cursor: number, complete: boolean) => void;
}) {
  const frames = useMemo(() => demoFrames(lesson), [lesson]);
  const scroll = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const [i, go] = useState(() => startIndex(progress, 'demo', frames.length));
  const [override, setOverride] = useState<CameraState | null>(null);
  const frame = frames[i],
    camera = override ?? frame.camera,
    screen = screenState(camera);
  const playing = screen.overlay === 'play';
  const reading = playing ? screen.playback : screen;
  function move(n: number) {
    scroll.current?.scrollTo({y: 0, animated: false});
    setOverride(null);
    go(n);
  }
  return (
    <ScrollView ref={scroll} contentContainerStyle={s.pad}>
      <Txt style={s.eyebrow}>
        第 {i + 1} / {frames.length} 步
      </Txt>
      <View style={{height: 245}}>
        <CameraViewport
          compact
          closeUp
          camera={camera}
          view={frame.view}
          highlight={frame.highlight}
          note={frame.highlight.length === 1 ? frame.note : undefined}
          animation={frame.animation}
          onInput={(id, op) => setOverride((c) => act(c ?? frame.camera, id, op))}
        />
      </View>
      <Txt style={s.num}>
        {!screen.power
          ? '电源 OFF'
          : !reading
          ? '暂无照片'
          : reading.mode +
            '　F' +
            reading.aperture +
            '　' +
            reading.shutter +
            '　ISO ' +
            reading.iso}
      </Txt>
      {screen.power && playing && reading && (
        <Txt style={s.sub}>
          {'回放 ' + screen.photoNumber + '/' + screen.photoCount + '　倍率 ' + screen.zoom + '×'}
        </Txt>
      )}
      {screen.power && !playing && (lesson.id === 'L3' || lesson.id === 'L4') && (
        <Txt style={{color: screen.warning ? color.accent : color.sub}}>
          {'测光 ' + formatEV(screen.bias) + ' EV' + (screen.warning ? '　' + screen.warning : '')}
        </Txt>
      )}
      <Txt>{frame.text.replace(/\*\*/g, '')}</Txt>
      {frame.highlight.includes('card_door') && (
        <Button onPress={() => setOverride(act(camera, 'card_door'))}>
          {camera.cardDoorOpen ? '合上卡仓盖' : '打开卡仓看双卡槽'}
        </Button>
      )}
      <View style={s.spread}>
        <Button disabled={!i} onPress={() => move(i - 1)}>
          上一步
        </Button>
        <Button
          primary
          onPress={() => {
            advance(i + 1, i + 1 === frames.length);
            if (i + 1 < frames.length) move(i + 1);
          }}
        >
          {i === frames.length - 1 ? '完成演示' : '下一步'}
        </Button>
      </View>
    </ScrollView>
  );
}
export function LessonScreen({
  entry,
  initialSection,
  previous,
  close,
  mark,
  locate,
  quiz,
  settings,
  refresh,
  nextLesson,
}: {
  entry: LessonEntry;
  initialSection?: SectionId;
  previous?: string;
  close: () => void;
  mark: (section: SectionId, cursor: number, complete: boolean) => void;
  locate: (id: string) => void;
  quiz: () => void;
  settings: (protocol?: Protocol) => void;
  refresh: () => void;
  nextLesson?: () => void;
}) {
  const {lesson, progress, unlocked, next} = entry;
  const task = lesson.sections[3];
  const bookmark = 'lesson-section-' + lesson.id;
  const [section, choose] = useState<SectionId>(
    () => initialSection ?? resumeSection(entry, readSetting<SectionId | null>(bookmark, null)),
  );
  const photoExit = useRef<PhotoExitGuard | null>(null);
  function leave(action: () => void) {
    if (photoExit.current) photoExit.current(action);
    else action();
  }
  function enter(id: SectionId) {
    if (id === section) return;
    leave(() => {
      choose(id);
      if (unlocked) writeSetting(bookmark, id);
    });
  }
  function advance(cursor: number, complete: boolean) {
    if (unlocked) mark(section, cursor, complete);
    if (complete) enter(afterSection(entry, section));
  }
  return (
    <Modal animationType="slide" onRequestClose={() => leave(close)}>
      <SafeAreaView style={s.screen}>
        <View style={[s.spread, {padding: 14}]}>
          <View style={{flex: 1}}>
            <Txt style={s.eyebrow}>
              {lesson.id}　·　{lesson.minutes} 分钟
            </Txt>
            <Txt style={s.h2}>{lesson.title}</Txt>
          </View>
          <Button onPress={() => leave(close)}>返回学习</Button>
        </View>
        <View style={[s.wrap, {paddingHorizontal: 14, paddingBottom: 8}]}>
          {sectionIds.map((id) => (
            <Button key={id} active={id === section} onPress={() => enter(id)}>
              {sectionNames[id] + (unlocked && progress[id]?.complete ? ' ✓' : '')}
            </Button>
          ))}
        </View>
        {!unlocked && (
          <Txt style={[s.sub, {paddingHorizontal: 16, paddingBottom: 5}]}>
            可预习本课。完成 {previous} 后开始记录进度。
          </Txt>
        )}
        {section === 'demo' && <Demo lesson={lesson} progress={progress} advance={advance} />}
        {section === 'read' && (
          <ScrollView contentContainerStyle={s.pad}>
            <Card>
              {lesson.goals.map((g) => (
                <Txt key={g}>{g}</Txt>
              ))}
            </Card>
            <LessonReading markdown={lesson.sections[1].markdown} onControl={locate} />
            <Button primary onPress={() => advance(1, true)}>
              {'读完，进入' + sectionNames[afterSection(entry, 'read')]}
            </Button>
          </ScrollView>
        )}
        {section === 'practice' && (
          <LessonPractice
            items={lesson.sections[2].items}
            start={startIndex(progress, 'practice', lesson.sections[2].items.length)}
            onAttempt={unlocked ? (i, correct) => recordAttempt(lesson, i, correct) : undefined}
            onAdvance={(n) => advance(n, n === lesson.sections[2].items.length)}
          />
        )}
        {section === 'task' && (
          <ScrollView contentContainerStyle={s.pad} keyboardShouldPersistTaps="handled">
            <Card>
              <Txt style={s.h2}>{task.title}</Txt>
              {task.steps.map((line, i) => (
                <Txt key={line}>{i + 1 + '　' + line}</Txt>
              ))}
              <Txt style={s.sub}>{'验收标准　' + task.success_criteria}</Txt>
              {task.complete_by === 'ai' && !progress.task?.complete && (
                <Txt style={s.sub}>需提交 {task.photos} 张照片，联网后由 AI 教练验收。</Txt>
              )}
              {unlocked && progress.task?.complete && (
                <Txt style={{color: color.good}}>任务已完成</Txt>
              )}
            </Card>
            {unlocked && next && next !== 'task' && (
              <Button primary onPress={() => enter(next)}>
                {'继续' + sectionNames[next]}
              </Button>
            )}
            {unlocked &&
              !next &&
              (nextLesson ? (
                <Button primary onPress={() => leave(nextLesson)}>
                  进入下一课
                </Button>
              ) : (
                <Txt style={{color: color.good}}>L0–L5 已全部完成</Txt>
              ))}
            {task.complete_by === 'ai' && unlocked && (
              <PhotoForm
                exitRef={photoExit}
                lessonId={lesson.id}
                task={task}
                settings={settings}
                onSaved={refresh}
              />
            )}
            {task.complete_by === 'practice_mode' && unlocked && (
              <Button primary={next === 'task'} onPress={quiz}>
                {progress.task?.complete ? '再练一次找键' : '开始十题找键'}
              </Button>
            )}
            {task.complete_by === 'self' && unlocked && !progress.task?.complete && (
              <Button onPress={() => mark('task', 1, true)}>我完成了</Button>
            )}
          </ScrollView>
        )}
      </SafeAreaView>
    </Modal>
  );
}
