import React from 'react';
import {View} from 'react-native';
import Svg, {
  Circle,
  Defs,
  FeGaussianBlur,
  Filter,
  G,
  LinearGradient,
  Path,
  Rect,
  Stop,
} from 'react-native-svg';
import {previewEffects, type scenes} from '../lab/exposureLab';
import type {solve} from '../camera/exposure';
import {color, styles as s, Txt} from './theme';

// Two static paths keep the grain in place between adjustments without mounting
// hundreds of native views or regenerating random positions on each render.
function speckles(seed: number) {
  const sample = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  return Array.from(
    {length: 930},
    () => 'M' + Math.floor(sample() * 340) + ' ' + Math.floor(sample() * 145) + 'h1.2',
  ).join('');
}
const dark = speckles(31),
  light = speckles(83);
const ticks = Array.from({length: 19}, (_, i) => 'M' + (2 + i * 12) + ' 1v' + (i % 3 ? 4 : 9)).join(
  '',
);

function Ball({x, opacity}: {x: number; opacity: number}) {
  return (
    <G transform={'translate(' + x + ' 84)'}>
      <Circle opacity={opacity} r={18} fill="#EA6C2D" stroke="#542E26" strokeWidth={1.5} />
      <Path
        opacity={opacity}
        d="M-17 -6L17 6M6 -17L-6 17M-9 -15Q-2 -2 -17 6M9 15Q2 2 17 -6"
        stroke="#542E26"
        strokeWidth={1.7}
        fill="none"
      />
      <Path
        opacity={opacity}
        d="M-11 -8Q-6 -15 1 -14"
        stroke="#FFBD79"
        strokeWidth={2.5}
        fill="none"
      />
    </G>
  );
}

export function ExposurePreview({
  scene,
  reading,
}: {
  scene: (typeof scenes)[number];
  reading: ReturnType<typeof solve>;
}) {
  const {blur, trail, grain, shade, meter} = previewEffects(reading);
  const copies = Math.min(8, Math.floor(trail / 2));
  return (
    <>
      <Svg width="100%" height={145} viewBox="0 0 340 145" preserveAspectRatio="xMidYMid slice">
        <Defs>
          <LinearGradient id="sky" x1="0%" x2="0%" y1="0%" y2="100%">
            <Stop offset="0" stopColor={scene.sky} />
            <Stop offset="1" stopColor={scene.horizon} />
          </LinearGradient>
          <Filter id="defocus">
            <FeGaussianBlur stdDeviation={blur} />
          </Filter>
        </Defs>
        <Rect width={340} height={145} fill="url(#sky)" />
        <G filter={blur ? 'url(#defocus)' : undefined}>
          <Circle cx={262} cy={33} r={scene.ev === 4 ? 10 : 17} fill="#FFF0CC" />
          <Path
            fill={scene.land}
            opacity={0.55}
            d="M0 66L45 32L98 73L175 21L237 70L299 34L340 58V110H0Z"
          />
          <Path
            fill={scene.land}
            d="M0 100V52H24V70H44V34H78V83H94V55H124V74H155V62H188V78H238V53H267V66H299V37H340V110H0Z"
          />
          <Path
            stroke="#FFE8AA"
            strokeWidth={4}
            strokeDasharray="5 5"
            opacity={scene.ev === 4 ? 1 : 0.5}
            d="M49 42h24M49 51h24M49 60h24M99 63h20M99 72h20M244 61h20M244 70h20M305 46h35M305 55h35M305 64h35"
          />
        </G>
        {scene.ev === 7 && (
          <Path d="M66 0V108M280 0V108M0 26H340" stroke="#493C38" strokeWidth={8} />
        )}
        <Rect y={99} width={340} height={46} fill={scene.ev === 7 ? '#B98963' : '#426A6B'} />
        <Path
          d="M0 104H340M0 136H340M123 104L86 145M236 104L270 145"
          stroke="#F2DEC4"
          strokeWidth={1.8}
          fill="none"
        />
        <Path
          d="M180 119h38"
          strokeLinecap="round"
          stroke="#152637"
          strokeWidth={6}
          opacity={0.35}
        />
        {Array.from({length: copies}, (_, i) => (
          <Ball
            key={i}
            x={200 - (trail * (copies - i)) / copies}
            opacity={0.08 + (0.22 * i) / copies}
          />
        ))}
        <Ball x={200} opacity={1 - copies * 0.045} />
        {grain > 0 && (
          <>
            <Path d={dark} stroke="#000" opacity={grain} />
            <Path d={light} stroke="#fff" opacity={grain} />
          </>
        )}
        <Rect
          width={340}
          height={145}
          fill={shade > 0 ? '#fff' : '#000'}
          opacity={Math.abs(shade)}
        />
      </Svg>
      <View style={s.row}>
        <Txt style={s.sub}>−3</Txt>
        <View style={{flex: 1}}>
          <Svg width="100%" height={16} viewBox="0 0 220 16" preserveAspectRatio="none">
            <Path d={ticks} stroke={color.muted} />
            <Rect x={108 + meter * 36} width={4} height={16} rx={2} fill={color.accent} />
          </Svg>
        </View>
        <Txt style={s.sub}>+3</Txt>
      </View>
    </>
  );
}
