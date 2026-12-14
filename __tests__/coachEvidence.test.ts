import React from 'react';
import {Text} from 'react-native';
import {act, create, type ReactTestRenderer} from 'react-test-renderer';
import manual from '../docs/spec/manual-kb.json';
import {answerQuestion} from '../src/ai/coach/answer';
import {lookupManual} from '../src/ai/coach/kb';
import {menuReferences} from '../src/ai/coach/menuReferences';
import {CoachMarkdown} from '../src/ui/CoachMarkdown';
import type {AiService, Protocol} from '../src/ai/types';
import type {CoachTurn} from '../src/data/coachChats';

const service: AiService = {
  model: 'demo',
  protocol: 'anthropic',
  baseUrl: 'https://model.example',
  id: 'demo',
  effort: 'medium',
  disabled: [],
};
function question(text: string, prefix = ''): CoachTurn {
  return {
    id: 1,
    chatId: 1,
    model: service.model,
    question: text,
    messages: [{role: 'user', parts: [{t: 'text', text: prefix + text}]}],
    replies: [],
    status: '进行中',
  };
}
const ok = (data: unknown) => ({status: 200, text: async () => JSON.stringify(data)});

test.each([
  ['我的 C3 键是做什么的？', 'custom_keys'],
  ['后拨盘 R 怎么解锁', 'exposure_comp'],
  ['EVF 怎么用', 'finder_monitor_switch'],
  ['AF-C', 'focus_mode'],
  ['ISO AUTO 最低快门在哪设置', 'iso_auto_min_ss'],
  ['卡槽 2 能装什么卡', 'card_slots'],
  ['USB-C 接口有哪些', 'ports'],
])('口语或英文缩写优先查到对应条目 %s', (query, id) => {
  expect(lookupManual(query)[0]?.id).toBe(id);
});

test('空字段保持未知，单靠“菜单”和“设置”等词不能提供依据', () => {
  expect(lookupManual('菜单里怎么设置天文星图导航')).toEqual([]);
  expect(lookupManual('我的机身当前快门数是多少')).toEqual([]);
  expect(lookupManual('Fn 菜单')[0]).toMatchObject({factoryDefault: null});
  expect(lookupManual('怎么充电')[0]).toMatchObject({menuPath: null});
  expect(lookupManual('ISO AUTO 最低快门')[0]).toMatchObject({
    factoryDefault: '标准',
    conditions: [expect.stringContaining('P或A档')],
    source: expect.stringContaining('helpguide.sony.net'),
  });
});

test('照片与录像的文件格式同名，保留各自的菜单层级', () => {
  const photo = 'MENU › 拍摄 › 影像质量/记录 › 影像质量设置 › 文件格式';
  const video = 'MENU › 拍摄 › 影像质量/记录 › 文件格式';
  expect(lookupManual('拍照时在哪里改文件格式？')[0].menuPath).toBe(photo);
  expect(lookupManual('录像文件格式怎么选？')[0].menuPath).toBe(video);
  expect(lookupManual(video)[0].menuPath).toBe(video);
});

test.each<Protocol>(['anthropic', 'openai'])(
  '%s 首轮带入原问题的关联部件和已开启的摘要，关闭后不随追问重发',
  async (protocol) => {
    const turn = question('这个键怎么用？', '当前部件 btn_c3 · 对焦模式\n');
    const reply =
      protocol === 'anthropic'
        ? {content: [{type: 'text', text: '回放时可保护照片。'}], stop_reason: 'end_turn'}
        : {output_text: '回放时可保护照片。', status: 'completed'};
    const fetchImpl = jest.fn().mockResolvedValue(ok(reply));
    const summary = '当前 L1，复习手抖问题';
    await answerQuestion(turn, [], {...service, protocol}, '', jest.fn(), {fetchImpl}, summary);
    const request = JSON.parse(fetchImpl.mock.calls[0][1].body);
    const system = request.instructions ?? request.system[0].text;
    expect(system).toContain('"id":"custom_keys"');
    expect(system).toContain('回放时C3为保护');
    expect(system).toContain(summary);
    expect(JSON.stringify(turn)).not.toContain(summary);

    await answerQuestion(
      question('再举个例子'),
      turn.messages,
      {...service, protocol},
      '',
      jest.fn(),
      {fetchImpl},
    );
    const next = JSON.parse(fetchImpl.mock.calls[1][1].body);
    expect(next.instructions ?? next.system[0].text).toContain('本题自动检索 []');
    expect(fetchImpl.mock.calls[1][1].body).not.toContain(summary);
  },
);

test('按键工具注明出厂来源，手册路径分块合并后附上本地索引中的链接，不进入模型历史', async () => {
  const turn = question('ISO AUTO 最慢快门在哪里？');
  const entry = manual.entries.find((e) => e.id === 'iso_auto_min_ss')!;
  const fetchImpl = jest
    .fn()
    .mockResolvedValueOnce(
      ok({
        content: [{type: 'tool_use', name: 'get_camera_config', id: 'k', input: {}}],
        stop_reason: 'tool_use',
      }),
    )
    .mockResolvedValueOnce(
      ok({
        content: [
          {type: 'text', text: '打开 `MENU › 曝光/颜色 › '},
          {type: 'text', text: '曝光 › ISO AUTO最小速度`。'},
        ],
        stop_reason: 'end_turn',
      }),
    );
  await answerQuestion(turn, [], service, '', jest.fn(), {fetchImpl});
  const output = JSON.parse(fetchImpl.mock.calls[1][1].body).messages[2].content[0].content;
  expect(JSON.parse(output)).toMatchObject({
    source: expect.stringContaining('未读取用户真机'),
    defaults: {C4: expect.stringContaining('回放时')},
  });
  const note = turn.replies.at(-1)!.body;
  expect(note).toContain(entry.source.url);
  expect(JSON.stringify(turn.messages)).not.toContain(entry.source.url);
  let view!: ReactTestRenderer;
  await act(async () => {
    view = create(React.createElement(CoachMarkdown, {text: note}));
  });
  const links = view.root.findAllByType(Text).filter((t) => t.props.accessibilityRole === 'link');
  expect(links).toHaveLength(1);
  expect(links[0].props.onPress).toEqual(expect.any(Function));
  await act(async () => view.unmount());
});

test('逐条核对本地中英文完整路径，错误父级不因末项同名而被认可', () => {
  for (const {path, path_en} of manual.menu_index) {
    for (const route of [path, path_en]) {
      const notes = menuReferences(route);
      expect(notes).toContain('索尼帮助指南 · ');
      expect(notes).not.toContain('未能');
    }
  }
  const note = menuReferences('MENU › 拍摄 › 介质 › 格式化');
  expect(note).toContain('未能');
  expect(note).not.toContain('[格式化]');
  expect(menuReferences('按 MENU 键')).toBe('');
});
