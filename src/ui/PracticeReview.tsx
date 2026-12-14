import React, {useState} from 'react';
import {Modal, Pressable, ScrollView, View} from 'react-native';
import {SafeAreaView} from 'react-native-safe-area-context';
import {recordAttempt, type Learning, type Mistake} from '../data/learning';
import {LessonPractice} from './LessonPractice';
import {Button, Card, Txt, color, styles as s} from './theme';

export function PracticeReview({learning, refresh}: {learning: Learning; refresh: () => void}) {
  const [open, setOpen] = useState(false);
  const [selected, select] = useState<Mistake | null>(null);
  const {mistakes, reviews, topics, habits} = learning;
  const first = topics[0];
  if (!open && !mistakes.length && !first && !habits.length) return null;
  function back() {
    if (selected) {
      select(null);
      refresh();
    } else {
      setOpen(false);
    }
  }
  return (
    <>
      <Card>
        <View style={s.spread}>
          <Txt style={s.h2}>我的复习</Txt>
          {!!mistakes.length && (
            <Button onPress={() => setOpen(true)}>{'错题本 · ' + mistakes.length + ' 题'}</Button>
          )}
        </View>
        {first && (
          <>
            <Txt style={{color: color.accent}}>
              {'最近 ' + reviews + ' 次复盘中，' + first.count + ' 次提到' + first.label}
            </Txt>
            <Txt>{'下次试试 · ' + first.suggestion}</Txt>
          </>
        )}
        {!!habits.length && (
          <Txt style={s.sub}>
            {'最近 ' + reviews + ' 次复盘中，按有参数的照片统计\n' + habits.join('　·　')}
          </Txt>
        )}
      </Card>
      {open && (
        <Modal animationType="slide" onRequestClose={back}>
          <SafeAreaView style={s.screen}>
            <View style={[s.spread, {padding: 16}]}>
              <Txt style={s.h2}>{selected ? selected.lesson.id + ' · 单题重练' : '错题本'}</Txt>
              <Button onPress={back}>{selected ? '返回列表' : '返回学习'}</Button>
            </View>
            {selected ? (
              <LessonPractice
                items={[selected.lesson.sections[2].items[selected.index]]}
                start={0}
                onAttempt={(_, correct) => recordAttempt(selected.lesson, selected.index, correct)}
                onAdvance={back}
                finishLabel="返回错题本"
              />
            ) : (
              <ScrollView contentContainerStyle={s.pad}>
                <Txt style={s.sub}>答对后自动移出，重练不改变课程进度。</Txt>
                {!mistakes.length && <Txt style={{color: color.good}}>错题已全部答对。</Txt>}
                {mistakes.map((m) => (
                  <Pressable
                    key={m.lesson.id + '-' + m.index}
                    accessibilityRole="button"
                    accessibilityLabel={'重练 ' + m.label}
                    onPress={() => select(m)}
                  >
                    <Card>
                      <Txt style={s.sub}>
                        {m.lesson.id + ' · ' + m.lesson.title + '　错 ' + m.count + ' 次'}
                      </Txt>
                      <Txt>{m.label}</Txt>
                      <Txt style={{color: color.accent}}>重练这题</Txt>
                    </Card>
                  </Pressable>
                ))}
              </ScrollView>
            )}
          </SafeAreaView>
        </Modal>
      )}
    </>
  );
}
