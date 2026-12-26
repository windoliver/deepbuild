import { spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = fileURLToPath(new URL('.', import.meta.url));
const WORK = join(tmpdir(), 'deep-1616-evidence');
const OUT = join(WORK, 'out');
const read = (name) => JSON.parse(readFileSync(join(WORK, name), 'utf8'));
const [films, rolls, recipe, hulls, fleet] = ['films.json', 'wheel-roll.json', 'recipe.json', 'hulls.json', 'fleet.json'].map(read);
const [INK, MUTED, GOOD, BAD] = [[0.12, 0.12, 0.13], [0.4, 0.41, 0.44], [0.05, 0.45, 0.2], [0.7, 0.15, 0.12]];
const [W, GAP, STRIP] = [1600, 16, 96];
const FPS = 30;

rmSync(OUT, { recursive: true, force: true });
mkdirSync(join(OUT, 'frames'), { recursive: true });
const run = (command, args) => { const r = spawnSync(command, args, { encoding: 'utf8', maxBuffer: 1 << 26 }); if (r.status !== 0) throw Error(`${command}: ${r.stderr}`); };
const composer = join(WORK, 'compose');
run('swiftc', ['-O', '-o', composer, join(HERE, '../3807/compose.swift')]);
function compose(name, height, frames) {
  const file = join(WORK, `compose-${name}.json`);
  writeFileSync(file, JSON.stringify({ width: W, height, ground: [0.97, 0.97, 0.96], frames }));
  run(composer, [file]);
}
const text = (s, x, y, size, color = INK, bold = false) => ({ text: s, x, y, size, color, bold, mono: false });
const wide = W - 2 * GAP;
const half = (W - 3 * GAP) / 2;
const tall = (w) => Math.round((w * 9) / 16);
const HEIGHT = STRIP + tall(half) + 2 * GAP + 44;

const finding = (reason, code) => reason.slice(reason.indexOf(`${code}: `)).split(/; (?=[a-z.]+: )|\); nothing was kept/)[0];
const [merged, typed] = [finding(recipe.merged.reason, 'vehicle.parts'), finding(recipe.radius.reason, 'wheel.physics')];
const [sunk, drawn] = typed.match(/physics radius ([\d.]+) m and the drawn radius ([\d.]+) m/).slice(1);
const slips = rolls.half.issues.filter((i) => i.code === 'wheel.roll');
const flicks = 705_600_000;
const roll = (i) => `${i.actual.wheel} at ${(i.actual.t / flicks).toFixed(2)} s`;
const pairs = [
  { from: 'drive', to: 'drive', frames: films.drive.length, title: 'The buggy asset.game made, driven on the vehicle body the set carries: each wheel is drawn by its node, where that body puts it',
    left: ['Sag, spin and steer from the physics', INK], single: true },
  { from: 'beside', to: 'typed', frames: 3.5 * FPS, start: FPS / 2, title: `Left: the wheel radius measured from the drawn mesh. Right: the same set with ${sunk} m typed for the front left wheel`,
    left: [`${drawn} m, as drawn: the tyre meets the road`, GOOD], right: [`Refused by wheel.physics: ${sunk} m in the physics, ${drawn} m as drawn`, BAD] },
  { from: 'right', to: 'half', frames: films.right.length, title: 'A keyed shot with no physics, judged by wheel.roll: a white stripe on the road every wheel turn',
    left: [`wheel.roll ${rolls.right.result}: the tyre's white mark meets each stripe`, GOOD], right: [`wheel.roll ${rolls.half.result}: half the rate, ${slips.map(roll).slice(0, 2).join(', ')}…`, BAD] },
];
let n = 0;
const shown = [];
for (const p of pairs) {
  for (let k = p.start ?? 0; k < (p.start ?? 0) + p.frames; k += 1) {
    const out = join(OUT, 'frames', `${String(n++).padStart(4, '0')}.png`);
    const w = p.single ? Math.round(((HEIGHT - STRIP - 2 * GAP) * 16) / 9) : half;
    const x = p.single ? (W - w) / 2 : GAP;
    shown.push({ out, items: [
      text(p.title, GAP, 14, 19, INK, true), text(...[p.left[0], p.single ? x : GAP], 52, 17, p.left[1]), ...(p.right ? [text(p.right[0], 2 * GAP + half, 52, 17, p.right[1])] : []),
      { img: films[p.from][k], x, y: STRIP, w, h: tall(w) }, ...(p.single ? [] : [{ img: films[p.to][k], x: 2 * GAP + half, y: STRIP, w: half, h: tall(half) }]),
      ...(p.single ? [] : [text(`${(k / FPS).toFixed(2)} s`, GAP, STRIP + tall(half) + 14, 16, MUTED)]),
    ] });
  }
  p.last = n - 1;
}
compose('film', HEIGHT, shown);
function film(name, frames, rate) {
  const from = ['-y', '-loglevel', 'error', '-framerate', String(rate), '-i', join(OUT, 'frames', frames)];
  run('ffmpeg', [...from, '-c:v', 'libx264', '-crf', '20', '-pix_fmt', 'yuv420p', '-vf', 'scale=trunc(iw/2)*2:trunc(ih/2)*2', join(OUT, `${name}.mp4`)]);
  run('ffmpeg', [...from, '-vf', `fps=${Math.min(rate, 15)},scale=1000:-2:flags=lanczos,split[a][b];[a]palettegen[p];[b][p]paletteuse=dither=bayer:bayer_scale=4:diff_mode=rectangle`, join(OUT, `${name}.gif`)]);
}
film('vehicle-1616', '%04d.png', FPS);
for (const [name, at] of [['driving-1616', Math.round(4.2 * FPS)], ['typed-radius-1616', pairs[0].last + 1 + Math.round(0.8 * FPS)], ['keyed-1616', pairs[1].last + 1 + Math.round(2.2 * FPS)]]) copyFileSync(shown[at].out, join(OUT, `${name}.png`));

const readings = recipe.good.receipt;
const BAND = { crop: [0, 120, 1280, 480], x: GAP, y: 94, w: wide, h: Math.round((wide * 480) / 1280) };
compose('levels', 110 + BAND.h, [{ out: join(OUT, 'levels-1616.png'), items: [
  text('LOD 0, 1, 2 and 3 of the same buggy: the seats go at LOD 2; the glass and lights at LOD 3, whose wheels are discs', GAP, 14, 21, INK, true),
  ...[0, 1, 2, 3].map((l) => text(`LOD ${l}: ${readings[`lod${l}_triangles`].toLocaleString('en')} triangles`, GAP + 70 + l * (wide / 4), 56, 19, MUTED)),
  { img: films.levels[0], ...BAND },
] }]);
const strip = Math.round((half * 400) / 1280);
compose('fleet-levels', 60 + 3 * (strip + 44), [{ out: join(OUT, 'fleet-levels-1616.png'), items: [
  text('The four levels of six vehicles no test had seen, made by the same job with nothing set by hand', GAP, 14, 21, INK, true),
  ...Object.entries(fleet).flatMap(([name, { triangles }], i) => {
    const [x, y] = [GAP + (i % 2) * (half + GAP), 56 + Math.floor(i / 2) * (strip + 44)];
    return [text(`${name}: ${triangles.map((t) => t.toLocaleString('en')).join(', ')} triangles`, x, y, 18, MUTED), { img: films[`levels-${name}`][0], crop: [0, 170, 1280, 400], x, y: y + 28, w: half, h: strip }];
  }),
] }]);
compose('convoy', 60 + tall(wide), films.convoy.map((img, k) => ({ out: join(OUT, 'frames', `c-${String(k).padStart(4, '0')}.png`), items: [
  text(`Six vehicles no test had seen, each driven on the body asset.game made for it: ${(k / FPS).toFixed(2)} s`, GAP, 16, 21, INK, true), { img, x: GAP, y: 52, w: wide, h: tall(wide) },
] })));
film('fleet-1616', 'c-%04d.png', FPS);
const followed = ({ points, verdict, result }) => `${points.length} hulls, physics.agree ${verdict}: ${result.failing.toLocaleString('en')} of ${result.rays.toLocaleString('en')} rays off by over 1 mm`;
const beside = [
  ['hulls', 'buggy', 'What the buggy collides with: its body as decompose {max_hulls: 8}, each hull in its own color'],
  ['crowned', 'crowned', 'A cabin on a hull, every panel with 3 cm of crown, as decompose {max_hulls: 8}, each hull in its own color'],
];
for (const [film, body, title] of beside) compose(film, 110 + BAND.h, [{ out: join(OUT, `${film}-1616.png`), items: [
  text(title, GAP, 14, 21, INK, true),
  text('As drawn', GAP + 60, 56, 19, MUTED), text(`Main: ${followed(hulls[body].main)}`, GAP + 330, 56, 19, BAD), text(`Now: ${followed(hulls[body].now)}`, GAP + 960, 56, 19, GOOD),
  { img: films[film][0], ...BAND },
] }]);
if (existsSync(join(WORK, 'first-before.png'))) compose('first', 110 + tall(half), [{ out: join(OUT, 'first-frame-1616.png'), items: [
  text('The first frame of the drive, before any physics step', GAP, 14, 21, INK, true),
  text('Before: the wheels stand 6 cm low, in the road', GAP, 56, 19, BAD), text('Now: the wheels stand where the springs hold them', 2 * GAP + half, 56, 19, GOOD),
  { img: join(WORK, 'first-before.png'), x: GAP, y: 94, w: half, h: tall(half) }, { img: films.beside[0], x: 2 * GAP + half, y: 94, w: half, h: tall(half) },
] }]);
const page = Math.round((half * 753) / 1280);
if (existsSync(join(WORK, 'web-before.png'))) {
  compose('web', 146 + page, read('web.json').map((img, k) => ({ out: join(OUT, 'frames', `p-${String(k).padStart(4, '0')}.png`), items: [
    text(`The drive exported to a web page and opened in Chrome: ${(k / 15).toFixed(2)} s`, GAP, 14, 21, INK, true),
    text("Before: main's web player refuses it, on a black page", GAP, 56, 19, BAD), text('Now: the page plays the drive', 2 * GAP + half, 56, 19, GOOD),
    { img: join(WORK, 'web-before.png'), x: GAP, y: 94, w: half, h: page }, { img, x: 2 * GAP + half, y: 94, w: half, h: page },
    text("Its notice: the world road is refused: shape body's asset … isn't held by the asset store this world is read with", GAP, 106 + page, 14, MUTED),
  ] })));
  film('web-1616', 'p-%04d.png', 15);
}
const third = (W - 4 * GAP) / 3;
compose('hub', 110 + tall(third), [{ out: join(OUT, 'hub-1616.png'), items: [
  text('The same document shown by a real hub, where the scene\'s own logic item presses the pedals and turns the wheel', GAP, 14, 21, INK, true),
  ...read('hub.json').flatMap(({ t, file }, i) => [text(`${t.toFixed(1)} s`, GAP + i * (third + GAP), 56, 19, MUTED), { img: file, x: GAP + i * (third + GAP), y: 94, w: third, h: tall(third) }]),
] }]);
if (existsSync(join(WORK, 'window.json'))) {
  const frames = read('window.json').frames.filter((f) => f.t !== null);
  compose('window', 60 + tall(wide), frames.map((f, k) => ({ out: join(OUT, 'frames', `w-${String(k).padStart(4, '0')}.png`), items: [
    text(`deep-app's canvas in its own window, playing the same drive with its poses as keys: ${(f.t / flicks).toFixed(2)} s`, GAP, 16, 20, INK, true), { img: f.file, x: GAP, y: 52, w: wide, h: tall(wide) },
  ] })));
  film('window-1616', 'w-%04d.png', 12);
}
console.log(JSON.stringify({ out: OUT, frames: n, merged, typed, hulls: Object.fromEntries(beside.map(([film, body]) => [film, [hulls[body].main, hulls[body].now].map(followed)])), fleet: Object.fromEntries(Object.entries(fleet).map(([name, { main, now }]) => [name, [main, now].map((h) => (typeof h === 'string' ? h : followed(h)))])), rolls: Object.fromEntries(Object.entries(rolls).map(([k, r]) => [k, r.result])) }, null, 1));
