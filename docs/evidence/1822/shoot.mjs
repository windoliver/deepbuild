import { spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = fileURLToPath(new URL('.', import.meta.url));
const WORK = join(tmpdir(), 'deep-1822-evidence');
const OUT = join(WORK, 'out');
const record = JSON.parse(readFileSync(join(WORK, 'record.json'), 'utf8'));
const FLICKS = 705_600_000;
const INK = [0.12, 0.12, 0.13];
const MUTED = [0.4, 0.41, 0.44];
const GOOD = [0.05, 0.45, 0.2];
const BAD = [0.7, 0.15, 0.12];
const ELBOW_MAX = 150;
const GAP = 16;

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
const fmt = (n, d = 1) => Number(n).toFixed(d);

function said(row, item) {
  if (!row) return { s: `${item}: not judged`, bad: true };
  const hit = (row.raised ?? [])[0];
  if (hit) return { s: `${item} ${row.result}: ${hit.bone} ${hit.part} ${fmt(hit.deg)}° past [${hit.range.join(', ')}] at ${fmt(hit.t, 2)} s`, bad: row.result !== 'PASS' };
  const blocked = (row.blocked ?? [])[0];
  if (blocked) return { s: `${item} ${row.result}: ${blocked.code}${blocked.path ? ` at ${blocked.path}` : ''}`, bad: true };
  if (row.result === 'no row') return { s: `${item}: ${String(row.said).slice(0, 110)}`, bad: true };
  return { s: `${item} ${row.result}`, bad: row.result !== 'PASS' };
}
const missing = (v) => {
  const b = Object.values(v.rows ?? {}).flatMap((r) => r.blocked ?? []).find((x) => x.module);
  return b ? `no ${b.kind} in module ${b.module}` : '';
};
function verdictLines() {
  const { head, planted, main } = record.verdicts;
  const of = (label, v) => ({ label, walk: said(v.rows?.walker, 'walk'), bent: said(v.rows?.bent, 'bent walk') });
  return [
    of(`This PR's deep-show`, head),
    of(`Planted limits_keys_only (reads the clip's keys only)`, planted),
    of(`main at ${String(record.mainCommit ?? '').slice(0, 10)}${missing(main) ? `: ${missing(main)}` : ''}`, main),
  ];
}
function strip(y) {
  const items = [];
  for (const [k, v] of verdictLines().entries()) {
    const row = y + k * 26;
    items.push(text(v.label, GAP, row, 15, { bold: true }));
    items.push(text(v.walk.s, 500, row, 15, { mono: true, color: v.walk.bad ? BAD : GOOD }));
    items.push(text(v.bent.s, 790, row, 15, { mono: true, color: v.bent.bad ? BAD : GOOD }));
  }
  return items;
}

const W = 1600;
const stillW = (W - 4 * GAP) / 3;
const stillH = Math.round((stillW * 9) / 16);
const keys = record.keys.map((k) => fmt(k, 1));
const sheet = {
  width: W, height: 70 + 2 * stillH + GAP + 64 + 3 * 26 + GAP, ground: [0.97, 0.97, 0.96],
  frames: [{
    out: join(OUT, 'walks-1822-stills.png'),
    items: [
      text('animation.limits on a mapped humanoid: the walk (left) and the same walk with lower_arm_l bent past the elbow (right)', GAP, 12, 19, { bold: true }),
      text(`render-back at 1280×720: above, the two walks from their left; below, the bent walk's left arm from its side · elbow range [0, ${ELBOW_MAX}] from the humanoid profile · the bent clip's keys at ${keys.join(', ')} s`, GAP, 40, 14, { mono: true, color: MUTED }),
      ...record.stills.flatMap((s, i) => {
        const x = GAP + i * (stillW + GAP);
        const key = record.keys.some((k) => Math.abs(k - s.t) < 1e-6);
        const past = s.deg > ELBOW_MAX + 1e-6;
        return [
          { img: s.file, x, y: 70, w: stillW, h: stillH },
          { img: s.close, x, y: 70 + stillH + GAP, w: stillW, h: stillH },
          text(`${fmt(s.t, 2)} s ${key ? '(a key)' : '(between keys)'}`, x, 70 + 2 * stillH + GAP + 8, 16, { bold: true }),
          text(`bent lower_arm_l swing ${fmt(s.deg)}° ${past ? `— past ${ELBOW_MAX}` : `— inside [0, ${ELBOW_MAX}]`}`, x, 70 + 2 * stillH + GAP + 32, 15, { mono: true, color: past ? BAD : GOOD }),
        ];
      }),
      ...strip(70 + 2 * stillH + GAP + 64),
    ],
  }],
};
compose(sheet, 'sheet');

const VW = 960;
const VH = 540;
const CW = 960;
const TOP = 70 + 3 * 26 + 8;
const LOOPS = 3;
const SLOW = 4;
const frameItems = (img, near, title, line, t, deg) => {
  const past = deg > ELBOW_MAX + 1e-6;
  return [
    text(title, GAP, 12, 17, { bold: true }),
    text(line, GAP, 40, 13, { mono: true, color: MUTED }),
    ...strip(70).map((i) => ({ ...i, size: Math.min(i.size, 13) })),
    { img, x: GAP, y: TOP, w: VW, h: VH },
    ...(near ? [{ img: near, x: 2 * GAP + VW, y: TOP, w: CW, h: VH }] : []),
    text(`document time ${fmt(t, 2)} s · the bent walk's lower_arm_l swing ${fmt(deg)}°${past ? ` — past the elbow's ${ELBOW_MAX}` : ''}`, GAP, TOP + VH + 12, 16, { mono: true, bold: past, color: past ? BAD : INK }),
  ];
};
const back = record.frames;
const fps = 1 / ((back[1].t - back[0].t) * SLOW);
compose({
  width: VW + CW + 3 * GAP, height: TOP + VH + 48, ground: [0.97, 0.97, 0.96],
  frames: back.map((f, k) => ({
    out: join(OUT, 'frames', `b-${String(k).padStart(4, '0')}.png`),
    items: frameItems(f.file, f.close, 'The walk and the same walk bent past the elbow (left); the bent walk\'s left arm from its side (right); drawn by render-back', `render-back at every ${fmt(back[1].t - back[0].t, 2)} s of document time, played at 1/${SLOW} speed, ${LOOPS} times · the strip is animation.limits on this document`, f.t, f.deg),
  })),
}, 'back');
const list = join(WORK, 'loops.txt');
writeFileSync(list, Array.from({ length: LOOPS }, () => back.map((_, k) => `file '${join(OUT, 'frames', `b-${String(k).padStart(4, '0')}.png`)}'\nduration ${1 / fps}`).join('\n')).join('\n') + '\n');
const ff = spawnSync('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'concat', '-safe', '0', '-i', list, '-r', String(fps), '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-vf', 'scale=trunc(iw/2)*2:trunc(ih/2)*2', join(OUT, 'walks-1822.mp4')], { encoding: 'utf8' });
if (ff.status !== 0) throw new Error(`ffmpeg: ${ff.stderr}`);
const half = back.findIndex((f) => Math.abs(f.t - 0.5) < 1e-6);
copyFileSync(join(OUT, 'frames', `b-${String(half).padStart(4, '0')}.png`), join(OUT, 'walks-1822-frame.png'));
const windowed = join(WORK, 'window.json');
if (existsSync(windowed)) {
  const w = JSON.parse(readFileSync(windowed, 'utf8'));
  const shown = w.frames.filter((f) => f.t !== null);
  const angleAt = (t) => record.angles.reduce((best, a) => (Math.abs(a.t - t) < Math.abs(best.t - t) ? a : best)).deg;
  const nearest = (t) => back.reduce((best, b) => (Math.abs(b.t - t) < Math.abs(best.t - t) ? b : best)).close;
  const docT = (t) => (t / FLICKS) % back[back.length - 1].t;
  compose({
    width: VW + CW + 3 * GAP, height: TOP + VH + 48, ground: [0.97, 0.97, 0.96],
    frames: shown.map((f, k) => ({
      out: join(OUT, 'frames', `w-${String(k).padStart(4, '0')}.png`),
      items: frameItems(f.file, nearest(docT(f.t)), "Left: deep-app's canvas panel in its real window, looping at a quarter of its rate. Right: render-back's side view of the bent arm at the nearest 0.02 s", `${(f.atMs / 1000).toFixed(2)} s into the run · a no-op time driver keeps the panel's clock awake · the strip is animation.limits on the walks`, docT(f.t), angleAt(docT(f.t))),
    })),
  }, 'window');
  const wf = spawnSync('ffmpeg', ['-y', '-loglevel', 'error', '-framerate', '12', '-i', join(OUT, 'frames', 'w-%04d.png'), '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-vf', 'scale=trunc(iw/2)*2:trunc(ih/2)*2', join(OUT, 'walks-1822-window.mp4')], { encoding: 'utf8' });
  if (wf.status !== 0) throw new Error(`ffmpeg: ${wf.stderr}`);
  if (w.screenshot) copyFileSync(w.screenshot, join(OUT, 'walks-1822-screen.png'));
}
console.log(JSON.stringify({ out: OUT, frames: back.length, fps, window: existsSync(windowed), verdicts: verdictLines().map((v) => [v.label, v.walk.s, v.bent.s]) }, null, 1));
