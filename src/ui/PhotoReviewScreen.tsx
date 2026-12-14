import React, {useEffect, useImperativeHandle, useMemo, useRef, useState} from 'react';
import {
  Alert,
  Image,
  Keyboard,
  Modal,
  NativeModules,
  ScrollView,
  TextInput,
  View,
} from 'react-native';
import {SafeAreaView} from 'react-native-safe-area-context';
import {pick, isErrorWithCode, errorCodes} from '@react-native-documents/picker';
import {isSharing, learningFor} from '../data/learning';
import {evaluatePhotos, type Report} from '../ai/photoReview';
import {adviceFor, taskConflicts} from '../ai/taskEvidence';
import {addPhotos, type SelectedPhoto} from '../photo/selection';
import {
  loadService,
  localService,
  rememberCompatibility,
  readKey,
  readProtocol,
} from '../ai/services';
import {readReports, saveReport, type SavedReport} from '../data/db';
import type {FieldTask} from '../lessons/engine';
import {initialCamera} from '../camera/state';
import {byId} from '../camera/controls';
import type {ViewName} from '../bridge/camera';
import {CameraViewport} from './CameraStage';
import {Button, Card, Txt, color, styles as s} from './theme';
import {ModelPicker} from './ModelPicker';
import type {Protocol} from '../ai/types';
import {CoachMarkdown} from './CoachMarkdown';

const dimensionNames: Record<string, string> = {
  exposure: '曝光',
  focus: '对焦',
  sharpness: '清晰度',
  composition: '构图',
  light: '光线',
  color: '色彩',
  settings: '参数',
};
export function ReviewCard({report}: {report: Report}) {
  const {review, grade} = report;
  const [control, setControl] = useState<string | null>(null);
  const camera = useMemo(initialCamera, []);
  const highlight = useMemo(() => (control ? [control] : []), [control]);
  return (
    <Card>
      <CoachMarkdown text={review.title} textStyle={s.h2} />
      {grade && (
        <View>
          <Txt style={{color: grade.passed ? color.good : color.accent}}>
            {grade.passed ? '实拍验收通过' : '实拍验收未通过'}
          </Txt>
          <CoachMarkdown text={grade.summary} />
          {grade.unmet.map((v, i) => (
            <Txt key={i} style={s.sub}>
              {'• ' + v}
            </Txt>
          ))}
        </View>
      )}
      <Txt style={s.sub}>
        {review.scores
          .map((v) => (dimensionNames[v.dimension] ?? v.dimension) + ' ' + v.score + '/5')
          .join('　')}
      </Txt>
      {review.fixes.map((fix, i) => (
        <View key={i} style={{gap: 5}}>
          <CoachMarkdown text={fix.problem} textStyle={s.h2} />
          <CoachMarkdown text={fix.cause} />
          <CoachMarkdown text={fix.fix} />
          <CoachMarkdown text={fix.how_on_camera} textStyle={s.sub} />
          <View style={s.wrap}>
            {fix.control_ids
              .filter((id) => byId[id])
              .map((id) => (
                <Button
                  key={id}
                  active={control === id}
                  onPress={() => setControl(control === id ? null : id)}
                >
                  {'在模型上看 ' + byId[id].name}
                </Button>
              ))}
          </View>
        </View>
      ))}
      {control && (
        <View style={{height: 220}}>
          <CameraViewport
            compact
            closeUp
            camera={camera}
            view={byId[control].zone as ViewName}
            highlight={highlight}
          />
        </View>
      )}
      {review.goods.map((good, i) => (
        <View key={i}>
          <CoachMarkdown text={good.point} textStyle={{color: color.good}} />
          <CoachMarkdown text={good.why} />
          <CoachMarkdown text={good.keep} textStyle={s.sub} />
        </View>
      ))}
    </Card>
  );
}

export type PhotoExitGuard = (leave: () => void) => void;

export function PhotoForm({
  task,
  lessonId,
  settings,
  onSaved,
  exitRef,
}: {
  task?: FieldTask;
  lessonId?: string;
  settings: (protocol?: Protocol) => void;
  onSaved: () => void;
  exitRef?: React.Ref<PhotoExitGuard>;
}) {
  const limit = task?.photos ?? 4;
  const [photos, setPhotos] = useState<SelectedPhoto[]>([]);
  const advice = useMemo(
    () => adviceFor(taskConflicts(lessonId, task, photos)),
    [lessonId, task, photos],
  );
  const [intent, setIntent] = useState('');
  const [busy, setBusy] = useState<'' | '选图' | '提交'>('');
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [report, setReport] = useState<Report | null>(() =>
    lessonId ? readReports(lessonId)[0]?.report ?? null : null,
  );
  const [unsaved, setUnsaved] = useState<Report | null>(null);
  const [service, setService] = useState(() => loadService(readProtocol()));
  const sharing = useMemo(() => isSharing(service.id), [service]);
  const [keyNotice, setKeyNotice] = useState('');
  const [pickingModel, setPickingModel] = useState(false);
  const controller = useRef<AbortController | null>(null);
  useEffect(() => () => controller.current?.abort(), []);
  useEffect(() => {
    setKeyNotice('');
    if (localService(service)) return;
    let current = true;
    // This is a local check only. Never retain the key or contact the model on open.
    readKey(service.id).then(
      (key) => {
        if (current && !key)
          setKeyNotice('当前服务缺少 API Key。建议先配置再选图，也可以仅在本机选图。');
      },
      () => {
        if (current) setKeyNotice('暂时无法读取 API Key。可以在本机选图，发送时会重试。');
      },
    );
    return () => {
      current = false;
    };
  }, [service]);

  function requestExit(leave: () => void, action = '离开') {
    if (!unsaved && !busy && !photos.length && !intent.trim()) {
      leave();
      return;
    }
    const warning = unsaved
      ? '复盘结果尚未保存，离开后会丢失。可留在此页重试保存。'
      : (busy === '提交' ? '离开会停止复盘，已发送的内容无法撤回。' : '') +
        '离开后不会保留选图和拍摄意图。相册中的原图不受影响。';
    Alert.alert('离开照片复盘？', warning, [
      {text: '取消', style: 'cancel'},
      {
        text: action,
        style: 'destructive',
        onPress: () => {
          controller.current?.abort();
          leave();
        },
      },
    ]);
  }
  useImperativeHandle(exitRef, () => requestExit);

  function openSettings(protocol: Protocol) {
    requestExit(() => {
      setPickingModel(false);
      settings(protocol);
    }, '离开并去设置');
  }

  async function run(kind: '选图' | '提交', work: (signal: AbortSignal) => Promise<void>) {
    if (controller.current) return;
    const ctl = new AbortController();
    controller.current = ctl;
    Keyboard.dismiss();
    setBusy(kind);
    setError('');
    setMessage(kind === '提交' ? '正在准备复盘…' : '');
    try {
      await work(ctl.signal);
    } catch (e) {
      if (ctl.signal.aborted) return;
      setMessage('');
      if (kind === '选图' && isErrorWithCode(e) && e.code === errorCodes.OPERATION_CANCELED) return;
      setError(e instanceof Error ? e.message : kind + '失败，请重试');
    } finally {
      // A stopped request can settle after a retry has already started.
      if (!ctl.signal.aborted) {
        controller.current = null;
        setBusy('');
      }
    }
  }

  function stop() {
    controller.current?.abort();
    controller.current = null;
    setBusy('');
    setMessage('已停止，照片和拍摄意图已保留，可重新提交。');
  }

  function choose() {
    return run('选图', async (signal) => {
      const selected = await pick({
        type: task?.photo_format ? [task.photo_format] : ['image/jpeg', 'image/heic', 'image/heif'],
        allowMultiSelection: limit - photos.length > 1,
      });
      if (signal.aborted) return;
      setMessage('正在本机处理照片…');
      const result = await addPhotos(
        photos,
        selected,
        limit,
        (uri) => NativeModules.PhotoPrep.prepare(uri),
        signal,
      );
      if (signal.aborted) return;
      setPhotos(result.photos);
      setMessage(result.notice);
    });
  }

  function persist(value: Report) {
    try {
      saveReport(value, lessonId);
    } catch {
      setUnsaved(value);
      return;
    }
    setUnsaved(null);
    setReport(value);
    setPhotos([]);
    setIntent('');
    try {
      onSaved();
    } catch {
      setError('已保存。请重新打开页面查看最新记录。');
    }
  }

  function submit() {
    return run('提交', async (signal) => {
      const key = await readKey(service.id);
      if (signal.aborted) return;
      if (!key && !localService(service))
        throw new Error('请先在「我的」保存模型服务和 API Key，再回到这里提交');
      setKeyNotice('');
      setMessage('正在复盘，请稍候…');
      const value = await evaluatePhotos(
        photos,
        task,
        intent,
        service,
        key,
        signal,
        (v) => {
          if (!signal.aborted) setMessage(v);
        },
        (next) => {
          if (!signal.aborted) rememberCompatibility(next);
        },
        undefined,
        {lessonId, learningSummary: learningFor(service.id)},
      );
      if (signal.aborted) return;
      setMessage('');
      persist(value);
    });
  }

  if (unsaved)
    return (
      <>
        <Card>
          <Txt accessibilityLiveRegion="polite" style={{color: color.accent}}>
            复盘已返回，但本机保存失败。离开页面会丢失这份结果。
          </Txt>
          <Button primary onPress={() => persist(unsaved)}>
            重试保存，无需重新发送
          </Button>
          <Button onPress={() => setUnsaved(null)}>放弃结果，返回选图</Button>
        </Card>
        <ReviewCard report={unsaved} />
      </>
    );
  const settingsButton = (
    <Button disabled={!!busy} onPress={() => openSettings(service.protocol)}>
      模型与 API 设置
    </Button>
  );
  return (
    <>
      <Card>
        <Txt style={s.h2}>{task ? '提交实拍' : '新建照片复盘'}</Txt>
        <Txt style={s.sub}>
          {lessonId === 'L3'
            ? '选择 2 张照片，顺序不限。'
            : lessonId === 'L4'
            ? '第一张选人像，第二张选流水。'
            : task
            ? '选择 ' + limit + ' 张照片。'
            : '选择 1–4 张照片。'}
          {task?.photo_format ? '本课只验收 JPEG。' : '支持 JPEG 和 HEIF。'}
          选图仅在本机处理。点发送后会提交缩图、拍摄参数、直方图和拍摄意图，不含原图、GPS
          和设备序列号。
        </Txt>
        {!!keyNotice && (
          <>
            <Txt accessibilityLiveRegion="polite" style={{color: color.accent}}>
              {keyNotice}
            </Txt>
            {settingsButton}
          </>
        )}
        {!!photos.length && (
          <View style={s.wrap}>
            {photos.map((photo, i) => (
              <View key={photo.uri} style={{gap: 4}}>
                <Image
                  accessibilityLabel={'照片 ' + (i + 1)}
                  source={{uri: 'data:image/jpeg;base64,' + photo.jpeg}}
                  style={{width: 83, height: 66, borderRadius: 6}}
                />
                <Button
                  disabled={!!busy}
                  label={'移除照片 ' + (i + 1)}
                  onPress={() => {
                    setPhotos(photos.filter((p) => p.uri !== photo.uri));
                    setMessage('');
                    setError('');
                  }}
                >
                  {'移除 ' + (i + 1)}
                </Button>
                {i > 0 && (
                  <Button
                    disabled={!!busy}
                    label={'将照片 ' + (i + 1) + ' 前移一位'}
                    onPress={() => {
                      const next = [...photos];
                      [next[i - 1], next[i]] = [next[i], next[i - 1]];
                      setPhotos(next);
                    }}
                  >
                    前移一位
                  </Button>
                )}
              </View>
            ))}
          </View>
        )}
        {photos.length < limit && (
          <Button disabled={!!busy} onPress={choose}>
            {'选择照片（' + photos.length + '/' + limit + '）'}
          </Button>
        )}
        {!!advice.length && (
          <View accessibilityLiveRegion="polite">
            <Txt style={{color: color.accent}}>
              拍摄参数与任务不符。按当前选图提交将无法通过，仍可发送给 AI 点评。
            </Txt>
            {advice.map((line) => (
              <Txt key={line} style={s.sub}>
                {line}
              </Txt>
            ))}
          </View>
        )}
        <TextInput
          style={s.input}
          editable={!busy}
          accessibilityLabel="拍摄意图（选填）"
          value={intent}
          onChangeText={setIntent}
          placeholder="拍摄意图（选填）"
          placeholderTextColor={color.muted}
        />
        <Txt style={s.sub}>{'将发送至 ' + service.baseUrl}</Txt>
        {sharing && <Txt style={s.sub}>本次附带学习摘要 · 可在「我的」关闭</Txt>}
        <Txt style={s.sub}>可读的拍摄档位和焦距随评语保存在本机，可在「我的」清除。</Txt>
        <Button disabled={!!busy} label="选择复盘模型" onPress={() => setPickingModel(true)}>
          {'模型 · ' + service.model}
        </Button>
        {busy === '提交' ? (
          <Button onPress={stop}>停止复盘</Button>
        ) : (
          <Button
            primary
            disabled={!!busy || (task ? photos.length !== limit : !photos.length)}
            onPress={submit}
          >
            {task ? '发送并验收' : '发送并复盘'}
          </Button>
        )}
        {!!message && (
          <Txt accessibilityLiveRegion="polite" style={s.sub}>
            {message}
          </Txt>
        )}
        {!!error && (
          <Txt accessibilityLiveRegion="polite" style={{color: color.accent}}>
            {error}
          </Txt>
        )}
        {!keyNotice && settingsButton}
      </Card>
      {pickingModel && (
        <ModelPicker
          current={service}
          close={() => setPickingModel(false)}
          choose={(next) => {
            setService(next);
            setError('');
            setPickingModel(false);
          }}
          settings={openSettings}
        />
      )}
      {report && !photos.length && (
        <>
          <Txt style={s.h2}>最近一次复盘</Txt>
          <ReviewCard report={report} />
        </>
      )}
    </>
  );
}
function localDay(timestamp: string) {
  const date = new Date(timestamp);
  if (!Number.isFinite(date.getTime())) return '日期未知';
  const two = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${two(date.getMonth() + 1)}-${two(date.getDate())}`;
}

export function PhotoReviewScreen({
  close,
  settings,
}: {
  close: () => void;
  settings: (protocol?: Protocol) => void;
}) {
  const [history, setHistory] = useState<SavedReport[]>(readReports);
  const [active, setActive] = useState<SavedReport | null>(null);
  const photoExit = useRef<PhotoExitGuard | null>(null);
  function back() {
    if (active) setActive(null);
    else if (photoExit.current) photoExit.current(close);
    else close();
  }
  return (
    <Modal animationType="slide" onRequestClose={back}>
      <SafeAreaView style={s.screen}>
        <View style={[s.spread, {padding: 14}]}>
          <Txt style={s.h2}>照片复盘</Txt>
          <Button onPress={back}>{active ? '返回复盘列表' : '返回教练'}</Button>
        </View>
        {active && (
          <ScrollView contentContainerStyle={s.pad}>
            <ReviewCard report={active.report} />
          </ScrollView>
        )}
        <ScrollView
          style={active ? {display: 'none'} : undefined}
          contentContainerStyle={s.pad}
          keyboardShouldPersistTaps="handled"
        >
          <PhotoForm
            exitRef={photoExit}
            settings={settings}
            onSaved={() => setHistory(readReports())}
          />
          {!!history.length && (
            <Card>
              <Txt style={s.h2}>本机记录</Txt>
              {history.map((item) => (
                <Button
                  key={item.id}
                  onPress={() => {
                    Keyboard.dismiss();
                    setActive(item);
                  }}
                >
                  {localDay(item.createdAt) + '　' + item.report.review.title}
                </Button>
              ))}
            </Card>
          )}
        </ScrollView>
      </SafeAreaView>
    </Modal>
  );
}
