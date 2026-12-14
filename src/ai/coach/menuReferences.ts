import manual from '../../../docs/spec/manual-kb.json';

// Preserve the complete hierarchy. Matching only the final label confuses, for example,
// still and video file formats. Only URLs from the bundled Sony index can become links.
const pathKey = (path: string) =>
  path.normalize('NFKC').toLowerCase().replace(/[>→]/g, '›').replace(/\s+/g, '');

const paths = new Map<string, {label: string; url: string}>();
for (const item of manual.menu_index) {
  for (const path of [item.path, item.path_en]) {
    const key = pathKey(path);
    const prior = paths.get(key);
    // Some paths have distinct entries for shooting stills and movies.
    const url = prior && prior.url !== item.source_url ? manual.camera.guide_url : item.source_url;
    paths.set(key, {label: item.path.split(' › ').pop()!, url});
  }
}

export function menuReferences(text: string) {
  const links = new Set<string>();
  let unknown = false;
  const routes = text.match(/\bMENU[ \t]*[›>→][^\n`*，,。；;：:！？!?「」【】\[\]]+/gi) ?? [];
  for (const route of routes) {
    const entry = paths.get(pathKey(route));
    if (entry) links.add('[' + entry.label + '](' + entry.url + ')');
    else unknown = true;
  }
  const notes = [];
  if (links.size) notes.push('索尼帮助指南 · ' + [...links].join(' · '));
  if (unknown)
    notes.push(
      '有菜单路径未能在本地索引中核实，请先对照[索尼帮助指南](' +
        manual.camera.guide_url +
        ')确认。',
    );
  return notes.join('\n');
}
