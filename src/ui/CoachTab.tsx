import React, {useCallback, useDeferredValue, useEffect, useMemo, useRef, useState} from 'react';
import {Keyboard, Pressable, ScrollView, TextInput, View} from 'react-native';
import {useFocusEffect} from '@react-navigation/native';
import {ChevronDown} from 'lucide-react-native';
import {Button, Card, Txt, color, styles as s} from './theme';
import {useAcademy} from '../camera/store';
import {byId} from '../camera/controls';
import {
  loadService,
  localService,
  rememberCompatibility,
  readKey,
  readProtocol,
} from '../ai/services';
import {isSharing, learningFor} from '../data/learning';
import {answerQuestion} from '../ai/coach/answer';
import {
  deleteChat,
  historyBefore,
  lastChat,
  listChats,
  readTurns,
  restartTurn,
  saveTurn,
  selectChat,
  startTurn,
  type CoachTurn,
} from '../data/coachChats';
import type {Protocol} from '../ai/types';
import type {TabProps} from './routes';
import {PhotoReviewScreen} from './PhotoReviewScreen';
import {CoachMarkdown} from './CoachMarkdown';
import {ChatHistory} from './ChatHistory';
import {ModelPicker} from './ModelPicker';

type Draft = {text: string; topic: string | null};
const emptyDraft: Draft = {text: '', topic: null};
const suggestedQuestion = (id: string) => byId[id].name + '怎么用？';

type LiveAnswer = {
  controller: AbortController;
  draft: string;
  thinking: string;
  turnId: number;
};
function StreamingAnswer({answer}: {answer: LiveAnswer}) {
  const draft = useDeferredValue(answer.draft);
  return (
    <>
      {answer.thinking ? (
        <CoachMarkdown text={answer.thinking} textStyle={s.sub} />
      ) : (
        <Txt style={s.sub}>正在回复…</Txt>
      )}
      {!!draft && <CoachMarkdown text={draft} />}
    </>
  );
}
export function CoachTab({navigation}: TabProps<'AI 教练'>) {
  const [panel, open] = useState<'history' | 'model' | 'photos' | null>(null);
  const [service, setService] = useState(() => loadService(readProtocol()));
  const sharing = useMemo(() => isSharing(service.id), [service]);
  useFocusEffect(
    useCallback(() => {
      setService(loadService(readProtocol()));
    }, []),
  );
  const [chatId, setChatId] = useState(lastChat),
    active = useRef(chatId);
  const [revision, redraw] = useState(0),
    [, redrawStream] = useState(0);
  const turns = useMemo(() => readTurns(chatId), [chatId, revision]);
  const chats = useMemo(() => (panel === 'history' ? listChats() : []), [panel, revision]);
  // null is the unsent new conversation, which can also have a draft.
  const [drafts, setDrafts] = useState(() => new Map<number | null, Draft>());
  const {text: input, topic} = drafts.get(chatId) ?? emptyDraft;
  const newChatLabel = drafts.has(null) ? '返回草稿' : '新对话';
  const updateDraft = useCallback((id: number | null, next: Draft) => {
    setDrafts((prev) => {
      const copy = new Map(prev);
      if (next.text || next.topic) copy.set(id, next);
      else copy.delete(id);
      return copy;
    });
  }, []);
  const [shortViewport, setShortViewport] = useState(false),
    [editing, setEditing] = useState(false);
  const compactComposer = shortViewport && editing;
  const runs = useRef(new Map<number, LiveAnswer>()).current;
  const live = chatId !== null ? runs.get(chatId) : undefined;
  const mounted = useRef(true);
  const chat = useRef<React.ElementRef<typeof ScrollView>>(null),
    follow = useRef(true);
  const incoming = useAcademy((state) => state.topic);
  const c = topic ? byId[topic] : null;
  useEffect(() => {
    if (incoming && byId[incoming]) {
      follow.current = true;
      updateDraft(chatId, {
        topic: incoming,
        text:
          !input.trim() || (topic && input === suggestedQuestion(topic))
            ? suggestedQuestion(incoming)
            : input,
      });
      useAcademy.setState({topic: null});
    }
  }, [incoming, chatId, input, topic, updateDraft]);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      for (const r of runs.values()) r.controller.abort();
    };
  }, [runs]);
  function switchChat(id: number | null) {
    Keyboard.dismiss();
    selectChat(id);
    active.current = id;
    setChatId(id);
    open(null);
    follow.current = true;
    requestAnimationFrame(() => chat.current?.scrollToEnd({animated: false}));
  }
  function purge(id: number) {
    runs.get(id)?.controller.abort();
    deleteChat(id);
    updateDraft(id, emptyDraft);
    if (active.current === id) {
      active.current = null;
      setChatId(null);
    }
    redraw((n) => n + 1);
  }
  async function ask(retryId?: number) {
    const current = active.current;
    if (current !== chatId || (current !== null && runs.has(current))) return;
    const svc = loadService(readProtocol());
    const saved = readTurns(current);
    let turn: CoachTurn;
    if (retryId !== undefined) {
      const failed = saved.find((t) => t.id === retryId);
      if (!failed || failed.status === '已完成') return;
      turn = restartTurn(failed, svc.model);
      follow.current = saved.at(-1)?.id === retryId;
    } else {
      const question = input.trim();
      if (!question) return;
      const text = (c ? '当前部件 ' + c.id + ' · ' + c.default_function + '\n' : '') + question;
      turn = startTurn(current, svc.model, question, {role: 'user', parts: [{t: 'text', text}]});
      active.current = turn.chatId;
      setChatId(turn.chatId);
      updateDraft(current, emptyDraft);
      follow.current = true;
    }
    const previous = historyBefore(saved, turn.id);
    const run: LiveAnswer = {
      controller: new AbortController(),
      draft: '',
      thinking: '',
      turnId: turn.id,
    };
    runs.set(turn.chatId, run);
    setService(svc);
    Keyboard.dismiss();
    redraw((n) => n + 1);
    function checkpoint() {
      if (!mounted.current) return;
      saveTurn(turn);
      run.draft = '';
      run.thinking = '';
      redraw((n) => n + 1);
    }
    function updateStream() {
      if (mounted.current && active.current === turn.chatId) redrawStream((n) => n + 1);
    }
    try {
      const key = await readKey(svc.id);
      if (!key && !localService(svc)) throw new Error('请先在「我的」中保存 API Key');
      if (run.controller.signal.aborted) throw new Error('已停止');
      const result = await answerQuestion(
        turn,
        previous,
        svc,
        key,
        checkpoint,
        {
          signal: run.controller.signal,
          onService: rememberCompatibility,
          onText: (v) => {
            if (run.controller.signal.aborted) return;
            run.draft = v;
            updateStream();
          },
          onProgress: (v) => {
            if (run.controller.signal.aborted) return;
            run.thinking = v.thinking ?? '';
            updateStream();
          },
        },
        learningFor(svc.id),
      );
      turn.status =
        result.status === '已完成' &&
        !turn.replies.some((r) => r.body.trim() || r.control || r.lesson)
          ? '模型没有返回可显示的回答，请重试或切换模型。'
          : result.status;
    } catch (e) {
      turn.status = run.controller.signal.aborted
        ? '已停止'
        : e instanceof Error
        ? e.message
        : String(e);
      if (run.draft) turn.replies.push({body: run.draft});
    } finally {
      runs.delete(turn.chatId);
      checkpoint();
    }
  }
  function show(which: 'history' | 'model' | 'photos') {
    Keyboard.dismiss();
    open(which);
  }
  function settings(protocol?: Protocol) {
    open(null);
    navigation.navigate('我的', {protocol});
  }
  return (
    <View style={s.screen} onLayout={(e) => setShortViewport(e.nativeEvent.layout.height < 220)}>
      {!compactComposer && (
        <View
          style={{
            paddingHorizontal: 16,
            paddingVertical: 9,
            borderBottomWidth: 1,
            borderColor: color.line,
            gap: 2,
          }}
        >
          <View style={s.spread}>
            <Txt style={s.h2}>AI 教练</Txt>
            <View style={[s.row, {flexShrink: 1}]}>
              <Button onPress={() => show('history')}>对话记录</Button>
              {chatId !== null && <Button onPress={() => switchChat(null)}>{newChatLabel}</Button>}
            </View>
          </View>
          <View style={s.spread}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={'选择模型，当前 ' + service.model}
              onPress={() => show('model')}
              style={[s.row, {flex: 1, minHeight: 40}]}
            >
              <Txt numberOfLines={1} style={[s.sub, {flexShrink: 1}]}>
                {'模型 · ' + service.model}
              </Txt>
              <ChevronDown color={color.accent} size={16} />
            </Pressable>
            <Button onPress={() => show('photos')}>照片复盘</Button>
          </View>
          {sharing && <Txt style={s.sub}>提问时附带学习摘要 · 可在「我的」关闭</Txt>}
        </View>
      )}
      <ScrollView
        ref={chat}
        style={{flex: 1}}
        contentContainerStyle={s.pad}
        keyboardShouldPersistTaps="handled"
        onScroll={({nativeEvent: e}) => {
          follow.current =
            e.contentSize.height - e.layoutMeasurement.height - e.contentOffset.y < 72;
        }}
        scrollEventThrottle={100}
        onContentSizeChange={() => {
          if (turns.length && follow.current) chat.current?.scrollToEnd({animated: false});
        }}
      >
        {!turns.length && !c && !input && (
          <Card>
            <Txt style={s.h2}>想弄懂哪个按键？</Txt>
            <View style={s.wrap}>
              {['怎么调曝光补偿？', '拍运动该怎么对焦？'].map((q) => (
                <Button key={q} onPress={() => updateDraft(chatId, {text: q, topic: null})}>
                  {q}
                </Button>
              ))}
            </View>
          </Card>
        )}
        {turns.map((turn) => (
          <React.Fragment key={turn.id}>
            <Card style={{alignSelf: 'flex-end', maxWidth: '100%', backgroundColor: color.soft}}>
              <CoachMarkdown text={turn.question} />
            </Card>
            <Card>
              <Txt style={s.sub}>{turn.model}</Txt>
              {turn.replies.map((line, i) => (
                <React.Fragment key={i}>
                  <CoachMarkdown text={line.body} />
                  {line.control && byId[line.control] && (
                    <Button
                      onPress={() => {
                        useAcademy.getState().endQuiz();
                        useAcademy.getState().select(line.control!, true);
                        navigation.navigate('相机');
                      }}
                    >
                      {'在相机上看 · ' + byId[line.control].name}
                    </Button>
                  )}
                  {line.lesson && (
                    <Button
                      onPress={() => {
                        useAcademy.setState({lesson: line.lesson!});
                        navigation.navigate('学习');
                      }}
                    >
                      {'查看 ' + line.lesson}
                    </Button>
                  )}
                </React.Fragment>
              ))}
              {live?.turnId === turn.id ? (
                <StreamingAnswer answer={live} />
              ) : (
                turn.status !== '已完成' && (
                  <>
                    <Txt style={s.sub} accessibilityLiveRegion="polite">
                      {turn.status === '进行中' ||
                      turn.status.startsWith('回答连接中断，未收到结束事件')
                        ? '上次回复已中断'
                        : turn.status}
                    </Txt>
                    <View style={s.wrap}>
                      <Button active disabled={!!live} onPress={() => ask(turn.id)}>
                        重新发送
                      </Button>
                      {turn.status.includes('Key') && (
                        <Button onPress={() => settings()}>模型与 API 设置</Button>
                      )}
                    </View>
                  </>
                )
              )}
            </Card>
          </React.Fragment>
        ))}
        {c && (
          <Card>
            <View style={s.spread}>
              <Txt style={[s.h2, {flex: 1}]}>{c.name}</Txt>
              <Button onPress={() => updateDraft(chatId, {text: input, topic: null})}>
                取消关联
              </Button>
            </View>
            <Txt>{c.default_function}</Txt>
            <Txt style={s.sub}>{c.beginner_tip}</Txt>
          </Card>
        )}
      </ScrollView>
      <View
        style={[
          s.row,
          {
            paddingHorizontal: 12,
            paddingVertical: 8,
            borderTopWidth: 1,
            borderColor: color.line,
            alignItems: 'flex-end',
          },
        ]}
      >
        <TextInput
          accessibilityLabel="教练消息"
          multiline
          disableFullscreenUI
          onFocus={() => setEditing(true)}
          onBlur={() => setEditing(false)}
          submitBehavior="newline"
          style={[
            s.input,
            {
              flex: 1,
              minHeight: 44,
              maxHeight: compactComposer ? 68 : 120,
              textAlignVertical: 'top',
            },
          ]}
          value={input}
          onChangeText={(text) => updateDraft(chatId, {text, topic})}
          placeholder="问问光圈、快门、对焦…"
          placeholderTextColor={color.muted}
        />
        {live ? (
          <Button onPress={() => live.controller.abort()}>停止</Button>
        ) : (
          <Button primary disabled={!input.trim()} onPress={() => ask()}>
            发送
          </Button>
        )}
      </View>
      {panel === 'history' && (
        <ChatHistory
          chats={chats}
          active={chatId}
          newChatLabel={newChatLabel}
          select={switchChat}
          remove={purge}
          close={() => open(null)}
        />
      )}
      {panel === 'model' && (
        <ModelPicker
          current={service}
          close={() => open(null)}
          choose={(next) => {
            setService(next);
            open(null);
          }}
          settings={settings}
        />
      )}
      {panel === 'photos' && (
        <PhotoReviewScreen
          close={() => {
            setService(loadService(readProtocol()));
            open(null);
          }}
          settings={settings}
        />
      )}
    </View>
  );
}
