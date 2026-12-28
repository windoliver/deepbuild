import { spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = fileURLToPath(new URL('.', import.meta.url));
const WORK = join(tmpdir(), 'deep-936-evidence');
const OUT = join(WORK, 'out');
const record = JSON.parse(readFileSync(join(WORK, 'record.json'), 'utf8'));
const INK = [0.12, 0.12, 0.13];
const MUTED = [0.4, 0.41, 0.44];
const GOOD = [0.05, 0.45, 0.2];
const BAD = [0.7, 0.15, 0.12];
const GROUND = [0.97, 0.97, 0.96];

rmSync(OUT, { recursive: true, force: true });
mkdirSync(OUT, { recursive: true });
const composer = join(WORK, 'compose');
const built = spawnSync('swiftc', ['-O', '-o', composer, join(HERE, '../3807/compose.swift')], { encoding: 'utf8' });
if (built.status !== 0) throw new Error(built.stderr);
function compose(spec, name) {
  const file = join(WORK, `${name}.json`);
  writeFileSync(file, JSON.stringify(spec));
  const ran = spawnSync(composer, [file], { encoding: 'utf8', maxBuffer: 1 << 26 });
  if (ran.status !== 0) throw new Error(`compose ${name}: ${ran.stderr}`);
}
const text = (s, x, y, size, o = {}) => ({ text: s, x, y, size, color: o.color ?? INK, bold: o.bold ?? false, mono: o.mono ?? false });
const n = (v) => Math.round(v).toLocaleString('en-US');
const r = (name) => record.sets[name].receipt;
const tris = (name) => [0, 1, 2, 3].map((i) => r(name)[`lod${i}_triangles`]).filter((t) => t !== undefined).map(n).join(' / ');
const errors = (name) => [1, 2, 3].map((i) => r(name)[`lod${i}_error`]).filter((e) => e !== undefined).map((e) => e.toExponential(1)).join(' < ');

const CAPTIONS = {
  crate: ['AC1 · 48,000-triangle crate as given, then LOD 0, 1 and 2', `triangles ${tris('crate')} in a budget of 2,000 / 800 / 200`, `errors ${errors('crate')} · ${n(r('crate').agree_rays)} rays agree · uv1 fill ${r('crate').uv1_fill.toFixed(2)}`],
  painted: ['The same crate with a texture: every LOD keeps it', `triangles ${tris('painted')} · texture ${r('painted').texture_px} px`, 'before the fix, no LOD held its image'],
  baked: ['AC4 · a crate of three materials as given, then baked into one atlas', `triangles ${tris('baked')} · materials 3 → ${r('baked').materials}`, `texture ${r('baked').texture_px} px · uv1 fill ${r('baked').uv1_fill.toFixed(2)}`],
  courier: ['AC2, AC3 · a courier made facing −X (left), then the set turned to +Z', `triangles ${tris('courier')}`, `height ${r('courier').height_m.toFixed(2)} m · lowest vertex ${Math.abs(r('courier').ground_m).toFixed(3)} m`],
  capsule: ['AC2 · the capsule\'s footprint fits the torso and legs, not the arms', `inner disc: the set's capsule, ${r('courier').capsule_radius_m.toFixed(3)} m`, 'outer disc: the one the T-pose\'s full bounds would give'],
  door: ['AC6 · both doors on the same hinge: origin on the hinge, then at the centre', `left: origin ${r('hinged').pivot_offset_m.toFixed(3)} m from the hinge, swings clear`, 'right: origin at its centre, swings through its jamb'],
};
const COLUMNS = 3;
const CW = 576;
const CH = 324;
const GAP = 16;
const CAP = 72;
const TOP = 62;
const W = COLUMNS * CW + (COLUMNS + 1) * GAP;
const H = TOP + Math.ceil(record.cells.length / COLUMNS) * (CH + CAP) + GAP;
const sheet = (title, line, panel) => [
  text(title, GAP, 12, 18, { bold: true }),
  text(line, GAP, 37, 13, { mono: true, color: MUTED }),
  ...record.cells.flatMap((c, i) => {
    const x = GAP + (i % COLUMNS) * (CW + GAP);
    const y = TOP + Math.floor(i / COLUMNS) * (CH + CAP);
    return [{ ...panel(c), x, y, w: CW, h: CH }, text(CAPTIONS[c.key][0], x, y + CH + 5, 13, { bold: true }), ...CAPTIONS[c.key].slice(1).map((line, k) => text(line, x, y + CH + 25 + 17 * k, 12, { mono: true, color: MUTED }))];
  }),
];
function film(name, sheets, middle) {
  mkdirSync(join(OUT, name), { recursive: true });
  const frames = sheets.map(({ items }, k) => ({ out: join(OUT, name, `f${String(k).padStart(4, '0')}.png`), items }));
  compose({ width: W, height: H, ground: GROUND, frames }, name);
  writeFileSync(join(WORK, `${name}.ffconcat`), `ffconcat version 1.0\n${frames.map((f, k) => `file '${f.out}'\nduration ${sheets[k].lasts.toFixed(4)}`).join('\n')}\nfile '${frames.at(-1).out}'\n`);
  const video = spawnSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', '-safe', '0', '-f', 'concat', '-i', join(WORK, `${name}.ffconcat`),
    '-vf', 'pad=ceil(iw/2)*2:ceil(ih/2)*2,fps=30,format=yuv420p', '-c:v', 'libx264', '-crf', '20', '-movflags', '+faststart', join(OUT, `${name}.mp4`)], { encoding: 'utf8' });
  if (video.status !== 0) throw new Error(video.stderr);
  copyFileSync(frames[middle].out, join(OUT, `${name}.png`));
}

const half = record.swings.length - 1;
const there = record.swings.map((_, k) => k);
film('render-936', [...there, ...there.slice(0, -1).reverse()].map((k) => ({
  lasts: 1 / record.fps,
  items: sheet("The hub's renderer drawing sets that asset.game made on a real hub", `the doors at ${(-90 + (180 * k) / half).toFixed(0)}°`, (c) => ({ img: c.moving ? record.swings[k] : c.renderBack })),
})), Math.round(half * 0.82));

const windowFile = join(WORK, 'window.json');
if (existsSync(windowFile)) {
  const shown = JSON.parse(readFileSync(windowFile, 'utf8'));
  const cellOf = Object.fromEntries(shown.panels.map((p) => [p.key, p]));
  film('app-936', shown.frames.map((f, k) => ({
    lasts: ((shown.frames[k + 1]?.atMs ?? f.atMs + 1000 / record.fps) - f.atMs) / 1000,
    items: sheet("deep-app's canvas panel in its real window, drawing sets that asset.game made on a real hub", `${((f.atMs - shown.seekAtMs) / 1000).toFixed(2)} s after the doors' playhead was set to 0`, (c) => ({ img: f.file, crop: cellOf[c.key].cell })),
  })), shown.frames.findIndex((f) => f.atMs - shown.seekAtMs >= record.swingS * 410));
  const stills = record.cells.filter((c) => !c.moving);
  const PW = 560;
  const PH = 315;
  const pairs = [text("Each still panel in the app's window (left) beside the hub's renderer (right), with their pixel hashes", GAP, 12, 18, { bold: true })];
  stills.forEach((c, i) => {
    const y = 46 + i * (PH + 44);
    const { cell, windowHash } = cellOf[c.key];
    const same = windowHash === c.renderBackHash;
    pairs.push({ img: shown.frames.at(-1).file, crop: cell, x: GAP, y, w: PW, h: PH }, { img: c.renderBack, x: 2 * GAP + PW, y, w: PW, h: PH });
    pairs.push(text(`${windowHash.slice(0, 12)} in the window · ${c.renderBackHash.slice(0, 12)} from the hub's renderer · ${same ? 'equal' : 'DIFFERENT'}`, GAP, y + PH + 8, 13, { mono: true, color: same ? GOOD : BAD }));
  });
  compose({ width: 2 * PW + 3 * GAP, height: 46 + stills.length * (PH + 44), ground: GROUND, frames: [{ out: join(OUT, 'app-936-vs-render-back.png'), items: pairs }] }, 'pairs');
}
console.log(OUT);
