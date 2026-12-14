import React from 'react';
import {Alert, Modal, NativeModules, TextInput} from 'react-native';
import {act, create, type ReactTestRenderer} from 'react-test-renderer';
import {pick} from '@react-native-documents/picker';
import {PhotoForm, PhotoReviewScreen, ReviewCard} from '../src/ui/PhotoReviewScreen';
import {Button, Txt} from '../src/ui/theme';
import {ModelPicker} from '../src/ui/ModelPicker';
import {evaluatePhotos, type Report} from '../src/ai/photoReview';
import {localService, readKey} from '../src/ai/services';
import {learningFor, isSharing} from '../src/data/learning';
import {readReports, saveReport} from '../src/data/db';
import {lessons} from '../src/lessons/catalog';

jest.mock('@react-native-documents/picker', () => ({pick: jest.fn()}));
jest.mock('react-native-safe-area-context', () => ({SafeAreaView: require('react-native').View}));
jest.mock('../src/ui/ModelPicker', () => ({ModelPicker: () => null}));
jest.mock('../src/ui/CameraStage', () => ({}));
jest.mock('../src/ai/photoReview', () => ({evaluatePhotos: jest.fn()}));
jest.mock('../src/ai/services', () => ({
  readProtocol: () => 'anthropic',
  loadService: () => ({
    id: 'test',
    protocol: 'anthropic',
    model: 'test',
    baseUrl: 'https://example.com',
  }),
  localService: jest.fn(),
  readKey: jest.fn(),
}));
jest.mock('../src/data/learning', () => ({isSharing: jest.fn(), learningFor: jest.fn()}));
jest.mock('../src/data/db', () => ({readReports: jest.fn(), saveReport: jest.fn()}));

const report: Report = {
  review: {title: '杯子', scores: [], goods: [], fixes: [], tags: []},
  grade: {passed: true, summary: '通过', unmet: []},
};
let view: ReactTestRenderer;
const saved = jest.fn();
const button = (name: string) =>
  view.root.findAllByType(Button).find((b) => b.props.children === name)!;
const press = async (name: string) => {
  await act(async () => {
    button(name).props.onPress();
  });
};
beforeEach(() => {
  jest.resetAllMocks();
  jest.spyOn(Alert, 'alert').mockImplementation(() => {});
  (pick as jest.Mock).mockResolvedValue([{uri: 'a'}, {uri: 'b'}]);
  NativeModules.PhotoPrep = {prepare: async (uri: string) => ({jpeg: uri})};
  (readReports as jest.Mock).mockReturnValue([
    {id: 1, createdAt: new Date(2026, 0, 1, 0, 30).toISOString(), report},
  ]);
  (readKey as jest.Mock).mockResolvedValue('test');
  (evaluatePhotos as jest.Mock).mockResolvedValue(report);
});
async function openTask() {
  await act(async () => {
    view = create(
      React.createElement(PhotoForm, {
        task: lessons[4].sections[3],
        lessonId: 'L4',
        settings: jest.fn(),
        onSaved: saved,
      }),
    );
  });
  expect(view.root.findAllByType(ReviewCard)).toHaveLength(1);
  await press('选择照片（0/2）');
  expect(view.root.findAllByType(ReviewCard)).toHaveLength(0);
}
afterEach(async () => {
  await act(async () => view.unmount());
  jest.restoreAllMocks();
});

test('停止读取密钥后立即重试，旧请求晚到时不得转发照片或清除新请求', async () => {
  await openTask();
  let release!: (key: string) => void;
  (readKey as jest.Mock).mockReturnValueOnce(
    new Promise((resolve) => {
      release = resolve;
    }),
  );
  await press('发送并验收');
  await press('停止复盘');
  await press('发送并验收');
  await act(async () => {
    release('old');
  });
  expect(evaluatePhotos).toHaveBeenCalledTimes(1);
  expect(saveReport).toHaveBeenCalledTimes(1);
  expect(saved).toHaveBeenCalledTimes(1);
});

test('调换图序后提交，写库失败可以本机重试而无须再次发送', async () => {
  await openTask();
  (saveReport as jest.Mock).mockImplementationOnce(() => {
    throw new Error('disk');
  });
  await press('前移一位');
  await act(async () => {
    view.root.findByType(TextInput).props.onChangeText('流水');
  });
  await press('发送并验收');
  const [photos, , intent] = (evaluatePhotos as jest.Mock).mock.calls[0];
  expect(photos.map((p: {uri: string}) => p.uri)).toEqual(['b', 'a']);
  expect(intent).toBe('流水');
  expect(saved).not.toHaveBeenCalled();
  await press('重试保存，无需重新发送');
  expect(saveReport).toHaveBeenCalledTimes(2);
  expect(saveReport).toHaveBeenLastCalledWith(report, 'L4');
  expect(evaluatePhotos).toHaveBeenCalledTimes(1);
  expect(saved).toHaveBeenCalledTimes(1);
  expect(view.root.findByType(TextInput).props.value).toBe('');
});

test('网络请求停止后，迟到的结果不能写入本机或完成课程', async () => {
  await openTask();
  let finish!: (value: Report) => void;
  (evaluatePhotos as jest.Mock).mockReturnValueOnce(
    new Promise((resolve) => {
      finish = resolve;
    }),
  );
  await press('发送并验收');
  await press('停止复盘');
  await act(async () => {
    finish(report);
  });
  expect(saveReport).not.toHaveBeenCalled();
  expect(saved).not.toHaveBeenCalled();
  expect(button('发送并验收').props.disabled).toBe(false);
});

test('查看本机记录后返回，选图和拍摄意图仍在', async () => {
  await openFree();
  await press('选择照片（0/4）');
  await act(async () => {
    view.root.findByType(TextInput).props.onChangeText('逆光');
  });
  await press('2026-01-01　杯子');
  await press('返回复盘列表');
  expect(button('选择照片（2/4）')).toBeDefined();
  expect(view.root.findByType(TextInput).props.value).toBe('逆光');
  expect(evaluatePhotos).not.toHaveBeenCalled();
  expect(Alert.alert).not.toHaveBeenCalled();
});

test('本地跨年夜的记录按设备日期分开显示', async () => {
  (readReports as jest.Mock).mockReturnValue([
    {id: 1, createdAt: new Date(2025, 11, 31, 23, 59).toISOString(), report},
    {id: 2, createdAt: new Date(2026, 0, 1, 0, 1).toISOString(), report},
  ]);
  await openFree();
  expect(button('2025-12-31　杯子')).toBeDefined();
  expect(button('2026-01-01　杯子')).toBeDefined();
});

async function openFree() {
  const close = jest.fn(),
    settings = jest.fn();
  await act(async () => {
    view = create(React.createElement(PhotoReviewScreen, {close, settings}));
  });
  return {close, settings};
}

async function confirmLeave() {
  const actions = jest.mocked(Alert.alert).mock.calls.at(-1)![2]!;
  expect(actions[0].style).toBe('cancel');
  await act(async () => {
    actions[1].onPress?.();
  });
}

test('缺少密钥时先提醒，允许离线选图，去设置前提醒丢失草稿', async () => {
  (readKey as jest.Mock).mockResolvedValue('');
  const {settings} = await openFree();
  expect(
    view.root.findAllByType(Txt).some((t) => String(t.props.children).includes('缺少 API Key')),
  ).toBe(true);
  expect(button('选择照片（0/4）').props.disabled).toBe(false);
  await press('选择照片（0/4）');
  await press('模型与 API 设置');
  expect(settings).not.toHaveBeenCalled();
  expect(evaluatePhotos).not.toHaveBeenCalled();
  expect(Alert.alert).toHaveBeenCalledTimes(1);
  await confirmLeave();
  expect(settings).toHaveBeenCalledWith('anthropic');
});

test('未选图时可直接去设置，模型列表跳转配置也保护拍摄意图', async () => {
  const {settings} = await openFree();
  await press('模型与 API 设置');
  expect(settings).toHaveBeenCalledTimes(1);
  expect(Alert.alert).not.toHaveBeenCalled();
  await act(async () => {
    view.root.findByType(TextInput).props.onChangeText('逆光');
  });
  await press('模型 · test');
  await act(async () => {
    view.root.findByType(ModelPicker).props.settings('openai');
  });
  expect(settings).toHaveBeenCalledTimes(1);
  expect(view.root.findByType(ModelPicker)).toBeDefined();
  await confirmLeave();
  expect(settings).toHaveBeenLastCalledWith('openai');
});

test('应用返回和系统返回都先保护选图，保存成功后直接退出，本地服务无需预检', async () => {
  (localService as jest.Mock).mockReturnValue(true);
  const {close} = await openFree();
  expect(readKey).not.toHaveBeenCalled();
  await press('选择照片（0/4）');
  await press('返回教练');
  expect(Alert.alert).toHaveBeenCalledTimes(1);
  await act(async () => {
    view.root.findByType(Modal).props.onRequestClose();
  });
  expect(Alert.alert).toHaveBeenCalledTimes(2);
  expect(close).not.toHaveBeenCalled();
  await press('发送并复盘');
  await press('返回教练');
  expect(close).toHaveBeenCalledTimes(1);
  expect(Alert.alert).toHaveBeenCalledTimes(2);
});

test('人像和流水顺序相反时可在发送前调整，未自动上传也未禁止提交', async () => {
  NativeModules.PhotoPrep = {
    prepare: async (uri: string) => ({jpeg: uri, exif: {mode: uri === 'a' ? 'S' : 'A'}}),
  };
  await openTask();
  const warning = () =>
    view.root.findAllByType(Txt).some((t) => String(t.props.children).includes('移到第一张'));
  expect(warning()).toBe(true);
  expect(button('发送并验收').props.disabled).toBe(false);
  await press('前移一位');
  expect(warning()).toBe(false);
  expect(evaluatePhotos).not.toHaveBeenCalled();
  await press('发送并验收');
  expect(jest.mocked(evaluatePhotos).mock.calls[0][9]?.lessonId).toBe('L4');
});

test('复盘仅在发送时读取当前服务的学习摘要，已开启时在选图页提示', async () => {
  jest.mocked(isSharing).mockReturnValue(true);
  jest.mocked(learningFor).mockReturnValue('常用 A 档');
  await openTask();
  expect(
    view.root.findAllByType(Txt).some((t) => String(t.props.children).includes('本次附带学习摘要')),
  ).toBe(true);
  expect(learningFor).not.toHaveBeenCalled();
  await press('发送并验收');
  expect(learningFor).toHaveBeenCalledWith('test');
  expect(jest.mocked(evaluatePhotos).mock.calls[0][9]).toEqual({
    lessonId: 'L4',
    learningSummary: '常用 A 档',
  });
});
