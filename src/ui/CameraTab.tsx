import React, {useEffect, useState} from 'react';
import {Modal, Pressable, ScrollView, TextInput, View, Vibration} from 'react-native';
import {SafeAreaView} from 'react-native-safe-area-context';
import {ChevronRight, Search, X} from 'lucide-react-native';
import {views, type ViewName} from '../bridge/camera';
import {byId, searchControls, zones} from '../camera/controls';
import {displays, screenState, type Operation} from '../camera/state';
import {formatEV} from '../camera/exposure';
import {useAcademy} from '../camera/store';
import {relatedLessons} from '../lessons/catalog';
import {CameraStage} from './CameraStage';
import {Button, Txt, color, styles as s} from './theme';
import type {TabProps} from './routes';

function Dictionary({close}: {close: () => void}) {
  const [q, search] = useState('');
  const items = searchControls(q);
  return (
    <Modal animationType="slide" onRequestClose={close}>
      <SafeAreaView style={s.screen}>
        <View style={[s.pad, {paddingBottom: 9}]}>
          <View style={s.spread}>
            <Txt style={s.h2}>部件字典</Txt>
            <Button onPress={close}>关闭</Button>
          </View>
          <TextInput
            accessibilityLabel="搜索部件"
            value={q}
            onChangeText={search}
            placeholder="搜索按键或功能，如曝光补偿"
            placeholderTextColor={color.muted}
            style={s.input}
          />
        </View>
        <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={s.pad}>
          {!items.length && <Txt>没有找到相关部件，试试功能名称。</Txt>}
          {(q.trim() ? ['匹配部件'] : Object.values(zones)).map((zone) => {
            const section = q.trim() ? items : items.filter((c) => zones[c.zone] === zone);
            return (
              <View key={zone} style={{gap: 3}}>
                <Txt style={s.sub}>
                  {zone} · {section.length}
                </Txt>
                {section.map((c) => (
                  <Pressable
                    key={c.id}
                    accessibilityRole="button"
                    accessibilityLabel={c.name}
                    onPress={() => {
                      useAcademy.getState().select(c.id, true);
                      close();
                    }}
                    style={[
                      s.spread,
                      {paddingVertical: 8, borderBottomWidth: 1, borderColor: color.line},
                    ]}
                  >
                    <View style={{flex: 1}}>
                      <Txt>{c.name}</Txt>
                      <Txt style={s.sub}>{c.where}</Txt>
                    </View>
                    <ChevronRight size={17} color={color.muted} />
                  </Pressable>
                ))}
              </View>
            );
          })}
        </ScrollView>
      </SafeAreaView>
    </Modal>
  );
}
function QuizBar() {
  const quiz = useAcademy((s) => s.quiz)!;
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    if (quiz.ended !== null) return;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [quiz.ended]);
  const duration = Math.max(0, Math.floor(((quiz.ended ?? now) - quiz.started) / 1000));
  return (
    <View style={{paddingHorizontal: 16, paddingVertical: 8, gap: 4, backgroundColor: color.soft}}>
      <View style={s.spread}>
        <View style={{flex: 1}}>
          <Txt style={{color: color.accent}}>
            {quiz.ended !== null
              ? '找键练习 · ' + quiz.score + ' / 10'
              : quiz.correction
              ? '第 ' + quiz.index + ' 题 · 看看正确位置'
              : '第 ' +
                (quiz.index + 1) +
                ' / 10 题 · 找到' +
                byId[quiz.questions[quiz.index]].name}
          </Txt>
          <Txt style={s.sub}>
            {duration} 秒 ·{' '}
            {quiz.ended !== null
              ? quiz.score === 10
                ? '满分已记录，可用于 L1 任务'
                : quiz.score >= 8
                ? '本轮达标'
                : '达到 8 分即可完成练习'
              : quiz.score + ' 分'}
          </Txt>
        </View>
        {quiz.correction && quiz.ended === null && (
          <Button primary onPress={useAcademy.getState().nextQuestion}>
            下一题
          </Button>
        )}
        <Button onPress={() => useAcademy.getState().endQuiz()}>
          {quiz.ended !== null ? '完成' : '结束练习'}
        </Button>
      </View>
      {!!quiz.feedback && (
        <Txt accessibilityLiveRegion="polite" style={s.sub}>
          {quiz.feedback}
        </Txt>
      )}
    </View>
  );
}
export function CameraTab({navigation}: TabProps<'相机'>) {
  const {
    camera,
    view,
    labels,
    selected: sel,
    lcd,
    quiz,
    startQuiz,
    closeUp,
    showView,
    clearSelection: close,
  } = useAcademy();
  const [dictionary, setDictionary] = useState(false);
  const c = sel ? byId[sel] : null,
    screen = screenState(camera);
  const operate = (id: string, op: Operation) => {
    useAcademy.getState().operate(id, op);
    Vibration.vibrate(12);
  };
  const chip = (label: string, id: string, op: Operation) => (
    <Button key={label} onPress={() => operate(id, op)}>
      {label}
    </Button>
  );
  const p = c?.positions ? screen.positions[c.id] : null;
  const playing = screen.overlay === 'play';
  const enlarged = playing && screen.zoom > 1;
  const reading = playing ? screen.playback : screen;
  const readouts = reading
    ? [
        [playing ? '回放模式' : '模式', reading.mode],
        ['光圈', 'F' + reading.aperture],
        ['快门', reading.shutter],
        ['ISO', (reading.auto ? 'A' : '') + reading.iso],
        ['补偿', formatEV(reading.ev)],
        ['焦距', reading.focal + 'mm'],
      ]
    : [];
  const programDial = c?.id === 'dial_front' || c?.id === 'dial_rear_l';
  const playControl =
    programDial ||
    ['dial_rear_r', 'wheel', 'btn_afon', 'btn_menu', 'btn_center', 'btn_play'].includes(
      c?.id ?? '',
    );
  const directionLabels: Record<string, string> =
    c?.id !== 'wheel'
      ? {up: '上', down: '下', left: '左', right: '右'}
      : enlarged
      ? {up: '向上移动', down: '向下移动', left: '向左移动', right: '向右移动'}
      : playing
      ? {left: '左 · 上一张', right: '右 · 下一张'}
      : {
          up: '上 · DISP',
          down: '下',
          left: camera.capture === '照片' ? '左 · 拍摄模式' : '左 · 自拍定时',
          right: '右 · ISO',
        };
  const instruction =
    playing && playControl
      ? !screen.playback
        ? '按回放键返回拍摄。'
        : enlarged
        ? '转动控制拨轮调倍率，按四向键移动。转前转盘或后转盘可保持倍率换片，按中央或 MENU 退出放大。'
        : '转动控制拨轮或按左右键换片，按 AF-ON 放大检查合焦位置。'
      : camera.mode === 'P' && camera.capture === '照片' && programDial
      ? '转动前转盘或后转盘 L 进入 P*。观察光圈与快门如何配合，保持相同的目标曝光。切出 P 档或关机即可取消。'
      : c?.beginner_tip;
  return (
    <View style={s.screen}>
      <View style={[s.spread, {paddingHorizontal: 15, paddingVertical: 9}]}>
        <Txt style={s.h2}>{lcd ? '屏幕详解' : '3D 相机'}</Txt>
        <View style={s.row}>
          {lcd ? (
            <Button onPress={close}>返回相机</Button>
          ) : (
            !quiz && (
              <>
                <Pressable
                  onPress={() => setDictionary(true)}
                  accessibilityRole="button"
                  accessibilityLabel="搜索部件"
                  hitSlop={6}
                  style={{padding: 7}}
                >
                  <Search color={color.ink} size={20} />
                </Pressable>
                <Button active={labels} onPress={() => useAcademy.setState({labels: !labels})}>
                  标签
                </Button>
                <Button onPress={startQuiz}>找键练习</Button>
              </>
            )
          )}
        </View>
      </View>
      {quiz && <QuizBar />}
      <CameraStage />
      {!lcd && (
        <View>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={{gap: 6, paddingHorizontal: 12, paddingVertical: 7}}
          >
            {(Object.keys(views) as ViewName[]).map((v) => (
              <Button key={v} active={!closeUp && view === v} onPress={() => showView(v)}>
                {views[v]}
              </Button>
            ))}
          </ScrollView>
        </View>
      )}
      {!quiz && reading && (
        <View>
          <ScrollView
            horizontal
            contentContainerStyle={[
              s.spread,
              {flexGrow: 1, backgroundColor: color.card, paddingHorizontal: 12, paddingVertical: 7},
            ]}
          >
            {readouts.map(([label, value]) => (
              <View key={label}>
                <Txt style={s.num}>{value}</Txt>
                <Txt style={s.eyebrow}>{label}</Txt>
              </View>
            ))}
          </ScrollView>
        </View>
      )}
      {lcd && (
        <View style={[s.spread, {padding: 12}]}>
          <Txt style={{flex: 1}}>
            {!camera.power
              ? '请先打开电源'
              : playing
              ? '本演示仅在拍摄画面支持切换 DISP'
              : camera.overlay
              ? '请先退出菜单再切换显示'
              : displays[camera.display]}
          </Txt>
          <Button
            disabled={!camera.power || !!camera.overlay}
            onPress={() => operate('wheel', 'up')}
          >
            切换 DISP
          </Button>
        </View>
      )}
      {!!c && !lcd && !quiz && (
        <ScrollView
          key={c.id}
          style={{maxHeight: '42%', flexGrow: 0}}
          contentContainerStyle={{padding: 15, gap: 7}}
        >
          <View style={s.spread}>
            <Txt style={[s.h2, {flex: 1}]}>{c.name}</Txt>
            <Pressable accessibilityLabel="收起部件详情" onPress={close} hitSlop={10}>
              <X size={20} color={color.sub} />
            </Pressable>
          </View>
          <View style={s.spread}>
            <Txt style={[s.sub, {flex: 1}]}>{c.where}</Txt>
            <Button active={closeUp} onPress={() => showView(c.zone as ViewName, !closeUp)}>
              {closeUp ? '查看整机' : '近看部件'}
            </Button>
          </View>
          <Txt>
            {playing && playControl
              ? screen.playback
                ? '正在回放第 ' +
                  screen.photoNumber +
                  ' / ' +
                  screen.photoCount +
                  ' 张 · ' +
                  screen.zoom +
                  '×'
                : '请先拍一张照片。'
              : c.default_function}
          </Txt>
          <Txt style={s.sub}>{instruction}</Txt>
          {p && <Txt style={{color: color.accent}}>当前档位　{p}</Txt>}
          <View style={s.wrap}>
            {camera.choice ? (
              <>
                {chip('上一项', 'wheel', 'minus')}
                {chip('下一项', 'wheel', 'plus')}
                {chip('确认', 'btn_center', 'click')}
              </>
            ) : (
              <>
                {c.id === 'card_door' &&
                  chip(camera.cardDoorOpen ? '合上卡仓盖' : '打开卡仓盖', c.id, 'click')}
                {c.actions.includes('rotate') && (
                  <>
                    {chip('逆时针 −', c.id, 'minus')}
                    {chip('顺时针 ＋', c.id, 'plus')}
                  </>
                )}
                {c.actions.includes('slide') &&
                  !c.actions.includes('rotate') &&
                  chip('拨动开关', c.id, 'click')}
                {c.id === 'shutter' && chip('半按对焦', c.id, 'half')}
                {c.actions.includes('press') &&
                  (!c.press_directions || c.id === 'joystick') &&
                  chip(
                    c.id === 'shutter' ? '全按拍摄' : c.id === 'btn_ael' ? '按住' : '按下',
                    c.id,
                    'click',
                  )}
                {c.id === 'btn_ael' && chip('松开', c.id, 'release')}
                {c.id === 'dial_rear_r' &&
                  chip(camera.rearLock ? '解锁拨盘' : '锁定拨盘', c.id, 'lock')}
                {c.press_directions?.map((d) =>
                  directionLabels[d] ? chip(directionLabels[d], c.id, d as Operation) : null,
                )}
                {c.id === 'wheel' &&
                  chip(enlarged ? '中央 · 退出放大' : '中央确认', 'btn_center', 'click')}
              </>
            )}
          </View>
          {(camera.choice || camera.notice || screen.warning) && (
            <Txt accessibilityLiveRegion="polite" style={{color: color.accent}}>
              {camera.choice
                ? camera.choice.title + '　' + camera.choice.options[camera.choice.index]
                : camera.notice || screen.warning}
            </Txt>
          )}
          <View style={s.wrap}>
            {relatedLessons(c.id)
              .slice(0, 2)
              .map((l) => (
                <Button
                  key={l.id}
                  onPress={() => {
                    useAcademy.setState({lesson: l.id});
                    navigation.navigate('学习');
                  }}
                >
                  {l.id + ' ' + l.title}
                </Button>
              ))}
            <Button
              onPress={() => {
                useAcademy.setState({topic: c.id});
                navigation.navigate('AI 教练');
              }}
            >
              问 AI
            </Button>
          </View>
        </ScrollView>
      )}
      {!sel && !quiz && (
        <Txt style={[s.sub, {padding: 12, textAlign: 'center'}]}>
          拖动旋转 · 双指缩放 · 双击复位 · 点部件看功能
        </Txt>
      )}
      {dictionary && <Dictionary close={() => setDictionary(false)} />}
    </View>
  );
}
