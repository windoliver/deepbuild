import { spawnSync } from 'node:child_process';
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = fileURLToPath(new URL('.', import.meta.url));
const WORK = join(tmpdir(), 'deep-1369-evidence');
const OUT = join(WORK, 'out');
const record = JSON.parse(readFileSync(join(WORK, 'record.json'), 'utf8'));
const INK = [0.12, 0.12, 0.13];
const MUTED = [0.4, 0.41, 0.44];
const GOOD = [0.05, 0.45, 0.2];
const BAD = [0.7, 0.15, 0.12];
const short = (h) => (h ? h.slice(0, 12) : 'none');

rmSync(OUT, { recursive: true, force: true });
mkdirSync(join(OUT, 'frames'), { recursive: true });

const composer = join(WORK, 'compose');
const built = spawnSync('swiftc', ['-O', '-o', composer, join(HERE, '..', '3807', 'compose.swift')], { encoding: 'utf8' });
if (built.status !== 0) throw new Error(built.stderr);
function compose(spec, name) {
  const file = join(WORK, `${name}.json`);
  writeFileSync(file, JSON.stringify(spec));
  const ran = spawnSync(composer, [file], { encoding: 'utf8', maxBuffer: 1 << 26 });
  if (ran.status !== 0) throw new Error(`compose ${name}: ${ran.stderr}`);
}
const text = (s, x, y, size, o = {}) => ({ text: s, x, y, size, color: o.color ?? INK, bold: o.bold ?? false, mono: o.mono ?? false });

const CW = 640;
const CH = 360;
const GAP = 12;
const CAP = 30;
const TOP = 64;
const VW = 2 * CW + 3 * GAP;
const VH = TOP + 2 * (CH + CAP) + 3 * GAP;
const sinceSeek = (atMs) => ((atMs - record.seekAtMs) / 1000).toFixed(2);

function videoFrame(frame, out) {
  const items = [
    text("deep-app's canvas panel in its real window: #1369's map furniture in four documents (this PR's head)", GAP, 12, 18, { bold: true }),
    text(`the orbit seeks to 0 and plays at ${record.seekAtMs / 1000} s · now ${sinceSeek(frame.atMs)} s after the seek`, GAP, 40, 13, { mono: true, color: MUTED }),
  ];
  record.cells.forEach((c, i) => {
    const x = GAP + (i % 2) * (CW + GAP);
    const y = TOP + Math.floor(i / 2) * (CH + CAP + GAP);
    items.push({ img: frame.file, crop: c.cell, x, y, w: CW, h: CH });
    items.push(text(c.title, x, y + CH + 6, 13, { bold: true }));
  });
  return { out, items };
}

const frames = record.frames.map((f, k) => videoFrame(f, join(OUT, 'frames', `f${String(k).padStart(4, '0')}.png`)));
compose({ width: VW, height: VH, ground: [0.97, 0.97, 0.96], frames }, 'video');
const list = frames.map((f, k) => `file '${f.out}'\nduration ${(((record.frames[k + 1]?.atMs ?? record.frames[k].atMs + 100) - record.frames[k].atMs) / 1000).toFixed(4)}`);
writeFileSync(join(WORK, 'frames.ffconcat'), `ffconcat version 1.0\n${list.join('\n')}\nfile '${frames.at(-1).out}'\n`);
const video = spawnSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', '-safe', '0', '-f', 'concat', '-i', join(WORK, 'frames.ffconcat'),
  '-vf', 'fps=30,format=yuv420p', '-c:v', 'libx264', '-crf', '20', '-movflags', '+faststart', join(OUT, 'app-1369.mp4')], { encoding: 'utf8' });
if (video.status !== 0) throw new Error(video.stderr);
const still = record.frames.findIndex((f) => f.file === record.still);
compose({ width: VW, height: VH, ground: [0.97, 0.97, 0.96], frames: [{ ...frames[still], out: join(OUT, 'app-1369-frame.png') }] }, 'still');

const stills = record.cells.filter((c) => c.renderBack);
const PW = 480;
const PH = 270;
const PAIR = 2 * PW + GAP;
const SW = PAIR + 48;
const SH = 70 + stills.length * (PH + 78);
const pairs = [
  text("Each still panel in the app's window (left) beside render-back's frame (right)", 24, 14, 18, { bold: true }),
  text(`the window ${sinceSeek(record.stillAtMs)} s after the seek; render-back drawn by deep show --snap at the slot's size`, 24, 42, 13, { mono: true, color: MUTED }),
];
stills.forEach((c, i) => {
  const y = 70 + i * (PH + 78);
  const [bw, bh] = c.renderBackSize;
  const fit = Math.min(PW / bw, PH / bh);
  pairs.push({ img: record.still, crop: c.cell, x: 24, y, w: PW, h: PH });
  pairs.push({ img: c.renderBack, x: 24 + PW + GAP + (PW - bw * fit) / 2, y: y + (PH - bh * fit) / 2, w: bw * fit, h: bh * fit });
  pairs.push(text(c.title, 24, y + PH + 6, 13, { bold: true }));
  const same = c.windowHash === c.renderBackHash;
  pairs.push(text(`app window ${short(c.windowHash)} · render-back ${short(c.renderBackHash)} · ${same ? 'equal' : 'different'}`, 24, y + PH + 28, 12, { mono: true, color: same ? GOOD : BAD }));
});
compose({ width: SW, height: SH, ground: [0.97, 0.97, 0.96], frames: [{ out: join(OUT, 'app-1369-vs-render-back.png'), items: pairs }] }, 'pairs');
console.log(OUT);
