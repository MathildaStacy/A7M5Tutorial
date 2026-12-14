import {
  allowsCompensation,
  clamp,
  formatEV,
  seconds,
  solve,
  type ExposureSettings,
} from '../camera/exposure';

export const scenes = [
  {name: '晴天', ev: 15, sky: '#659FCA', horizon: '#F5E8C3', land: '#59776B'},
  {name: '阴天', ev: 12, sky: '#7990A5', horizon: '#DBE1E3', land: '#566974'},
  {name: '室内', ev: 7, sky: '#B57F56', horizon: '#F3D3A2', land: '#80634E'},
  {name: '夜景', ev: 4, sky: '#18284D', horizon: '#657498', land: '#293954'},
];
export const initialExposure: ExposureSettings = {
  mode: 'A',
  scene_ev: scenes[1].ev,
  aperture: 2.8,
  shutter: '1/500',
  iso: 'AUTO',
  ev: 0,
};

// When the user takes over a dial, start from the last metered reading.
export function switchMode(p: ExposureSettings, mode: 'A' | 'S' | 'M'): ExposureSettings {
  const {aperture, shutter} = solve(p);
  return {...p, mode, aperture, shutter, ev: allowsCompensation(mode, p.iso) ? p.ev : 0};
}

// Relative teaching cues for one fixed scene, not a calibrated lens or sensor model.
export function previewEffects(r: ReturnType<typeof solve>) {
  return {
    blur: Math.max(0, 15 / r.aperture - 15 / 22),
    trail: clamp(650 * seconds(r.shutter), 0, 88),
    grain: clamp(Math.log2(r.iso / 100) / 24, 0, 0.4),
    shade: clamp(r.bias * 0.22, -0.93, 0.93),
    meter: clamp(r.bias, -3, 3),
  };
}

export function modeHint(p: ExposureSettings) {
  if (p.mode === 'A') return '转动光圈，观察远处楼房的清晰度。相机会自动调快门。';
  if (p.mode === 'S') return '调慢快门，观察球的拖影。相机会自动调光圈。';
  return p.iso === 'AUTO'
    ? '光圈和快门由你控制，自动 ISO 会跟随测光变化。'
    : '光圈、快门和 ISO 都由你控制，曝光补偿已停用。';
}

export function describeChange(before: ExposureSettings, after: ExposureSettings) {
  if (before.mode !== after.mode) return modeHint(after);
  const previous = solve(before);
  const next = solve(after);
  const diff = next.bias - previous.bias;
  const result = Math.abs(diff) < 0.2 ? '亮度基本不变' : diff > 0 ? '画面变亮' : '画面变暗';
  let change: string;
  if (before.scene_ev !== after.scene_ev) {
    change = after.scene_ev > before.scene_ev ? '环境光变强' : '环境光变弱';
  } else if (before.aperture !== after.aperture) {
    const effect = after.aperture > before.aperture ? '背景更清晰' : '背景更虚化';
    change = '光圈从 F' + before.aperture + ' 调到 F' + after.aperture + '，' + effect;
  } else if (before.shutter !== after.shutter) {
    const slower = seconds(after.shutter) > seconds(before.shutter);
    change =
      '快门从 ' +
      before.shutter +
      ' 调到 ' +
      after.shutter +
      (slower ? '，拖影变长' : '，拖影变短');
  } else if (before.iso !== after.iso) {
    change = after.iso === 'AUTO' ? '启用自动 ISO' : '固定 ISO 为 ' + after.iso;
    if (next.iso !== previous.iso)
      change += next.iso > previous.iso ? '，噪点更明显' : '，噪点减少';
  } else if (before.ev !== after.ev) {
    change = '曝光补偿调到 ' + formatEV(next.ev) + ' EV';
  } else return modeHint(after);

  const automatic: string[] = [];
  if (after.mode === 'A' && previous.shutter !== next.shutter) automatic.push('快门');
  if (after.mode === 'S' && previous.aperture !== next.aperture) automatic.push('光圈');
  if (after.iso === 'AUTO' && before.iso === 'AUTO' && previous.iso !== next.iso)
    automatic.push('ISO');
  return (
    change +
    (automatic.length ? '，相机自动调整' + automatic.join('和') : '') +
    '，' +
    result +
    '。'
  );
}
