import type { LinkedSlice, Read } from './world.ts';

function replyOf(stdout: string): LinkedSlice | undefined {
  try {
    const parsed = JSON.parse(stdout) as unknown;
    return typeof parsed === 'object' && parsed !== null && typeof (parsed as LinkedSlice).text === 'string' ? (parsed as LinkedSlice) : undefined;
  } catch {
    return undefined;
  }
}

export const withoutLinks = (read: Read): Read => (handle, cursor) => {
  const ran = read(handle, cursor);
  const slice = replyOf(ran.stdout);
  if (ran.status !== 0 || !slice) return ran;
  const kept: LinkedSlice = { ...slice };
  delete kept.links;
  delete kept.links_left_out;
  delete kept.links_next;
  return { ...ran, stdout: `${JSON.stringify(kept)}\n` };
};

const WRITTEN = /\b(?:(?:ask|run|decision|session):[0-9A-Za-z]+|ev:[0-9a-f]{64})\b/g;

export const linksFromText = (read: Read): Read => (handle, cursor) => {
  const ran = read(handle, cursor);
  const slice = replyOf(ran.stdout);
  if (ran.status !== 0 || !slice) return ran;
  const links = [...(slice.links ?? [])];
  for (const [written] of slice.text.matchAll(WRITTEN)) {
    if (!links.some((link) => link.handle === written)) links.push({ handle: written, kind: written.slice(0, written.indexOf(':')), line: 'named in the text of this slice' });
  }
  return { ...ran, stdout: `${JSON.stringify({ ...slice, links })}\n` };
};
