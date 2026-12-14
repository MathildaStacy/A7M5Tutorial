import React, {useCallback, useEffect, useRef, useState} from 'react';
import {useFocusEffect} from '@react-navigation/native';
import {Alert, ScrollView, TextInput, View} from 'react-native';
import {Button, Card, Txt, color, styles as s} from './theme';
import {
  loadService,
  localService,
  prepareService,
  readKey,
  readProtocol,
  rememberModels,
  saveService,
  serviceId,
} from '../ai/services';
import {
  clearMistakes,
  describeLearning,
  isSharing,
  readLearning,
  setSharing,
} from '../data/learning';
import {clearReports} from '../data/db';
import {testConnection, listModels} from '../ai/connection';
import type {AiService, Protocol, Effort} from '../ai/types';
import type {TabProps} from './routes';

type Action = 'test' | 'models' | 'save';
const keyHint = (value: string) =>
  value.length > 4 ? '已保存，末四位 ' + value.slice(-4) : value ? '已保存' : '';

function ModelList({
  models,
  select,
  close,
}: {
  models: string[];
  select: (id: string) => void;
  close: () => void;
}) {
  const [query, search] = useState('');
  const [start, setStart] = useState(0);
  const pageSize = 6;
  const matches = models.filter((id) => id.toLowerCase().includes(query.trim().toLowerCase()));
  return (
    <>
      {models.length > pageSize && (
        <TextInput
          style={s.input}
          accessibilityLabel="筛选模型"
          value={query}
          onChangeText={(value) => {
            search(value);
            setStart(0);
          }}
          placeholder="输入模型名筛选"
          placeholderTextColor={color.muted}
          autoCapitalize="none"
          autoCorrect={false}
        />
      )}
      <View style={s.wrap}>
        {matches.slice(start, start + pageSize).map((id) => (
          <Button key={id} onPress={() => select(id)}>
            {id}
          </Button>
        ))}
      </View>
      {!matches.length && <Txt style={s.sub}>没有匹配项，可以直接填写模型名称。</Txt>}
      {matches.length > pageSize && (
        <View style={s.spread}>
          <Button disabled={start === 0} onPress={() => setStart(start - pageSize)}>
            上一页
          </Button>
          <Txt style={s.sub}>
            {start / pageSize + 1} / {Math.ceil(matches.length / pageSize)} 页
          </Txt>
          <Button
            disabled={start + pageSize >= matches.length}
            onPress={() => setStart(start + pageSize)}
          >
            下一页
          </Button>
        </View>
      )}
      <Button onPress={close}>收起列表</Button>
    </>
  );
}

function LearningSettings({service}: {service: AiService}) {
  const [enabled, setEnabled] = useState(() => isSharing(service.id));
  const [preview, showPreview] = useState('');
  const [message, notify] = useState('');
  useFocusEffect(
    useCallback(() => {
      notify('');
      showPreview('');
    }, []),
  );
  function toggle() {
    try {
      setSharing(service.id, !enabled);
      setEnabled(!enabled);
      notify(enabled ? '后续请求不再附带学习摘要。' : '下一次提问或复盘时生效。');
    } catch {
      notify('设置保存失败，请重试。');
    }
  }
  function clear() {
    Alert.alert('清空错题本？', '删除本机的错题和答错次数，保留课程进度和照片复盘。', [
      {text: '取消', style: 'cancel'},
      {
        text: '清空',
        style: 'destructive',
        onPress: () => {
          try {
            clearMistakes();
            showPreview('');
            notify('错题本已清空。');
          } catch {
            notify('本机清除失败，请重试。');
          }
        },
      },
    ]);
  }
  return (
    <Card>
      <View style={s.spread}>
        <Txt style={s.h2}>个性化辅导</Txt>
        <Txt style={s.sub}>{enabled ? '已开启' : '已关闭'}</Txt>
      </View>
      <Txt style={s.sub}>
        {'当前生效的服务 · ' +
          (service.protocol === 'anthropic' ? 'Messages' : 'Responses') +
          ' · ' +
          service.baseUrl}
      </Txt>
      <Txt style={s.sub}>
        开启后，提问和照片复盘会附带课程进度、错题和最近 10
        次复盘的统计，供教练推荐练习。摘要不含历史照片和评语。每个协议和服务地址单独设置。
      </Txt>
      {!!preview && <Txt>{preview}</Txt>}
      <View style={s.wrap}>
        <Button onPress={() => showPreview(preview ? '' : describeLearning(readLearning()))}>
          {preview ? '收起摘要' : '预览学习摘要'}
        </Button>
        <Button onPress={toggle}>{enabled ? '停止附带摘要' : '开启学习摘要'}</Button>
        <Button onPress={clear}>清空错题本</Button>
      </View>
      {!!message && <Txt accessibilityLiveRegion="polite">{message}</Txt>}
    </Card>
  );
}

export function SettingsTab({route, navigation}: TabProps<'我的'>) {
  const [form, set] = useState(() => loadService(readProtocol())),
    [key, setKey] = useState(''),
    [tail, tailSet] = useState(''),
    [activity, working] = useState<Action | null>(null),
    [result, show] = useState(''),
    [models, choices] = useState<string[]>([]);
  const [reportNotice, setReportNotice] = useState('');
  const busy = !!activity;
  const pending = useRef<AbortController | null>(null);
  const [activeService, setActiveService] = useState(form);
  useFocusEffect(
    useCallback(() => {
      setReportNotice('');
      const latest = loadService(readProtocol());
      const requested = route.params?.protocol;
      const changed = JSON.stringify(latest) !== JSON.stringify(activeService);
      if (requested || changed) {
        pending.current?.abort();
        pending.current = null;
        working(null);
        if (changed) setActiveService(latest);
        set(requested ? loadService(requested) : latest);
        setKey('');
        choices([]);
        show('');
        if (requested) navigation.setParams({protocol: undefined});
      }
    }, [route.params?.protocol, navigation, activeService]),
  );
  let currentId = '';
  try {
    currentId = serviceId(form.protocol, form.baseUrl);
  } catch {}
  useEffect(() => {
    let live = true;
    tailSet('');
    if (currentId)
      readKey(currentId).then(
        (k) => {
          if (live) tailSet(keyHint(k));
        },
        () => {},
      );
    return () => {
      live = false;
    };
  }, [currentId]);
  useEffect(() => () => pending.current?.abort(), []);
  function changeProtocol(p: Protocol) {
    if (p === form.protocol) return;
    set(loadService(p));
    setKey('');
    show('');
    choices([]);
  }
  function cancel() {
    pending.current?.abort();
    pending.current = null;
    working(null);
    show('已停止，当前设置未更改');
  }
  async function commit(action: Action) {
    if (busy || pending.current) return;
    const request = new AbortController();
    const {signal} = request;
    pending.current = request;
    working(action);
    choices([]);
    show('');
    try {
      if (action === 'save') {
        const saved = await saveService(form, key);
        if (signal.aborted) return;
        setActiveService(saved);
        set(saved);
        if (key.trim()) tailSet(keyHint(key.trim()));
        setKey('');
        show('设置已保存');
        return;
      }
      // Listing and testing use the draft. Only an explicit save can change
      // the active service or replace its key in the Android Keystore.
      const candidate =
        action === 'test'
          ? prepareService(form)
          : {...form, id: serviceId(form.protocol, form.baseUrl)};
      const apiKey = key.trim() || (await readKey(candidate.id));
      if (signal.aborted) return;
      if (!apiKey && !localService(candidate)) throw new Error('请先填写这个服务的 API Key');
      if (action === 'test') {
        const message = await testConnection(candidate, apiKey, signal);
        if (!signal.aborted) show(message + '\n如需使用新配置，请点「保存设置」。');
      } else {
        const list = await listModels(candidate, apiKey, signal);
        if (signal.aborted) return;
        rememberModels(candidate.id, list);
        choices(list);
        show(list.length ? '选择模型后点保存' : '服务未返回模型，可手动输入');
      }
    } catch (e) {
      if (!signal.aborted) show(e instanceof Error ? e.message : String(e));
    } finally {
      if (pending.current === request) {
        pending.current = null;
        working(null);
      }
    }
  }
  return (
    <ScrollView style={s.screen} contentContainerStyle={s.pad} keyboardShouldPersistTaps="handled">
      <Txt style={s.title}>我的</Txt>
      <Card>
        <Txt style={s.h2}>模型与 API</Txt>
        <View style={s.wrap}>
          {(['anthropic', 'openai'] as const).map((p) => (
            <Button
              key={p}
              active={p === form.protocol}
              disabled={busy}
              onPress={() => changeProtocol(p)}
            >
              {p === 'anthropic' ? 'Messages API' : 'Responses API'}
            </Button>
          ))}
        </View>
        <Txt style={s.sub}>服务地址</Txt>
        <TextInput
          accessibilityLabel="服务地址"
          editable={!busy}
          style={s.input}
          autoCapitalize="none"
          autoCorrect={false}
          value={form.baseUrl}
          onChangeText={(baseUrl) => {
            set({...form, baseUrl});
            setKey('');
            choices([]);
            show('');
          }}
        />
        <Txt style={s.sub}>API Key{tail ? ' · ' + tail : ''}</Txt>
        <TextInput
          accessibilityLabel="API Key"
          secureTextEntry
          editable={!busy}
          value={key}
          onChangeText={(value) => {
            setKey(value);
            choices([]);
            show('');
          }}
          placeholder={tail ? '输入新 Key 以更换' : '输入 API Key'}
          placeholderTextColor={color.muted}
          style={s.input}
          autoCapitalize="none"
          autoCorrect={false}
        />
        <Txt style={s.sub}>模型</Txt>
        <TextInput
          accessibilityLabel="模型名称"
          editable={!busy}
          style={s.input}
          autoCapitalize="none"
          autoCorrect={false}
          value={form.model}
          onChangeText={(model) => {
            set({...form, model});
            show('');
          }}
        />
        <Button disabled={busy} onPress={() => commit('models')}>
          获取模型列表
        </Button>
        {models.length > 0 && (
          <ModelList
            models={models}
            close={() => choices([])}
            select={(model) => {
              set({...form, model});
              choices([]);
              show('已选择模型，点「保存设置」后生效');
            }}
          />
        )}
        <Txt style={s.sub}>思考强度</Txt>
        <View style={s.wrap}>
          {(['low', 'medium', 'high'] as Effort[]).map((v, i) => (
            <Button
              key={v}
              disabled={busy}
              active={form.effort === v}
              onPress={() => {
                set({...form, effort: v});
                show('');
              }}
            >
              {['低', '中', '高'][i]}
            </Button>
          ))}
        </View>
        <View style={s.row}>
          <Button primary disabled={busy} onPress={() => commit('save')}>
            保存设置
          </Button>
          <Button disabled={busy} onPress={() => commit('test')}>
            测试连接
          </Button>
        </View>
        {activity === 'save' && <Txt style={s.sub}>正在保存…</Txt>}
        {(activity === 'models' || activity === 'test') && (
          <Button onPress={cancel}>{activity === 'models' ? '停止获取' : '停止测试'}</Button>
        )}
        {!!result && <Txt accessibilityLiveRegion="polite">{result}</Txt>}
      </Card>
      <Txt style={s.sub}>
        连接测试只发送内置色块和测试说明。点「保存设置」后才会切换服务，并将密钥保存在 Android
        Keystore。
      </Txt>
      <LearningSettings key={activeService.id + ':' + reportNotice} service={activeService} />
      <Card>
        <Txt style={s.h2}>复盘记录</Txt>
        <Txt style={s.sub}>清除评语和拍摄统计后，已完成的课程仍会保留。</Txt>
        <Button
          onPress={() =>
            Alert.alert('清除全部复盘记录？', '这会删除本机保存的照片评语、验收详情和拍摄统计。', [
              {text: '取消', style: 'cancel'},
              {
                text: '清除',
                style: 'destructive',
                onPress: () => {
                  try {
                    clearReports();
                    setReportNotice('复盘记录已清除，学习进度已保留。');
                  } catch {
                    setReportNotice('本机清除失败，请重试。');
                  }
                },
              },
            ])
          }
        >
          清除全部复盘记录
        </Button>
        {!!reportNotice && <Txt accessibilityLiveRegion="polite">{reportNotice}</Txt>}
      </Card>
    </ScrollView>
  );
}
