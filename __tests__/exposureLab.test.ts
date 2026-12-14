import React from 'react';
import {act, create, type ReactTestRenderer} from 'react-test-renderer';
import {solve, type ExposureSettings} from '../src/camera/exposure';
import {initialExposure, previewEffects, describeChange, switchMode} from '../src/lab/exposureLab';
import {LabTab} from '../src/ui/LabTab';
import {ExposurePreview} from '../src/ui/ExposurePreview';
import {Button} from '../src/ui/theme';

test.each([12, 15])('EV %i 由 A 切 M 沿用测光读数，档位取整不误报过曝', (scene_ev) => {
  const a = {...initialExposure, scene_ev};
  const m = switchMode(a, 'M');
  expect(solve(m)).toEqual(solve(a));
  expect(solve(m).warning).toBe('');
  expect(solve({...m, shutter: '1/30'}).warning).toContain('过曝');
});

test('S 切 M 保留已求解光圈并停用固定 ISO 的曝光补偿', () => {
  const s: ExposureSettings = {...initialExposure, mode: 'S', iso: 100, shutter: '1/60', ev: 1};
  const m = switchMode(s, 'M');
  expect(m.aperture).toBe(solve(s).aperture);
  expect(m.aperture).not.toBe(s.aperture);
  expect(m.ev).toBe(0);
  expect(s.ev).toBe(1);
});

test('测光限幅不改变实际读数，预览使用相机解出的 ISO、光圈和快门', () => {
  const normal = previewEffects(solve(initialExposure));
  const night = previewEffects(solve({...initialExposure, scene_ev: 4}));
  expect(night.trail).toBeGreaterThan(normal.trail);
  expect(night.grain).toBeGreaterThan(normal.grain);
  const fixed: ExposureSettings = {...initialExposure, mode: 'M', iso: 100};
  const dark = solve({...fixed, aperture: 22});
  expect(dark.bias).toBeLessThan(-3);
  expect(previewEffects(dark)).toMatchObject({meter: -3, blur: 0});
  expect(previewEffects(solve({...fixed, shutter: '30"'})).meter).toBe(3);
  expect(normal.blur).toBeGreaterThan(0);
});

test('同样缩小光圈，A 档的自动快门与 M 档固定 ISO 给出不同的亮度反馈', () => {
  const a = initialExposure;
  const m: ExposureSettings = {...a, mode: 'M', iso: 100};
  expect(describeChange(a, {...a, aperture: 8})).toMatch(/背景更清晰.*快门.*基本不变/);
  expect(describeChange(m, {...m, aperture: 8})).toMatch(/背景更清晰.*画面变暗/);
  expect(describeChange(m, {...m, shutter: '1/30'})).toMatch(/拖影变长.*画面变亮/);
});

test('实验室切换场景、模式和 ISO 后可一键复位', async () => {
  let tree!: ReactTestRenderer;
  await act(async () => {
    tree = create(React.createElement(LabTab));
  });
  const button = (name: string) =>
    tree.root.findAllByType(Button).find((b) => (b.props.label ?? b.props.children) === name)!;
  const press = (name: string) =>
    act(async () => {
      button(name).props.onPress();
    });
  const preview = () => tree.root.findByType(ExposurePreview).props;
  try {
    await press('夜景 EV 4');
    expect(preview().scene.ev).toBe(4);
    const speed = preview().reading.shutter;
    await press('M 手动');
    expect(preview().reading.shutter).toBe(speed);
    await press('曝光补偿增加一格');
    expect(preview().reading.ev).toBeCloseTo(1 / 3);
    await press('ISO增加一格');
    expect(button('曝光补偿增加一格').props.disabled).toBe(true);
    expect(preview().reading.ev).toBe(0);
    await press('重置');
    expect(button('A 光圈优先').props.active).toBe(true);
    expect(preview().reading).toEqual(solve(initialExposure));
  } finally {
    await act(async () => tree.unmount());
  }
});
