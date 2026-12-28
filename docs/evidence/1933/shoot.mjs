import { spawnSync } from 'node:child_process';
import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const WORK = join(tmpdir(), 'deep-1933-evidence');
const OUT = join(WORK, 'out');
mkdirSync(join(OUT, 'frames'), { recursive: true });
const record = JSON.parse(readFileSync(join(WORK, 'record.json'), 'utf8'));
const before = process.argv[2] ?? 'passed';
const measured = (name) => JSON.parse(readFileSync(join(WORK, 'player', name, 'measured.json'), 'utf8'));
const after = measured('baked');
const was = measured(before);

const composer = join(WORK, 'compose');
const built = spawnSync('swiftc', ['-O', '-o', composer, join(HERE, '../3807/compose.swift')], { encoding: 'utf8' });
if (built.status !== 0) throw new Error(`compose.swift didn't build: ${built.stderr}`);
function compose(spec, name) {
  const file = join(WORK, `compose-${name}.json`);
  writeFileSync(file, JSON.stringify(spec));
  const ran = spawnSync(composer, [file], { encoding: 'utf8', maxBuffer: 1 << 26 });
  if (ran.status !== 0) throw new Error(`compose ${name}: ${ran.stderr}`);
}

const INK = [0.12, 0.12, 0.13];
const MUTED = [0.4, 0.4, 0.42];
const GOOD = [0.1, 0.5, 0.2];
const BAD = [0.75, 0.15, 0.1];
const GAP = 16;
const text = (words, x, y, size, o = {}) => ({ text: words, x, y, size, color: o.color ?? INK, bold: o.bold ?? false, mono: o.mono ?? false });
const fmt = (v, n = 1) => v.toFixed(n);
const ours = (k) => join(WORK, 'ours', record.drawn[k]);
const played = (name, k) => join(WORK, 'player', name, `p-${String(k).padStart(4, '0')}.png`);
const reading = (m, k) => m.rows[4 * k];
const held = (r) => r.off_mm <= 0.1 && Math.abs(r.bend - r.bend_closed) <= 0.01 && Math.abs(r.yaw - r.yaw_closed) <= 0.1;
const HEADS = [
  ['deep-show', 'the document, constraints solved live'],
  ['After: the exported .glb', 'a stock glTF player, no constraints'],
  before === 'base' ? ["Before: main's export", 'the same request, same player'] : ["Before: the asset's own clip", 'the file without the bake, same player'],
];
const readout = (r, x, y, size) => {
  const color = held(r) ? GOOD : BAD;
  return [
    text(`wrist to cup ${fmt(r.off_mm, 3)} mm`, x, y, size, { mono: true, color }),
    text(`elbow ${fmt(r.bend, 3)}° (form ${fmt(r.bend_closed, 3)}°)`, x, y + size + 5, size, { mono: true, color }),
    text(`head  ${fmt(r.yaw, 2)}° (limit ${fmt(r.yaw_closed, 2)}°)`, x, y + 2 * (size + 5), size, { mono: true, color }),
  ];
};
const solved = (r, x, y, size) => [
  text('drawn with the constraints;', x, y, size, { mono: true, color: MUTED }),
  text(`the forms: elbow ${fmt(r.bend_closed, 3)}°,`, x, y + size + 5, size, { mono: true, color: MUTED }),
  text(`head ${fmt(r.yaw_closed, 2)}°`, x, y + 2 * (size + 5), size, { mono: true, color: MUTED }),
];

const VW = 360;
const VH = 480;
const TOP = 112;
const frames = record.drawn.map((_, k) => k);
compose({
  width: 3 * VW + 4 * GAP, height: TOP + VH + 92, ground: [0.97, 0.97, 0.96],
  frames: frames.map((k) => ({
    out: join(OUT, 'frames', `f-${String(k).padStart(4, '0')}.png`),
    items: [
      text('#1933: the reach and the limited look, baked into joint keys', GAP, 12, 18, { bold: true }),
      text('red: the cup the hand reaches · the subject the head follows, held within ±30° of yaw, passes in front of the camera, out of frame', GAP, 38, 13, { color: MUTED }),
      ...HEADS.flatMap(([head, sub], i) => [text(head, GAP + i * (VW + GAP), 66, 14, { bold: true }), text(sub, GAP + i * (VW + GAP), 86, 13, { color: MUTED })]),
      { img: ours(k), x: GAP, y: TOP, w: VW, h: VH },
      { img: played('baked', k), x: 2 * GAP + VW, y: TOP, w: VW, h: VH },
      { img: played(before, k), x: 3 * GAP + 2 * VW, y: TOP, w: VW, h: VH },
      ...solved(reading(after, k), GAP, TOP + VH + 8, 12),
      ...readout(reading(after, k), 2 * GAP + VW, TOP + VH + 8, 12),
      ...readout(reading(was, k), 3 * GAP + 2 * VW, TOP + VH + 8, 12),
      text(`document time ${fmt(k / 30, 3)} s · key ${4 * k} of 240 · half speed`, GAP, TOP + VH + 66, 14, { mono: true }),
    ],
  })),
}, 'video');
const list = join(WORK, 'loops.txt');
writeFileSync(list, Array.from({ length: 3 }, () => frames.map((k) => `file '${join(OUT, 'frames', `f-${String(k).padStart(4, '0')}.png`)}'\nduration ${1 / 15}`).join('\n')).join('\n') + '\n');
const ff = spawnSync('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'concat', '-safe', '0', '-i', list, '-r', '15', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-vf', 'scale=trunc(iw/2)*2:trunc(ih/2)*2', join(OUT, 'bake-1933.mp4')], { encoding: 'utf8' });
if (ff.status !== 0) throw new Error(`ffmpeg: ${ff.stderr}`);
copyFileSync(join(OUT, 'frames', 'f-0030.png'), join(OUT, 'bake-1933-frame.png'));

const SW = 300;
const SH = 400;
const LEFT = 76;
const STILLS = [0, 30, frames.length - 1];
const ROW = SH + 64;
const s = after.summary;
compose({
  width: LEFT + 3 * SW + 4 * GAP, height: 96 + STILLS.length * ROW + 118, ground: [0.97, 0.97, 0.96],
  frames: [{
    out: join(OUT, 'bake-1933-stills.png'),
    items: [
      text(`#1933: keys ${STILLS.map((k) => 4 * k).join(', ')} of 240, three ways`, GAP, 12, 18, { bold: true }),
      ...HEADS.flatMap(([head, sub], i) => [text(head, LEFT + GAP + i * (SW + GAP), 46, 14, { bold: true }), text(sub, LEFT + GAP + i * (SW + GAP), 66, 12, { color: MUTED })]),
      ...STILLS.flatMap((k, row) => {
        const y = 96 + row * ROW;
        return [
          text(`${fmt(k / 30, 2)} s`, GAP, y + SH / 2 - 10, 16, { bold: true, mono: true }),
          { img: ours(k), x: LEFT + GAP, y, w: SW, h: SH },
          { img: played('baked', k), x: LEFT + 2 * GAP + SW, y, w: SW, h: SH },
          { img: played(before, k), x: LEFT + 3 * GAP + 2 * SW, y, w: SW, h: SH },
          ...solved(reading(after, k), LEFT + GAP, y + SH + 6, 11),
          ...readout(reading(after, k), LEFT + 2 * GAP + SW, y + SH + 6, 11),
          ...readout(reading(was, k), LEFT + 3 * GAP + 2 * SW, y + SH + 6, 11),
        ];
      }),
      text('Measured in the player over all 241 keys:', GAP, 96 + STILLS.length * ROW + 4, 14, { bold: true }),
      text(`after: wrist within ${fmt(s.max_off_mm, 4)} mm of the cup, elbow within ${fmt(s.max_bend_err, 4)}° of its form,`, GAP, 96 + STILLS.length * ROW + 26, 13, { mono: true, color: GOOD }),
      text(`       head within ${fmt(s.max_yaw_err, 3)}° of the limited look, never past ${fmt(s.max_abs_yaw, 2)}°`, GAP, 96 + STILLS.length * ROW + 46, 13, { mono: true, color: GOOD }),
      text(`before: wrist up to ${fmt(was.summary.max_off_mm, 1)} mm from the cup, head turns at most ${fmt(was.summary.max_abs_yaw, 2)}°`, GAP, 96 + STILLS.length * ROW + 70, 13, { mono: true, color: BAD }),
    ],
  }],
}, 'stills');
console.log(JSON.stringify({ out: OUT, after: after.summary, before: was.summary }, null, 1));
