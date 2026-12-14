import React from 'react';
import {TextInput} from 'react-native';
import {act, create, type ReactTestRenderer} from 'react-test-renderer';
import {setGenericPassword} from 'react-native-keychain';
import {SettingsTab} from '../src/ui/SettingsTab';
import {Button, Txt} from '../src/ui/theme';
import type {TabProps} from '../src/ui/routes';
import {loadService, readProtocol, saveService} from '../src/ai/services';
import {endpointOf} from '../src/ai/protocol';
import {isSharing} from '../src/data/learning';
import {db} from '../src/data/db';

jest.mock('@op-engineering/op-sqlite', () => require('./support/sqlite'));
jest.mock('react-native-keychain', () => ({
  getGenericPassword: async () => false,
  setGenericPassword: jest.fn(async () => true),
}));
jest.mock('@react-navigation/native', () => ({useFocusEffect: jest.fn()}));

const fetchOriginal = globalThis.fetch;
let view: ReactTestRenderer;
const request = jest.fn();
const field = (name: string) =>
  view.root.findAllByType(TextInput).find((t) => t.props.accessibilityLabel === name)!.props;
const button = (name: string) =>
  view.root.findAllByType(Button).find((b) => b.props.children === name);
const input = (name: string, value: string) =>
  act(async () => {
    field(name).onChangeText(value);
  });
const press = (name: string) =>
  act(async () => {
    button(name)!.props.onPress();
  });
const notice = () =>
  view.root.findAllByType(Txt).find((t) => t.props.accessibilityLiveRegion)?.props.children;

beforeEach(async () => {
  jest.clearAllMocks();
  globalThis.fetch = request;
  db().executeSync('DELETE FROM services');
  db().executeSync('DELETE FROM settings');
  await saveService({...loadService('anthropic'), model: 'original'}, '');
  await act(async () => {
    view = create(React.createElement(SettingsTab, {route: {}} as TabProps<'我的'>));
  });
});
afterEach(async () => {
  globalThis.fetch = fetchOriginal;
  await act(async () => view.unmount());
});

test('连接测试不写密钥，也不因失败或成功切换当前服务', async () => {
  await press('Responses API');
  await input('模型名称', 'draft');
  await input('API Key', 'test-key-value');
  request.mockResolvedValueOnce({status: 401, text: async () => 'no'});
  await press('测试连接');
  expect(request.mock.calls[0][1].headers.Authorization).toBe('Bearer test-key-value');
  expect(readProtocol()).toBe('anthropic');
  expect(setGenericPassword).not.toHaveBeenCalled();
  expect(field('API Key').value).toBe('test-key-value');
  request.mockResolvedValueOnce({
    status: 200,
    text: async () =>
      JSON.stringify({
        status: 'completed',
        output: [{type: 'message', content: [{type: 'output_text', text: '橙色'}]}],
      }),
  });
  await press('测试连接');
  expect(notice()).toContain('连接成功');
  expect(setGenericPassword).not.toHaveBeenCalled();
  expect(readProtocol()).toBe('anthropic');
  await press('保存设置');
  expect(setGenericPassword).toHaveBeenCalledTimes(1);
  expect(readProtocol()).toBe('openai');
  expect(loadService('openai').model).toBe('draft');
  expect(field('API Key').value).toBe('');
});

test('切换地址清空未保存的密钥，远程服务缺少密钥时不会发请求', async () => {
  await input('API Key', 'draft-only');
  await input('服务地址', 'https://relay.example');
  expect(field('API Key').value).toBe('');
  await press('测试连接');
  expect(notice()).toContain('API Key');
  expect(request).not.toHaveBeenCalled();
  expect(() => endpointOf('anthropic', 'http://localhost.example')).toThrow('HTTPS');
  expect(() => endpointOf('anthropic', 'https://relay.example/v1?key=demo')).toThrow('查询参数');
  expect(endpointOf('openai', 'http://10.0.2.2:8787')).toBe('http://10.0.2.2:8787/v1/responses');
});

test('停止连接测试后，迟到的结果不会覆盖下一次测试的错误', async () => {
  await input('服务地址', 'http://localhost');
  let finish!: (res: unknown) => void;
  request.mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        finish = resolve;
      }),
  );
  await press('测试连接');
  await press('停止测试');
  expect(request.mock.calls[0][1].signal.aborted).toBe(true);
  request.mockResolvedValueOnce({
    status: 200,
    text: async () => '{"content":[],"stop_reason":"end_turn"}',
  });
  await press('测试连接');
  expect(notice()).toContain('空回复');
  await act(async () => {
    finish({status: 401, text: async () => 'old'});
  });
  expect(notice()).toContain('空回复');
});

test('长模型列表可以翻页，筛选后从第一页开始，选择后再保存', async () => {
  await input('服务地址', 'http://localhost');
  const data = Array.from({length: 61}, (_, i) => ({id: 'item-' + i}));
  request.mockResolvedValueOnce({ok: true, json: async () => ({data})});
  await press('获取模型列表');
  expect(button('item-6')).toBeUndefined();
  await press('下一页');
  expect(button('item-6')).toBeDefined();
  await input('筛选模型', 'ITEM-60');
  await press('item-60');
  expect(field('模型名称').value).toBe('item-60');
  expect(loadService('anthropic').model).toBe('original');
});

test('学习摘要只对已生效服务开启，保存新地址后默认关闭，预览不联网', async () => {
  const original = loadService('anthropic');
  await press('预览学习摘要');
  expect(
    view.root.findAllByType(Txt).some((t) => String(t.props.children).includes('课程已完成')),
  ).toBe(true);
  await input('服务地址', 'https://relay.example');
  await press('开启学习摘要');
  expect(isSharing(original.id)).toBe(true);
  await press('保存设置');
  expect(isSharing(loadService('anthropic').id)).toBe(false);
  expect(button('开启学习摘要')).toBeDefined();
  await press('开启学习摘要');
  await press('停止附带摘要');
  expect(isSharing(loadService('anthropic').id)).toBe(false);
  expect(isSharing(original.id)).toBe(true);
  expect(request).not.toHaveBeenCalled();
});
