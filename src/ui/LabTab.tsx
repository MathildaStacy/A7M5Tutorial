import React, {useState} from 'react';
import {ScrollView, View} from 'react-native';
import {formatEV, solve, type ExposureSettings} from '../camera/exposure';
import {describeChange, initialExposure, modeHint, scenes, switchMode} from '../lab/exposureLab';
import {Button, Card, Txt, color, styles as s} from './theme';
import {ExposureDials} from './ExposureDials';
import {ExposurePreview} from './ExposurePreview';

export function LabTab() {
  const [p, set] = useState(initialExposure);
  const [hint, explain] = useState(() => modeHint(initialExposure));
  const r = solve(p);
  function change(next: ExposureSettings) {
    explain(describeChange(p, next));
    set(next);
  }
  return (
    <ScrollView style={s.screen} contentContainerStyle={s.pad}>
      <View style={s.spread}>
        <View>
          <Txt style={s.eyebrow}>光圈 · 快门 · ISO</Txt>
          <Txt style={s.title}>曝光实验室</Txt>
        </View>
        <Button
          onPress={() => {
            set(initialExposure);
            explain(modeHint(initialExposure));
          }}
        >
          重置
        </Button>
      </View>
      <View style={s.wrap}>
        {scenes.map((sc) => (
          <Button
            key={sc.ev}
            active={p.scene_ev === sc.ev}
            onPress={() => change({...p, scene_ev: sc.ev})}
          >
            {sc.name + ' EV ' + sc.ev}
          </Button>
        ))}
      </View>
      <Card>
        <ExposurePreview scene={scenes.find((sc) => sc.ev === p.scene_ev)!} reading={r} />
        <View style={s.wrap}>
          <Txt style={s.num}>
            {r.shutter}　 F{r.aperture}　 ISO {r.iso}
          </Txt>
          <Txt style={{color: r.warning || Math.abs(r.bias) > 3 ? color.bad : color.sub}}>
            测光 {formatEV(r.bias)} EV
          </Txt>
        </View>
        {!!r.warning && <Txt style={{color: color.bad}}>{r.warning}</Txt>}
        <Txt accessibilityLiveRegion="polite" style={s.sub}>
          {hint}
        </Txt>
      </Card>
      <View style={s.wrap}>
        {(['M', 'A', 'S'] as const).map((m, i) => (
          <Button key={m} active={m === p.mode} onPress={() => change(switchMode(p, m))}>
            {['M 手动', 'A 光圈优先', 'S 快门优先'][i]}
          </Button>
        ))}
      </View>
      <Card>
        <ExposureDials settings={p} onChange={change} />
      </Card>
    </ScrollView>
  );
}
