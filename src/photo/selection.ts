import type {PreparedPhoto} from '../ai/photoReview';

export type SelectedPhoto = PreparedPhoto & {uri: string};

// Album providers can return duplicate URIs or two different URIs for the same photo.
export async function addPhotos(
  current: SelectedPhoto[],
  files: {uri: string}[],
  limit: number,
  prepare: (uri: string) => Promise<PreparedPhoto>,
  signal: AbortSignal,
) {
  const seen = new Set(current.map((photo) => photo.uri));
  const photos = [...current];
  let duplicates = 0,
    unreadable = 0,
    excess = 0;
  for (const {uri} of files) {
    if (signal.aborted) break;
    if (seen.has(uri)) {
      duplicates++;
      continue;
    }
    seen.add(uri);
    if (photos.length >= limit) {
      excess++;
      continue;
    }
    try {
      const data = await prepare(uri);
      if (signal.aborted) break;
      if (photos.some((photo) => photo.jpeg === data.jpeg)) duplicates++;
      else photos.push({...data, uri});
    } catch {
      unreadable++;
    }
  }
  const notice = [
    duplicates && `跳过 ${duplicates} 张重复照片。`,
    unreadable && `${unreadable} 张无法读取，请改选本机可打开的 JPEG 或 HEIF。`,
    excess && `已达 ${limit} 张上限，另有 ${excess} 张未添加。`,
  ]
    .filter(Boolean)
    .join('');
  return {photos, notice};
}
