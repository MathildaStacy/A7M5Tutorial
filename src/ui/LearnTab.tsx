import React, {useCallback, useMemo, useState} from 'react';
import {useFocusEffect} from '@react-navigation/native';
import {Pressable, ScrollView, View} from 'react-native';
import {ArrowUpRight, Camera, ChevronRight} from 'lucide-react-native';
import {useAcademy} from '../camera/store';
import {controls} from '../camera/controls';
import {readLessonProgress, recordLessonSection} from '../data/db';
import {sectionIds, type SectionId} from '../lessons/engine';
import {lessonPath, startIndex, type LessonEntry} from '../lessons/progress';
import {readLearning} from '../data/learning';
import {PracticeReview} from './PracticeReview';
import {LessonScreen} from './LessonScreen';
import {lessons} from '../lessons/catalog';
import {Button, Card, Txt, color, styles as s} from './theme';
import type {TabProps} from './routes';

function nextAction({lesson, progress, next}: LessonEntry) {
  if (next === 'demo') {
    const steps = lesson.sections[0].steps.filter((step) => step.tool === 'say_to_user').length;
    const index = startIndex(progress, next, steps);
    return index ? '继续演示 · 第 ' + (index + 1) + ' 步' : '开始 3D 演示';
  }
  if (next === 'practice') {
    const count = lesson.sections[2].items.length;
    const index = startIndex(progress, next, count);
    return index
      ? '继续练习 · 第 ' + (index + 1) + ' / ' + count + ' 题'
      : '开始练习 · 共 ' + count + ' 题';
  }
  return next === 'read' ? '阅读讲义' : '查看任务';
}

export function LearnTab({navigation}: TabProps<'学习'>) {
  const known = useAcademy((state) => state.known);
  const best = useAcademy((state) => state.best);
  const lesson = useAcademy((state) => state.lesson);
  const [progress, setProgress] = useState(readLessonProgress);
  const [initialSection, setInitialSection] = useState<SectionId>();
  const refresh = useCallback(() => setProgress(readLessonProgress()), []);
  useFocusEffect(refresh);
  const learning = useMemo(() => (lesson ? null : readLearning(progress)), [lesson, progress]);
  const path = lessonPath(lessons, progress);
  const active = path.find((item) => item.next);
  const index = path.findIndex((item) => item.lesson.id === lesson);
  const entry = path[index];
  const close = () => {
    setInitialSection(undefined);
    useAcademy.setState({lesson: null});
  };
  const gotoCamera = (id?: string) => {
    close();
    useAcademy.getState().endQuiz();
    if (id) useAcademy.getState().select(id, true);
    else useAcademy.getState().clearSelection();
    navigation.navigate('相机');
  };
  const quiz = () => {
    close();
    useAcademy.getState().startQuiz();
    navigation.navigate('相机');
  };
  const open = (id: string, section?: SectionId) => {
    setInitialSection(section);
    useAcademy.setState({lesson: id});
  };
  return (
    <ScrollView style={s.screen} contentContainerStyle={s.pad}>
      <View>
        <Txt style={s.eyebrow}>α7 V　/　FE 24–70 GM II</Txt>
        <Txt style={s.title}>学习</Txt>
      </View>
      {active ? (
        <Card>
          <View style={s.spread}>
            <Txt style={{color: color.accent}}>今日任务</Txt>
            <Txt style={s.sub}>
              {active.completed} / {sectionIds.length} 段已完成
            </Txt>
          </View>
          <Txt style={s.h2}>{active.lesson.id + ' · ' + active.lesson.title}</Txt>
          <Txt style={s.sub}>
            {active.progress.task?.complete
              ? '任务已完成，继续学完本课其余内容。'
              : '本课任务 · ' + active.lesson.sections[3].title}
          </Txt>
          {active.lesson.id === 'L0' && !active.progress.task?.complete && (
            <Txt style={s.sub}>
              演示、讲义和练习可离线完成。实拍验收需要联网并在「我的」配置 AI 服务。
            </Txt>
          )}
          <View style={s.wrap}>
            <Button primary onPress={() => open(active.lesson.id, active.next)}>
              {nextAction(active)}
            </Button>
            {active.next !== 'task' && !active.progress.task?.complete && (
              <Button onPress={() => open(active.lesson.id, 'task')}>查看任务</Button>
            )}
          </View>
        </Card>
      ) : (
        <Card>
          <Txt style={[s.h2, {color: color.good}]}>已完成全部 {path.length} 课</Txt>
          <Txt style={s.sub}>从下方学习路径回看演示、重做练习或查看实拍复盘。</Txt>
        </Card>
      )}
      {learning && <PracticeReview learning={learning} refresh={refresh} />}
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="进入 3D 相机"
        onPress={() => gotoCamera()}
      >
        <Card style={{padding: 19, gap: 14}}>
          <View style={s.spread}>
            <Camera color={color.accent} size={28} />
            <ArrowUpRight color={color.sub} size={22} />
          </View>
          <View>
            <Txt style={s.h2}>认识你的相机</Txt>
            <Txt style={s.sub}>点按机身或镜头上的部件，试着操作一次。</Txt>
          </View>
          <View style={{height: 5, borderRadius: 3, backgroundColor: color.line}}>
            <View
              style={{
                height: 5,
                width: `${(known.length / controls.length) * 100}%`,
                borderRadius: 3,
                backgroundColor: color.accent,
              }}
            />
          </View>
          <Txt style={s.sub}>
            已认识 {known.length} / {controls.length} 个部件
          </Txt>
        </Card>
      </Pressable>
      <Card>
        <View style={s.spread}>
          <View style={{flex: 1}}>
            <Txt>在相机上找到 10 个部件</Txt>
            <Txt style={s.sub}>
              {best ? '历史最高 ' + best + '/10' : '答对 8 题达标，满分完成 L1 任务'}
            </Txt>
          </View>
          <Button onPress={quiz}>找键练习</Button>
        </View>
      </Card>
      <View style={s.spread}>
        <Txt style={s.h2}>学习路径</Txt>
        <Txt style={s.sub}>
          {path.filter((item) => !item.next).length} / {path.length} 课已完成
        </Txt>
      </View>
      <Card>
        {path.map(({lesson: l, completed, unlocked, next}) => (
          <Pressable
            key={l.id}
            accessibilityRole="button"
            onPress={() => open(l.id)}
            style={[s.spread, {paddingVertical: 9}]}
          >
            <View style={[s.row, {flex: 1}]}>
              <Txt style={[s.num, {color: color.accent}]}>{l.id}</Txt>
              <Txt style={{flexShrink: 1}}>{l.title}</Txt>
            </View>
            <View style={s.row}>
              <Txt style={s.sub}>
                {!unlocked
                  ? '预习'
                  : !next
                  ? '已完成'
                  : completed + ' / ' + sectionIds.length + ' 段'}
              </Txt>
              <ChevronRight size={16} color={color.muted} />
            </View>
          </Pressable>
        ))}
      </Card>
      {entry && (
        <LessonScreen
          key={entry.lesson.id}
          entry={entry}
          initialSection={initialSection}
          previous={lessons[index - 1]?.id}
          close={close}
          locate={gotoCamera}
          quiz={quiz}
          settings={(protocol) => {
            close();
            navigation.navigate('我的', {protocol});
          }}
          refresh={refresh}
          mark={(section, cursor, complete) => {
            if (entry.unlocked) {
              recordLessonSection(entry.lesson.id, section, cursor, complete);
              refresh();
            }
          }}
          nextLesson={lessons[index + 1] ? () => open(lessons[index + 1].id) : undefined}
        />
      )}
    </ScrollView>
  );
}
