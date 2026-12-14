import manual from '../../../docs/spec/manual-kb.json';

const norm = (s: string) =>
  s
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[\s·・\-_/()（）「」"'.,，。、:：;；!?！？›>]+/g, '');

function grams(s: string) {
  const g = new Set<string>();
  for (let i = 0; i + 2 <= s.length; i++) g.add(s.slice(i, i + 2));
  return g;
}

// Common abbreviations and labels on the body differ from the menu titles.
const aliases: Record<string, string[]> = {
  custom_keys: ['C1', 'C2', 'C3', 'C4', 'AEL', 'AF-ON', '自定键', '自定义按键', '控制拨轮'],
  dial_setup: ['前拨盘', '后拨盘L'],
  exposure_comp: ['后拨盘R'],
  fn_menu: ['Fn'],
  finder_monitor_switch: ['EVF'],
  focus_mode: ['AF-C', '连续对焦', '自动对焦模式'],
  iso_auto_min_ss: ['ISO AUTO 最低快门', '最慢快门', '最低快门'],
  battery: ['充电'],
  ports: ['USB-C', 'HDMI'],
  card_slots: ['卡槽2', '插槽1', '插槽2'],
  lens_mount: ['卸下镜头', '拆镜头'],
  language: ['切换英文', '英文菜单'],
};

function buildIndex(kb: typeof manual) {
  const entries = kb.entries.map((e) => ({
    hit: {
      id: e.id,
      title: e.title,
      menuPath: e.menu_path,
      menuPathEn: e.menu_path_en,
      where: [e.menu_path, ...e.other_access].filter(Boolean).join('；'),
      factoryDefault: e.default,
      conditions: e.conditions,
      options: e.options,
      controls: e.controls,
      text: e.text,
      source: e.source.url,
    },
    terms: [e.title, ...e.keywords, ...(aliases[e.id] ?? [])],
  }));
  const menus = kb.menu_index.map((m, i) => {
    const title = m.path.split(' › ').pop()!;
    return {
      hit: {
        id: 'menu#' + i,
        title,
        menuPath: m.path,
        menuPathEn: m.path_en,
        where: m.path,
        text: m.summary,
        source: m.source_url,
      },
      terms: [title, m.path_en.split(' › ').pop()!],
    };
  });
  // Distinct photo and video settings can share a label or even a path.
  const covered = new Set(entries.map(({hit}) => hit.menuPath + '|' + hit.source));
  const extra = menus.filter(({hit}) => !covered.has(hit.menuPath + '|' + hit.source));
  return [...entries, ...extra].map(({hit, terms}) => {
    // Parent groups such as MENU › 设置 occur on hundreds of unrelated pages.
    const keys = terms.map(norm);
    return {hit, keys, head: grams(keys.join('|'))};
  });
}

let index: ReturnType<typeof buildIndex> | undefined;
const generic = new Set([
  '菜单',
  '设置',
  '相机',
  '我的',
  '拍照',
  '拍摄',
  '镜头',
  '机身',
  '照片',
  '怎么',
  '如何',
  '模式',
  'menu',
]);
export function search(kb: typeof manual, query: string, k = 3) {
  const q = norm(query);
  if (q.length < 2 || generic.has(q)) return [];
  const docs = kb === manual ? (index ??= buildIndex(kb)) : buildIndex(kb);
  const video = /录像|视频|动态影像/;
  const movie = video.test(q);
  const pairs = [...grams(q)].filter((pair) => /[\u3400-\u9fff]/.test(pair) && !generic.has(pair));
  // Short abbreviations must be complete tokens. EVF is not a query about EV.
  const tokens = query
    .normalize('NFKC')
    .toLowerCase()
    .match(/[a-z0-9]+(?:[-/][a-z0-9]+)*/g)
    ?.map(norm);
  const ranked = docs.map(({hit, keys, head}) => {
    const exactPath =
      q.startsWith('menu') &&
      hit.menuPath &&
      (q === norm(hit.menuPath) || q === norm(hit.menuPathEn ?? ''));
    let match = exactPath ? 60 : 0;
    for (const key of keys) {
      if (key.length < 2 || generic.has(key)) continue;
      if (key === q) match = Math.max(match, 30);
      else if (q.includes(key) && (!/^[a-z0-9]{2,3}$/.test(key) || tokens?.includes(key)))
        match = Math.max(match, 10 + key.length);
      else if (key.includes(q)) match = Math.max(match, 3);
    }
    const shared = pairs.filter((pair) => head.has(pair)).length;
    // A single shared pair in a longer question is too weak to support a menu path.
    const bonus = ('conditions' in hit ? 2 : 0) + (movie && video.test(hit.text) ? 4 : 0);
    const score = match > 0 || shared >= 2 ? match + shared + bonus : 0;
    return {hit, score, direct: match >= 10};
  });
  const direct = ranked.some((r) => r.direct);
  const hits = ranked
    .filter((r) => (direct ? r.direct : r.score > 0))
    .sort((a, b) => b.score - a.score);
  const detailed = new Set(hits.filter(({hit}) => 'conditions' in hit).map(({hit}) => hit.title));
  return hits
    .filter(
      ({hit}) =>
        !hit.menuPath?.startsWith('MENU › 主 ›') || !detailed.has(hit.title) || q.includes('主'),
    )
    .slice(0, k)
    .map(({hit}) => hit);
}
export const lookupManual = (query: string) => search(manual, query);
