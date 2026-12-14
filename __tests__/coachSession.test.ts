import React from 'react';
import {ScrollView, TextInput} from 'react-native';
import {act, create, type ReactTestRenderer} from 'react-test-renderer';
import {CoachTab} from '../src/ui/CoachTab';
import {ChatHistory} from '../src/ui/ChatHistory';
import {Button} from '../src/ui/theme';
import type {TabProps} from '../src/ui/routes';
import {useAcademy} from '../src/camera/store';
import {answerQuestion} from '../src/ai/coach/answer';
import {requestModel} from '../src/ai/agent';
import {setSharing} from '../src/data/learning';
import {loadService} from '../src/ai/services';
import {deleteChat, lastChat, listChats, readTurns} from '../src/data/coachChats';

jest.mock('@op-engineering/op-sqlite', () => require('./support/sqlite'));
jest.mock('react-native-keychain', () => ({getGenericPassword: async () => ({password: 'demo'})}));
jest.mock('@react-navigation/native', () => ({useFocusEffect: () => {}}));
jest.mock('lucide-react-native', () => ({ChevronDown: () => null}));
jest.mock('../src/ui/ModelPicker', () => ({ModelPicker: () => null}));
jest.mock('../src/ui/PhotoReviewScreen', () => ({PhotoReviewScreen: () => null}));
jest.mock('../src/ui/ChatHistory', () => ({ChatHistory: () => null}));
jest.mock('../src/ai/coach/answer', () => ({answerQuestion: jest.fn()}));

let view: ReactTestRenderer;
const input = () => view.root.findByType(TextInput).props;
const button = (title: string) =>
  view.root.findAllByType(Button).find((b) => b.props.children === title);
const press = async (title: string) => {
  await act(async () => {
    await button(title)!.props.onPress();
  });
};
const type = async (text: string) => {
  await act(async () => input().onChangeText(text));
};

describe('教练对话', () => {
  beforeEach(async () => {
    jest.mocked(answerQuestion).mockImplementation(async (turn) => {
      turn.replies.push({body: '收到'});
      return {status: '已完成', usage: []};
    });
    await act(async () => {
      view = create(React.createElement(CoachTab, {} as TabProps<'AI 教练'>));
    });
  });
  afterEach(async () => {
    await act(async () => view.unmount());
    for (const chat of listChats()) deleteChat(chat.id);
    jest.clearAllMocks();
  });

  test('切换对话分别保留草稿和关联部件，发送后只在该条问题上附加部件', async () => {
    await type('拍运动怎么对焦？');
    await press('发送');
    const saved = lastChat();
    await type('手动写的追问');
    await act(async () => useAcademy.setState({topic: 'btn_c3'}));
    expect(input().value).toBe('手动写的追问');
    await press('新对话');
    expect(input().value).toBe('');
    await type('新对话的草稿');
    await press('对话记录');
    await act(async () => view.root.findByType(ChatHistory).props.select(saved));
    expect(input().value).toBe('手动写的追问');
    expect(button('取消关联')).toBeDefined();
    await press('发送');
    expect(button('取消关联')).toBeUndefined();
    await type('如何拍风景？');
    await press('发送');
    const [, linked, other] = readTurns(saved);
    expect(linked.messages[0].parts[0]).toMatchObject({text: expect.stringContaining('btn_c3')});
    expect(other.messages[0].parts[0]).toEqual({t: 'text', text: '如何拍风景？'});
    await press('返回草稿');
    expect(input().value).toBe('新对话的草稿');
  });

  test('每次发送按当前服务决定是否附带学习摘要，关闭后不再传入', async () => {
    const service = loadService('anthropic');
    await type('一');
    await press('发送');
    setSharing(service.id, true);
    await type('二');
    await press('发送');
    setSharing(service.id, false);
    await type('三');
    await press('发送');
    expect(jest.mocked(answerQuestion).mock.calls.map((args) => args[6])).toEqual([
      undefined,
      expect.stringContaining('课程已完成 0/6'),
      undefined,
    ]);
    expect(JSON.stringify(readTurns(lastChat()))).not.toContain('课程已完成');
  });

  test('照片复盘入口固定在教练顶部，打开旧对话无需滚回第一条', async () => {
    await type('想拍星空');
    await press('发送');
    const feed = view.root.findByType(ScrollView);
    expect(button('照片复盘')).toBeDefined();
    expect(feed.findAllByType(Button).some((b) => b.props.children === '照片复盘')).toBe(false);
  });

  test('空回复允许原地重发，不消耗当前草稿', async () => {
    jest.mocked(answerQuestion).mockResolvedValueOnce({status: '已完成', usage: []});
    await type('拍夜景');
    await press('发送');
    const failed = readTurns(lastChat())[0];
    expect(failed.status).toContain('没有返回');
    await type('未发送');
    await press('重新发送');
    expect(input().value).toBe('未发送');
    expect(readTurns(lastChat())).toMatchObject([{id: failed.id, status: '已完成'}]);
  });

  test('修改预填问题后可移除部件，保留编辑内容', async () => {
    await act(async () => useAcademy.setState({topic: 'btn_c3'}));
    expect(input().value).toContain('怎么用？');
    await type('想了解光圈');
    await press('取消关联');
    expect(input().value).toBe('想了解光圈');
    await press('发送');
    expect(readTurns(lastChat())[0].messages[0].parts).toEqual([{t: 'text', text: '想了解光圈'}]);
  });

  test('停止时保留已收到的片段，忽略停止后送达的文字', async () => {
    jest
      .mocked(answerQuestion)
      .mockImplementationOnce(async (_turn, _past, _svc, _key, _save, events) => {
        events.onText?.('已收到');
        await new Promise<void>((resolve) =>
          events.signal!.addEventListener('abort', () => resolve()),
        );
        events.onText?.('迟到的回复');
        throw new Error('已停止');
      });
    await type('怎么调 ISO？');
    await act(async () => {
      void button('发送')!.props.onPress();
    });
    await press('停止');
    expect(readTurns(lastChat())[0]).toMatchObject({status: '已停止', replies: [{body: '已收到'}]});
  });
});

test('准备图片时停止不会发送请求', async () => {
  const controller = new AbortController();
  const fetchImpl = jest.fn();
  await expect(
    requestModel(
      {
        service: loadService('anthropic'),
        system: '',
        history: [{role: 'user', parts: [{t: 'image', mediaType: 'image/jpeg', ref: '1'}]}],
        readImage: async () => {
          controller.abort();
          return 'QUJD';
        },
      },
      '',
      {signal: controller.signal, fetchImpl},
    ),
  ).rejects.toMatchObject({code: 'cancelled'});
  expect(fetchImpl).not.toHaveBeenCalled();
});

test.each([200, 400])(
  '停止后忽略晚到的 HTTP %i 响应，不重试也不修改模型兼容设置',
  async (status) => {
    const controller = new AbortController();
    const onService = jest.fn();
    const fetchImpl = jest.fn(async () => ({
      status,
      text: async () => {
        controller.abort();
        return JSON.stringify(
          status === 400 ? {error: 'unknown strict'} : {content: [], stop_reason: 'end_turn'},
        );
      },
    }));
    await expect(
      requestModel({service: loadService('anthropic'), history: [], system: ''}, '', {
        signal: controller.signal,
        onService,
        fetchImpl,
      }),
    ).rejects.toMatchObject({code: 'cancelled'});
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    expect(onService).not.toHaveBeenCalled();
  },
);
