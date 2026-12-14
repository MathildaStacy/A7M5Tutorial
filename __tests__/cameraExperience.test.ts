import React from 'react';
import {act, create, type ReactTestRenderer} from 'react-test-renderer';
import {AppState} from 'react-native';
import {useIsFocused} from '@react-navigation/native';
import WebView from 'react-native-webview';
import {useAcademy} from '../src/camera/store';
import {startPractice} from '../src/camera/practice';
import {recordPractice} from '../src/data/db';
import {CameraTab} from '../src/ui/CameraTab';
import {Button} from '../src/ui/theme';
import type {TabProps} from '../src/ui/routes';

jest.mock('../src/data/db', () => ({
  readSetting: (_key: string, fallback: unknown) => fallback,
  writeSetting: jest.fn(),
  recordPractice: jest.fn((score) => score),
}));
jest.mock('react-native', () => ({
  AppState: {currentState: 'active', addEventListener: jest.fn(() => ({remove: jest.fn()}))},
  Pressable: 'Pressable',
  ScrollView: 'ScrollView',
  StyleSheet: {create: (styles: unknown) => styles},
  Text: 'Text',
  View: 'View',
}));
jest.mock('@react-navigation/native', () => ({useIsFocused: jest.fn(() => true)}));
jest.mock('react-native-webview', () => 'WebView');
jest.mock('lucide-react-native', () => ({Search: 'Search', X: 'X'}));
jest.mock('react-native-safe-area-context', () => ({}));

const state = useAcademy.getState;
let view: ReactTestRenderer | undefined;
const postMessage = jest.fn();
function button(label: string) {
  return view!.root.findAllByType(Button).find((b) => b.props.children === label);
}
async function render() {
  await act(async () => {
    const element = React.createElement(CameraTab, {} as TabProps<'相机'>);
    if (view) view.update(element);
    else view = create(element, {createNodeMock: () => ({postMessage})});
  });
}
afterEach(async () => {
  if (view) await act(async () => view!.unmount());
  view = undefined;
  useAcademy.setState(useAcademy.getInitialState(), true);
  jest.useRealTimers();
  jest.clearAllMocks();
});

test('切换部件、收起详情或开始练习时清除未确认的选择，拨轮操作仍可确认', () => {
  const {select, operate, clearSelection, startQuiz} = state();
  select('btn_c2');
  operate('btn_c2');
  select('wheel');
  operate('wheel', 'plus');
  expect(state().camera.choice?.field).toBe('focusArea');
  select('btn_center');
  operate('btn_center');
  expect(state().camera.focusArea).not.toBe('广域');
  for (const exit of [() => select('shutter'), clearSelection, startQuiz]) {
    select('btn_c2');
    operate('btn_c2');
    expect(state().camera.choice).toBeTruthy();
    exit();
    expect(state().camera.choice).toBeNull();
  }
});

test('双击同一部件只判一题，错题近看正确部件后再继续，最后只记一次分', () => {
  jest.useFakeTimers();
  const {select, nextQuestion} = state();
  const quiz = {...startPractice(), questions: ['power', 'shutter', 'btn_afon']};
  useAcademy.setState({quiz});
  select('power');
  jest.advanceTimersByTime(150);
  select('power');
  expect(state().quiz).toMatchObject({index: 1, score: 1});
  select('wheel');
  expect(state()).toMatchObject({view: 'top', closeUp: true, quiz: {correction: 'shutter'}});
  expect(state().quiz?.feedback).toContain('顶部握把');
  select('btn_afon');
  expect(state().quiz?.index).toBe(2);
  nextQuestion();
  expect(state()).toMatchObject({closeUp: false, quiz: {correction: null}});
  select('btn_afon');
  select('shutter');
  expect(recordPractice).toHaveBeenCalledTimes(1);
  expect(recordPractice).toHaveBeenCalledWith(2);
});

test('近看后切换全景会退出特写，重复点全景仍会重置视角', async () => {
  state().select('shutter');
  await render();
  await act(async () => {
    view!.root.findByType(WebView).props.onMessage({nativeEvent: {data: '{"ev":"ready"}'}});
  });
  await act(async () => button('近看部件')!.props.onPress());
  expect(state().closeUp).toBe(true);
  postMessage.mockClear();
  for (let i = 0; i < 2; i++) await act(async () => button('全景')!.props.onPress());
  expect(state().closeUp).toBe(false);
  const views = postMessage.mock.calls
    .map(([payload]) => JSON.parse(payload))
    .filter((v) => v.cmd === 'view');
  expect(views).toHaveLength(2);
  expect(views.every((v) => v.view === 'overview' && !v.focus)).toBe(true);
});

test('回放时 DISP 禁用，避免拨轮误切到另一张照片', async () => {
  state().operate('shutter');
  state().operate('btn_play');
  state().select('lcd');
  await render();
  expect(button('切换 DISP')?.props.disabled).toBe(true);
});

test('启动超时只计算前台聚焦的等待时间，超时后可以重新加载', async () => {
  jest.useFakeTimers();
  const advance = async (ms: number) =>
    act(async () => {
      jest.advanceTimersByTime(ms);
    });
  await render();
  await advance(20000);
  jest.mocked(useIsFocused).mockReturnValue(false);
  await render();
  await advance(30000);
  expect(button('重新加载')).toBeUndefined();
  jest.mocked(useIsFocused).mockReturnValue(true);
  await render();
  const change = jest.mocked(AppState.addEventListener).mock.calls[0][1] as (
    status: string,
  ) => void;
  await act(async () => change('background'));
  await advance(30000);
  expect(button('重新加载')).toBeUndefined();
  await act(async () => change('active'));
  await advance(24999);
  expect(button('重新加载')).toBeUndefined();
  await advance(1);
  await act(async () => button('重新加载')!.props.onPress());
  expect(button('重新加载')).toBeUndefined();
});

test('WebView 双击复位后退出近看并选中全景，保留部件说明', async () => {
  state().select('shutter', true);
  await render();
  const receive = (ev: string) =>
    act(async () => {
      view!.root.findByType(WebView).props.onMessage({nativeEvent: {data: JSON.stringify({ev})}});
    });
  await receive('ready');
  await act(async () => button('近看部件')!.props.onPress());
  await receive('resetView');
  expect(state()).toMatchObject({view: 'overview', closeUp: false, selected: 'shutter'});
  expect(button('全景')?.props.active).toBe(true);
});
