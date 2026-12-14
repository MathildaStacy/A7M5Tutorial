import {act, initialCamera, screenState, type CameraState} from '../src/camera/state';
import {seconds} from '../src/camera/exposure';

test.each(['dial_front', 'dial_rear_l'])(
  '%s 在拍照 P 档可进入 P*，保留机顶 P 档和目标曝光',
  (dial) => {
    const camera: CameraState = {...initialCamera(), mode: 'P'};
    const base = screenState(camera);
    const shifted = act(camera, dial, 'plus');
    const result = screenState(shifted);
    expect(result.mode).toBe('P*');
    expect(result.positions.mode_dial).toBe('P');
    expect(result.aperture).toBeGreaterThan(base.aperture);
    expect(seconds(result.shutter)).toBeGreaterThan(seconds(base.shutter));
    expect(result.iso).toBe(base.iso);
    expect(Math.abs(result.bias - base.bias)).toBeLessThan(1 / 6);
    expect(screenState(act(shifted, dial, 'minus'))).toMatchObject({
      mode: 'P',
      aperture: base.aperture,
      shutter: base.shutter,
    });
    const brighter = screenState({...shifted, scene_ev: 14});
    expect(brighter.mode).toBe('P*');
    expect(brighter.aperture).toBeGreaterThan(screenState({...camera, scene_ev: 14}).aperture);
    expect(act(shifted, 'mode_dial', 'plus').programShift).toBe(0);
    expect(act(shifted, 'power').programShift).toBe(0);
  },
);

test('P 档拍照到达镜头边界、切到录像都不强行改变组合', () => {
  const camera: CameraState = {...initialCamera(), mode: 'P', scene_ev: 6};
  expect(act(camera, 'dial_front', 'minus').programShift).toBe(0);
  const movie = act(camera, 'mode_switch');
  expect(act(movie, 'dial_rear_l', 'plus').programShift).toBe(0);
});

test('摇杆在点区域按下只回中，广域按下才启动中央 AF，手动对焦不显示已合焦', () => {
  const spot = {...initialCamera(), focusArea: '点: M'};
  const focused = act(spot, 'shutter', 'half');
  const moved = act(focused, 'joystick', 'right');
  expect(moved).toMatchObject({focusPoint: [1, 0], focused: false});
  const centered = act(moved, 'joystick');
  expect(centered).toMatchObject({focusPoint: [0, 0], focused: false});
  expect(act(centered, 'shutter', 'half').focused).toBe(true);
  expect(act(initialCamera(), 'joystick').focused).toBe(true);
  expect(act({...initialCamera(), lensAF: false}, 'joystick').focused).toBe(false);
  expect(screenState({...moved, mode: 'AUTO'}).focusCenter).toEqual([0.5, 0.5]);
});

function twoShots() {
  const wide = act(initialCamera(), 'shutter');
  const tele = act({...wide, focusArea: '点: M', focal: 70}, 'joystick', 'right');
  return act(act(tele, 'shutter'), 'btn_play');
}

test('普通回放可转拨轮或左右换片，放大后从拍摄焦点开始，转动调倍率，方向键移动', () => {
  const playback = twoShots();
  expect(act(playback, 'wheel', 'up').photoIndex).toBe(1);
  expect(act(playback, 'wheel', 'left').photoIndex).toBe(0);
  expect(act(playback, 'wheel', 'plus').photoIndex).toBe(0);
  const zoom = act(playback, 'btn_afon');
  expect(zoom.zoomCenter).toEqual(playback.photos[1].focusCenter);
  expect(zoom.zoomCenter[0]).toBeGreaterThan(0.5);
  const enlarged = act(zoom, 'wheel', 'plus');
  expect(enlarged).toMatchObject({photoIndex: 1, zoom: 4});
  const moved = act(enlarged, 'wheel', 'down');
  expect(moved.zoomCenter[1]).toBeGreaterThan(enlarged.zoomCenter[1]);
  expect(moved.photoIndex).toBe(1);
  expect(act(moved, 'wheel', 'minus').zoom).toBe(2);
  for (const key of ['btn_center', 'btn_menu']) {
    expect(act(moved, key)).toMatchObject({overlay: 'play', zoom: 1, zoomCenter: [0.5, 0.5]});
  }
});

test('放大期间三个机身转盘保留倍率换片，显示拍摄参数且不会误改拍摄设置', () => {
  const zoom = act(twoShots(), 'btn_afon');
  for (const id of ['dial_front', 'dial_rear_l', 'dial_rear_r']) {
    const switched = act(zoom, id, 'plus');
    expect(switched).toMatchObject({
      photoIndex: 0,
      zoom: zoom.zoom,
      aperture: zoom.aperture,
      ev: zoom.ev,
    });
    expect(screenState(switched).playback?.focal).toBe(24);
    expect(screenState(switched).focal).toBe(70);
  }
  expect(act({...zoom, rearLock: true}, 'dial_rear_r', 'plus').photoIndex).toBe(1);
});

test('缺少自动合焦信息时从照片中心放大，平移和缩放不会越出图像边界', () => {
  const mf = act({...initialCamera(), lensAF: false, focusArea: '点: M'}, 'joystick', 'right');
  const playback = act(act(mf, 'shutter'), 'btn_play');
  let zoom = act(playback, 'btn_afon');
  expect(zoom.zoomCenter).toEqual([0.5, 0.5]);
  for (let i = 0; i < 40; i++) {
    zoom = act(zoom, 'wheel', 'plus');
    zoom = act(act(zoom, 'wheel', 'right'), 'wheel', 'up');
  }
  expect(zoom.zoomCenter).toEqual([1 - 0.5 / zoom.zoom, 0.5 / zoom.zoom]);
  for (let i = 0; i < 3; i++) {
    zoom = act(zoom, 'wheel', 'minus');
    expect(zoom.zoomCenter[0]).toBeLessThanOrEqual(1 - 0.5 / zoom.zoom);
    expect(zoom.zoomCenter[1]).toBeGreaterThanOrEqual(0.5 / zoom.zoom);
  }
});

test('P* 拍摄后退出程序转换，回放仍保留原来的模式和参数', () => {
  const camera = act({...initialCamera(), mode: 'P'}, 'dial_front', 'plus');
  const {aperture, shutter, iso} = screenState(camera);
  const switched = act(act(camera, 'shutter'), 'mode_dial', 'plus');
  const view = screenState(act(switched, 'btn_play'));
  expect(view.mode).toBe('A');
  expect(view.playback).toMatchObject({mode: 'P*', aperture, shutter, iso});
});
