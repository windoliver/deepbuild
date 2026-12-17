import { spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = fileURLToPath(new URL('.', import.meta.url));
const WORK = join(tmpdir(), 'deep-3807-evidence');
const OUT = join(WORK, 'out');
const record = JSON.parse(readFileSync(join(WORK, 'record.json'), 'utf8'));
const [head, planted] = record.runs;
const FLICKS = 705_600_000;
const INK = [0.12, 0.12, 0.13];
const MUTED = [0.4, 0.41, 0.44];
const GOOD = [0.05, 0.45, 0.2];
const BAD = [0.7, 0.15, 0.12];
const byKey = Object.fromEntries(record.cells.map((c) => [c.key, c]));
const short = (h) => (h ? h.slice(0, 12) : 'none');

rmSync(OUT, { recursive: true, force: true });
mkdirSync(join(OUT, 'frames'), { recursive: true });

const composer = join(WORK, 'compose');
const built = spawnSync('swiftc', ['-O', '-o', composer, join(HERE, 'compose.swift')], { encoding: 'utf8' });
if (built.status !== 0) throw new Error(built.stderr);
function compose(spec, name) {
  const file = join(WORK, `${name}.json`);
  writeFileSync(file, JSON.stringify(spec));
  const ran = spawnSync(composer, [file], { encoding: 'utf8', maxBuffer: 1 << 26 });
  if (ran.status !== 0) throw new Error(`compose ${name}: ${ran.stderr}`);
}

const text = (s, x, y, size, o = {}) => ({ text: s, x, y, size, color: o.color ?? INK, bold: o.bold ?? false, mono: o.mono ?? false });
const SPAN = { text: 8, rate: 10 };
function slotOf(run) {
  const width = Math.max(...run.frames.map((f) => f.slots.length));
  const full = run.frames.filter((f) => f.slots.length === width);
  const most = Array.from({ length: width }, (_, i) => Math.max(...full.map((f) => f.slots[i].t / FLICKS)));
  const at = Object.fromEntries(Object.entries(SPAN).map(([key, span]) => [key, most.reduce((best, m, i) => (Math.abs(m - span) < Math.abs(most[best] - span) ? i : best), 0)]));
  return { width, at };
}
const slots = { head: slotOf(head), planted: slotOf(planted) };
const viewT = (frame, run, key) => {
  if (frame.slots.length !== slots[run].width) return `— (${frame.slots.length} of ${slots[run].width} views drawn)`;
  return `${(frame.slots[slots[run].at[key]].t / FLICKS).toFixed(2)} s`;
};
const sinceSeek = (frame) => (frame.atMs - record.seekAtMs) / 1000;

const CW = 352;
const CH = 264;
const GAP = 12;
const CAP = 58;
const TOP = 84;
const COLS = 5;
const VW = COLS * CW + (COLS + 1) * GAP;
const VH = TOP + 2 * (CH + CAP) + 3 * GAP;
const ORDER = [
  ['map', 'head'], ['inset', 'head'], ['dirt', 'head'], ['arrange', 'head'], ['view', 'head'],
  ['frame', 'head'], ['text', 'head'], ['rate', 'head'], ['text', 'planted'], ['rate', 'planted'],
];

function stillLine(c) {
  const same = c.windowHash === c.renderBackHash;
  return { s: `${c.criterion} · at ${sinceSeek(c).toFixed(2)} s window ${same ? '=' : '≠'} render-back · ${short(c.windowHash)}`, color: same ? GOOD : BAD };
}

function videoFrame(k, out) {
  const fh = head.frames[k];
  const fp = planted.frames.reduce((best, f) => (Math.abs(f.atMs - fh.atMs) < Math.abs(best.atMs - fh.atMs) ? f : best));
  const items = [
    text("deep-app's canvas panel in its real window: eight 3D documents, one panel each (this PR's head)", GAP, 14, 19, { bold: true }),
    text(`rate 2 handed at ${record.rateAtMs / 1000} s, seek to 0 and play at ${record.seekAtMs / 1000} s · now ${sinceSeek(fh).toFixed(2)} s after the seek · the last two cells are the same window under the planted view that ignores the rate`, GAP, 46, 14, { mono: true, color: MUTED }),
  ];
  ORDER.forEach(([key, run], i) => {
    const c = byKey[key];
    const frame = run === 'head' ? fh : fp;
    const x = GAP + (i % COLS) * (CW + GAP);
    const y = TOP + Math.floor(i / COLS) * (CH + CAP + GAP);
    items.push({ img: frame.file, crop: c.cell, x, y, w: CW, h: CH });
    const title = run === 'planted' ? `Planted ignores_the_rate: ${key === 'rate' ? 'the sliding box' : 'the sliding word'}` : c.title;
    items.push(text(title, x, y + CH + 6, 13, { bold: true, color: run === 'planted' ? BAD : INK }));
    const line = c.moving
      ? { s: `${c.criterion} · view t ${viewT(frame, run, key)} at ${sinceSeek(frame).toFixed(2)} s after the seek`, color: run === 'planted' ? BAD : GOOD }
      : stillLine(c);
    items.push(text(line.s, x, y + CH + 28, 12, { mono: true, color: line.color }));
  });
  return { out, items };
}

const n = head.frames.length;
const frames = Array.from({ length: n }, (_, k) => videoFrame(k, join(OUT, 'frames', `f${String(k).padStart(4, '0')}.png`)));
compose({ width: VW, height: VH, ground: [0.97, 0.97, 0.96], frames }, 'video');
const list = frames.map((f, k) => `file '${f.out}'\nduration ${(((head.frames[k + 1]?.atMs ?? head.frames[k].atMs + 1000 / 12) - head.frames[k].atMs) / 1000).toFixed(4)}`);
writeFileSync(join(WORK, 'frames.ffconcat'), `ffconcat version 1.0\n${list.join('\n')}\nfile '${frames.at(-1).out}'\n`);
const video = spawnSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', '-safe', '0', '-f', 'concat', '-i', join(WORK, 'frames.ffconcat'),
  '-vf', 'fps=30,format=yuv420p', '-c:v', 'libx264', '-crf', '20', '-movflags', '+faststart', join(OUT, 'app-3807.mp4')], { encoding: 'utf8' });
if (video.status !== 0) throw new Error(video.stderr);

const still = frames.findIndex((_, k) => sinceSeek(head.frames[k]) >= 3);
copyFileSync(frames[still].out, join(OUT, 'app-3807-frame.png'));
copyFileSync(byKey.map.windowFile, join(OUT, 'app-3807-window.png'));
if (head.screenshot && existsSync(head.screenshot)) copyFileSync(head.screenshot, join(OUT, 'app-3807-screen.png'));

const PW = 320;
const PH = 240;
const PAIR = 2 * PW + GAP;
const STILLS = ['map', 'inset', 'dirt', 'arrange', 'view', 'frame'];
const SW = 3 * PAIR + 4 * 24;
const SH = 70 + 2 * (PH + 78) + 3 * 20;
const pairs = [
  text("Each still in the app's window (left) beside render-back's frame (right), with their pixel hashes", 24, 14, 19, { bold: true }),
  text(`the window captured ${((byKey.map.atMs - record.seekAtMs) / 1000).toFixed(2)} s after the seek; render-back drawn by deep show --snap at the slot's ${record.size.join('×')} px`, 24, 42, 13, { mono: true, color: MUTED }),
];
STILLS.forEach((key, i) => {
  const c = byKey[key];
  const x = 24 + (i % 3) * (PAIR + 24);
  const y = 70 + Math.floor(i / 3) * (PH + 78 + 20);
  pairs.push({ img: c.windowFile, crop: c.cell, x, y, w: PW, h: PH });
  pairs.push({ img: c.renderBack, x: x + PW + GAP, y, w: PW, h: PH });
  pairs.push(text(`${c.criterion} · ${c.title}`, x, y + PH + 6, 13, { bold: true }));
  pairs.push(text(`app window  ${short(c.windowHash)}`, x, y + PH + 28, 12, { mono: true, color: MUTED }));
  const same = c.windowHash === c.renderBackHash;
  pairs.push(text(`render-back ${short(c.renderBackHash)} · ${same ? 'equal' : 'DIFFERENT'}`, x, y + PH + 48, 12, { mono: true, color: same ? GOOD : BAD }));
});
compose({ width: SW, height: SH, ground: [0.97, 0.97, 0.96], frames: [{ out: join(OUT, 'app-3807-vs-render-back.png'), items: pairs }] }, 'pairs');
console.log(OUT);
