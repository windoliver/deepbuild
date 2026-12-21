import { spawnSync } from 'node:child_process';
import { copyFileSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = fileURLToPath(new URL('.', import.meta.url));
const WORK = join(tmpdir(), 'deep-6136-evidence');
const OUT = join(WORK, 'out');
const record = JSON.parse(readFileSync(join(WORK, 'record.json'), 'utf8'));
const FLICKS = 705_600_000;
const INK = [0.12, 0.12, 0.13];
const MUTED = [0.4, 0.41, 0.44];
const GOOD = [0.05, 0.45, 0.2];
const BAD = [0.7, 0.15, 0.12];
const GAP = 16;
const VW = 640;
const VH = 360;
const TOP = 70;
const STILL_AT_MS = 3_000;

rmSync(OUT, { recursive: true, force: true });
mkdirSync(join(OUT, 'frames'), { recursive: true });
const composer = join(WORK, 'compose');
const built = spawnSync('swiftc', ['-O', '-o', composer, join(HERE, '../3807/compose.swift')], { encoding: 'utf8' });
if (built.status !== 0) throw new Error(built.stderr);
function compose(spec, name) {
  const file = join(WORK, `compose-${name}.json`);
  writeFileSync(file, JSON.stringify(spec));
  const ran = spawnSync(composer, [file], { encoding: 'utf8', maxBuffer: 1 << 26 });
  if (ran.status !== 0) throw new Error(`compose ${name}: ${ran.stderr}`);
}
const text = (s, x, y, size, o = {}) => ({ text: s, x, y, size, color: o.color ?? INK, bold: o.bold ?? false, mono: o.mono ?? false });

const beforeLabel = record.before.label === 'main' ? `main${record.mainCommit ? ` at ${record.mainCommit.slice(0, 10)}` : ''}` : `this head with DEEP_CANVAS_PLANT=reads_unread_asset_span`;
const window = (label) => JSON.parse(readFileSync(join(WORK, `${label}-frames.json`), 'utf8')).filter((f) => f.t !== null);
const fromTheSeek = (frames) => frames.slice(frames.findIndex((f) => f.atMs >= record.playAtMs && f.t < FLICKS / 20));
const counted = (label) => {
  const shown = fromTheSeek(window(label));
  return { views: new Set(shown.map((f) => f.seq)).size, frames: shown.length };
};
const tally = { before: counted(record.before.label), head: counted('head') };
const docT = (t) => (t === null ? 'none' : `${(t / FLICKS).toFixed(3)} s`);

function frameItems(b, h) {
  const items = [
    text(`deep-app's canvas panel in its real window: a glTF clock hand placed as a from_asset clip, played from 0 at ${(record.playAtMs / 1000).toFixed(0)} s into the run at a quarter of its rate`, GAP, 12, 15, { bold: true }),
    text(`${(h.atMs / 1000).toFixed(2)} s into the run · the time is the document time of the frame the panel shows`, GAP, 38, 13, { color: MUTED }),
    { img: b.file, x: GAP, y: TOP, w: VW, h: VH },
    { img: h.file, x: 2 * GAP + VW, y: TOP, w: VW, h: VH },
  ];
  const under = TOP + VH + 10;
  const shown = (n) => `${n.views} view frame${n.views === 1 ? '' : 's'} in ${n.frames} window frames from the seek and play`;
  items.push(text(`${beforeLabel}: shows t = ${docT(b.t)}`, GAP, under, 14, { mono: true, color: tally.before.views > 2 ? GOOD : BAD }));
  items.push(text(shown(tally.before), GAP, under + 22, 13, { color: MUTED }));
  items.push(text(`this PR: shows t = ${docT(h.t)}`, 2 * GAP + VW, under, 14, { mono: true, color: tally.head.views > 2 ? GOOD : BAD }));
  items.push(text(shown(tally.head), 2 * GAP + VW, under + 22, 13, { color: MUTED }));
  return items;
}

const nearest = (atMs) => record.before.frames.reduce((best, f) => (Math.abs(f.atMs - atMs) < Math.abs(best.atMs - atMs) ? f : best));
const pairs = record.head.map((h) => [nearest(h.atMs), h]);
const width = 2 * VW + 3 * GAP;
const height = TOP + VH + 60;
compose({
  width, height, ground: [0.97, 0.97, 0.96],
  frames: pairs.map(([b, h], k) => ({ out: join(OUT, 'frames', `w-${String(k).padStart(4, '0')}.png`), items: frameItems(b, h) })),
}, 'window');
const ff = spawnSync('ffmpeg', ['-y', '-loglevel', 'error', '-framerate', String(record.fps), '-i', join(OUT, 'frames', 'w-%04d.png'), '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-vf', 'scale=trunc(iw/2)*2:trunc(ih/2)*2', join(OUT, 'clock-6136-window.mp4')], { encoding: 'utf8' });
if (ff.status !== 0) throw new Error(`ffmpeg: ${ff.stderr}`);
const still = pairs.reduce((best, [, h], k) => (Math.abs(h.atMs - STILL_AT_MS) < Math.abs(pairs[best][1].atMs - STILL_AT_MS) ? k : best), 0);
copyFileSync(join(OUT, 'frames', `w-${String(still).padStart(4, '0')}.png`), join(OUT, 'clock-6136-window-frame.png'));
console.log(JSON.stringify({ out: OUT, pairs: pairs.length, still: pairs[still][1].atMs, views: tally }, null, 1));
