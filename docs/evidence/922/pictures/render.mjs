import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';

const [, , scenesPath, outDir] = process.argv;
const S = JSON.parse(readFileSync(scenesPath, 'utf8'));
mkdirSync(outDir, { recursive: true });

const INK = '#1f2328', MUTED = '#59636e', GRID = '#d0d7de', WALL = '#57606a', PASS = '#1a7f37', FAIL = '#cf222e', ENEMY = '#bc4c00', ME = '#0969da', WEAKC = '#8250df';
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;');
const txt = (x, y, s, o = {}) => `<text x="${x}" y="${y}" font-size="${o.size ?? 15}" fill="${o.fill ?? INK}" font-family="Helvetica"${o.anchor ? ` text-anchor="${o.anchor}"` : ''}>${esc(s)}</text>`;
const STRIP = 120;
const FPS = 60;

function page(w0, h, body, caption) {
  const w = Math.max(w0, 1100);
  const lines = caption.map((t, i) => txt(24, h + 34 + i * 26, t, { size: 18, fill: i ? MUTED : INK })).join('');
  const side = Math.max(w, h + STRIP);
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${side}" height="${side}" viewBox="0 0 ${side} ${side}"><rect width="${side}" height="${side}" fill="#fff"/>${body}<rect y="${h}" width="${w}" height="${STRIP}" fill="#f6f8fa"/><line x1="0" x2="${w}" y1="${h}" y2="${h}" stroke="${GRID}"/>${lines}</svg>`;
}

function png(name, svg, w0, h) {
  const w = Math.max(w0, 1100);
  const svgPath = `${outDir}/${name}.svg`;
  writeFileSync(svgPath, svg);
  execFileSync('qlmanage', ['-t', '-s', String(2 * Math.max(w, h + STRIP)), '-o', outDir, svgPath], { stdio: 'ignore' });
  execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', `${svgPath}.png`, '-vf', `crop=${2 * w}:${2 * (h + STRIP)}:0:0`, `${outDir}/${name}.png`]);
  rmSync(`${svgPath}.png`);
  rmSync(svgPath);
}

function view(x0, x1, z0, z1, W, dx = 0, dy = 0) {
  const k = W / (x1 - x0), H = (z1 - z0) * k;
  const X = (x) => dx + (x - x0) * k, Z = (z) => dy + H - (z - z0) * k;
  return { k, H, X, Z };
}

const facing = (v, p, yaw, len, color, width = 2) => {
  const r = (yaw * Math.PI) / 180;
  return `<line x1="${v.X(p[0])}" y1="${v.Z(p[1])}" x2="${v.X(p[0] + len * Math.sin(r))}" y2="${v.Z(p[1] + len * Math.cos(r))}" stroke="${color}" stroke-width="${width}"/>`;
};

function wallScene(v, upTo) {
  const r = S.wall.runs[0], twin = S.wallSkips.runs[0];
  const wall = `<rect x="${v.X(-3)}" y="${v.Z(5.25)}" width="${6 * v.k}" height="${0.5 * v.k}" fill="${WALL}"/>` + txt(v.X(-3), v.Z(5.25) - 8, 'wall, 3 m high', { fill: WALL });
  const firstSeen = r.blocked.indexOf(false);
  const track = (from, to, color, dash = '') => `<polyline points="${r.pos.slice(from, to).filter((_, i) => i % 3 === 0).map((u) => `${v.X(u[1][0])},${v.Z(u[1][1])}`).join(' ')}" fill="none" stroke="${color}" stroke-width="5"${dash ? ` stroke-dasharray="${dash}"` : ''}/>`;
  const seen = firstSeen < 0 ? r.pos.length : firstSeen;
  const end = Math.min(upTo, r.pos.length);
  const enemyTrack = track(0, Math.min(seen + 1, end), GRID) + (end > seen ? track(seen, end, ENEMY) : '');
  const me = r.pos[0][0];
  const marks = (run, color, label, dy) => run.fires.filter((k) => k < upTo).slice(0, 1).map((k) => {
    const e = run.pos[Math.min(k, run.pos.length - 1)][1];
    return `<line x1="${v.X(me[0])}" y1="${v.Z(me[1])}" x2="${v.X(e[0])}" y2="${v.Z(e[1])}" stroke="${color}" stroke-width="2" stroke-dasharray="7 5"/><circle cx="${v.X(e[0])}" cy="${v.Z(e[1])}" r="9" fill="none" stroke="${color}" stroke-width="3"/>` + txt(v.X(e[0]) + 14, v.Z(e[1]) + dy, `${label}: first fire, step ${k}`, { fill: color });
  }).join('');
  const k = Math.min(upTo, r.pos.length) - 1;
  const unit = (p, color, rr) => `<circle cx="${v.X(p[0])}" cy="${v.Z(p[1])}" r="${rr}" fill="${color}"/>`;
  return wall + enemyTrack + marks(twin, FAIL, 'skips-sight twin', -14) + marks(r, PASS, 'fighter', 22) + facing(v, me, r.yaw[k], 2.2, ME, 3) + unit(me, ME, 9) + unit(r.pos[k][1], ENEMY, 8) + txt(v.X(me[0]) + 14, v.Z(me[1]) + 22, 'fighter', { fill: ME });
}

function timeline(dx, dy, w, upTo = Infinity) {
  const r = S.wall.runs[0], twin = S.wallSkips.runs[0], n = r.pos.length, X = (k) => dx + (k / n) * w;
  const bars = r.blocked.map((b, k) => (k < upTo ? `<rect x="${X(k)}" y="${dy}" width="${w / n + 0.5}" height="18" fill="${b ? GRID : '#ffd8b5'}"/>` : '')).join('');
  const ticks = (run, y, color) => run.fires.filter((k) => k < upTo).map((k) => `<line x1="${X(k)}" x2="${X(k)}" y1="${y}" y2="${y + 18}" stroke="${color}" stroke-width="2"/>`).join('');
  const seen = r.blocked.indexOf(false);
  return bars + txt(dx - 10, dy + 14, 'line of sight', { anchor: 'end', fill: MUTED })
    + ticks(r, dy + 28, PASS) + txt(dx - 10, dy + 42, 'fighter fires', { anchor: 'end', fill: PASS })
    + ticks(twin, dy + 56, FAIL) + txt(dx - 10, dy + 70, 'twin fires', { anchor: 'end', fill: FAIL })
    + (seen >= 0 ? `<line x1="${X(seen)}" x2="${X(seen)}" y1="${dy - 6}" y2="${dy + 80}" stroke="${INK}" stroke-dasharray="3 3"/>` + txt(X(seen) + 4, dy - 8, `first clear step ${seen}`, { size: 13 }) : '')
    + [0, 120, 240, 360, 480, 600].filter((k) => k <= n).map((k) => txt(X(k), dy + 96, `${k / FPS} s`, { size: 12, fill: MUTED, anchor: 'middle' })).join('');
}

function wall() {
  const W = 1100, v = view(-5, 13, -1.5, 11.5, W * 0.62, 40, 10), H = v.H + 150;
  const r = S.wall.runs[0], twin = S.wallSkips.runs[0];
  const seen = r.blocked.indexOf(false);
  const throughWall = twin.fires.filter((k) => r.blocked[k]).length;
  const reaction = r.fires[0] - seen;
  png('ac01-wall', page(W, H, wallScene(v, Infinity) + timeline(150, v.H + 40, W - 190), [
    `AC1: wall arena, top-down, 60 Hz, replica run seed ${r.seed}; the enemy drifts right behind a 6 m wall`,
    `fighter (green): no fire while the wall blocks the line; first fire at step ${r.fires[0]}, ${(reaction / FPS).toFixed(2)} s after it clears (reaction 0.3 s)`,
    `planted fighter-skips-sight twin (red): ${throughWall} fires through the wall, the first at step ${twin.fires[0]}; the suite fails it`,
    `grey track: enemy hidden, orange: in sight; three seeds give the same first fire, ${r.fires[0]} (no draw before the first shot)`,
  ]), W, H);
}

function errors() {
  const W = 1100, H = 560, e = S.errors, sd = 2, lo = -8, hi = 8, bin = 0.5, n = (hi - lo) / bin;
  const counts = Array.from({ length: n }, (_, i) => e.filter((x) => x >= lo + i * bin && x < lo + (i + 1) * bin).length);
  const top = Math.max(...counts) * 1.15, px = 80, pw = W - 140, py = 30, ph = H - 90;
  const X = (x) => px + ((x - lo) / (hi - lo)) * pw, Y = (c) => py + ph - (c / top) * ph;
  const bars = counts.map((c, i) => `<rect x="${X(lo + i * bin) + 1}" y="${Y(c)}" width="${(bin / (hi - lo)) * pw - 2}" height="${Y(0) - Y(c)}" fill="${ME}" fill-opacity="0.75"/>`).join('');
  const normal = Array.from({ length: 161 }, (_, i) => { const x = lo + (i * (hi - lo)) / 160; return `${X(x)},${Y((e.length * bin * Math.exp(-(x * x) / (2 * sd * sd))) / (sd * Math.sqrt(2 * Math.PI)))}`; }).join(' ');
  const axis = `<line x1="${px}" x2="${px + pw}" y1="${Y(0)}" y2="${Y(0)}" stroke="${INK}"/>` + [-8, -6, -4, -2, 0, 2, 4, 6, 8].map((x) => txt(X(x), Y(0) + 22, `${x}°`, { anchor: 'middle', size: 13, fill: MUTED })).join('');
  const mean = e.reduce((a, b) => a + b, 0) / e.length;
  const sdm = Math.sqrt(e.reduce((a, b) => a + (b - mean) ** 2, 0) / e.length);
  png('ac03-errors', page(W, H, bars + `<polyline points="${normal}" fill="none" stroke="${ENEMY}" stroke-width="3"/>` + axis + txt(X(4.2), Y(top * 0.8), 'normal, sd 2°', { fill: ENEMY }), [
    `AC3: yaw error of each of ${e.length} shots across 20 seeded runs in the range arena: shot yaw minus the bearing to the enemy`,
    `fighter error 2°; each shot draws its error from hash(seed, shot) once and fires when its facing is within fire_cone 2° of that aim point`,
    `measured mean ${mean.toFixed(2)}°, sd ${sdm.toFixed(2)}°; the line is the normal the error parameter names, scaled to the shot count`,
  ]), W, H);
}

function waves() {
  const W = 1100, H = 620, w = S.waves, pw = 480, ph = 200;
  const panel = (side, name, color, dx) => {
    const X = (k) => dx + (k / 300) * pw;
    const hpY = (hp) => 60 + ph - ((hp + 40) / 140) * ph, leftY = (n) => 340 + ph - (n / 8) * ph;
    const runs = side.first.map((r, i) => `<polyline points="${r.hp.map((h, k) => `${X(k)},${hpY(h)}`).join(' ')}" fill="none" stroke="${color}" stroke-opacity="${1 - i * 0.2}" stroke-width="2.5"/>`
      + `<polyline points="${r.left.map((n, k) => `${X(k)},${leftY(n + 8 * Math.max(0, 3 - r.wave[k]) * 0)}`).join(' ')}" fill="none" stroke="${color}" stroke-opacity="${1 - i * 0.2}" stroke-width="2.5"/>`
      + (r.won ? (() => { const k = r.wave.findIndex((x, j) => x >= 3 && r.left[j] === 0); return `<circle cx="${X(k)}" cy="${leftY(0)}" r="6" fill="${PASS}"/>`; })() : '')).join('');
    const frame = `<rect x="${dx}" y="60" width="${pw}" height="${ph}" fill="none" stroke="${GRID}"/><rect x="${dx}" y="340" width="${pw}" height="${ph}" fill="none" stroke="${GRID}"/>`
      + [0, 10, 20, 30].map((s) => txt(X(s * 10), 340 + ph + 18, `${s} s`, { size: 12, fill: MUTED, anchor: 'middle' })).join('');
    const wins = side.won.filter(Boolean).length;
    const scale = [100, 0].map((h) => txt(dx - 8, hpY(h) + 4, String(h), { size: 12, fill: MUTED, anchor: 'end' })).join('') + `<line x1="${dx}" x2="${dx + pw}" y1="${hpY(0)}" y2="${hpY(0)}" stroke="${MUTED}" stroke-dasharray="4 4"/>`
      + [0, 4, 8].map((n) => txt(dx - 8, leftY(n) + 4, String(n), { size: 12, fill: MUTED, anchor: 'end' })).join('');
    return frame + scale + runs + txt(dx, 20, name, { size: 17, fill: color }) + txt(dx, 38, `${wins} of ${side.won.length} runs win`, { size: 15, fill: color })
      + txt(dx, 56, 'player hp, first 4 runs', { size: 13, fill: MUTED }) + txt(dx, 334, 'enemies alive in the current wave', { size: 13, fill: MUTED });
  };
  png('ac04-waves', page(W, H, panel(w.strong, 'strong (reaction 0.25 s, error 1.5°)', ME, 40) + panel(w.weak, 'weak (reaction 1.0 s, error 10°)', WEAKC, 580), [
    `AC4: wave arena, 3 waves of 4, 6 and 8 chasers at 12 m, 30 s a run, 20 seeded runs a fighter, goal wave >= 3 && enemies_alive == 0`,
    `the strong fighter's share band win [0.7, 1.0] and the weak one's expect win: miss both hold: playtest ${w.result.outcome}`,
    `the weak fighter's hp falls to 0 or below in wave 2 in each run drawn, so it never reaches wave 3; green dots: the step a run won`,
  ]), W, H);
}

function video() {
  const frames = `${outDir}/frames`;
  rmSync(frames, { recursive: true, force: true });
  mkdirSync(frames, { recursive: true });
  const made = [];
  const frame = (svg, w, h) => { const name = `f${String(made.length).padStart(4, '0')}`; writeFileSync(`${frames}/${name}.svg`, svg); made.push([name, w, h]); };
  const r = S.wall.runs[0], W = 1100, v = view(-5, 13, -1.5, 11.5, W * 0.62, 40, 10), H = v.H + 150;
  for (let k = 0; k < r.pos.length; k += 6) {
    frame(page(W, H, wallScene(v, k + 1) + timeline(150, v.H + 40, W - 190, k + 1), [`wall arena, replica run seed ${r.seed}, step ${k} (${(k / FPS).toFixed(1)} s)`, `the fighter waits behind the wall; the skips-sight twin (red) fires through it`]), W, H);
  }
  const s = S.waves.strong.first.find((x) => x.won) ?? S.waves.strong.first[0], wv = view(-9, 9, -3, 14, 760, 170, 0);
  const shots = new Set(s.fires.map((k) => Math.floor(k / 6)));
  const grid = [-8, -6, -4, -2, 0, 2, 4, 6, 8].map((x) => `<line x1="${wv.X(x)}" x2="${wv.X(x)}" y1="${wv.Z(-3)}" y2="${wv.Z(14)}" stroke="#eaeef2"/>`).join('')
    + [-2, 0, 2, 4, 6, 8, 10, 12, 14].map((z) => `<line x1="${wv.X(-9)}" x2="${wv.X(9)}" y1="${wv.Z(z)}" y2="${wv.Z(z)}" stroke="#eaeef2"/>`).join('')
    + `<circle cx="${wv.X(0)}" cy="${wv.Z(0)}" r="${12 * wv.k}" fill="none" stroke="${GRID}" stroke-dasharray="6 6"/>` + txt(wv.X(4.4), wv.Z(11.6), 'spawn ring, 12 m', { size: 13, fill: MUTED }) + txt(wv.X(8.2), wv.Z(-2.6), '2 m grid', { size: 12, fill: MUTED });
  const end = Math.min(s.pos.length, s.wave.findIndex((x, j) => x >= 3 && s.left[j] === 0) + 10);
  for (let k = 0; k < end; k += 1) {
    const me = s.pos[k][0];
    const units = s.pos[k].slice(1).map((p, i) => (s.alive[k][i + 1] ? `<circle cx="${wv.X(p[0])}" cy="${wv.Z(p[1])}" r="8" fill="${ENEMY}"/>` : '')).join('');
    const flash = shots.has(k) ? facing(wv, me, s.yaw[k], 14, FAIL, 3) : '';
    frame(page(1100, wv.H, grid + units + flash + facing(wv, me, s.yaw[k], 1.8, ME, 4) + `<circle cx="${wv.X(me[0])}" cy="${wv.Z(me[1])}" r="10" fill="${ME}"/>` + txt(20, 30, `wave ${s.wave[k]}, ${s.left[k]} alive, hp ${s.hp[k]}`, { size: 20 }), [`strong fighter, wave arena, replica run seed ${s.seed}, ${(k / 10).toFixed(1)} s`, `orange: chasers alive; red line: a fire entry in this tenth of a second; blue: the fighter and its facing`]), 1100, wv.H);
  }
  const size = 2 * 1100;
  execFileSync('qlmanage', ['-t', '-s', String(size), '-o', frames, ...made.map(([f]) => `${frames}/${f}.svg`)], { stdio: 'ignore' });
  for (const [f, w0, h] of made) {
    const w = Math.max(w0, 1100), f2 = size / Math.max(w, h + STRIP);
    execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', `${frames}/${f}.svg.png`, '-vf', `crop=${Math.round(f2 * w)}:${Math.round(f2 * (h + STRIP))}:0:0,scale=1440:1100:force_original_aspect_ratio=decrease,pad=1440:1100:(ow-iw)/2:0:white`, `${frames}/${f}.png`]);
  }
  execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-framerate', '20', '-i', `${frames}/f%04d.png`, '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-crf', '28', '-f', 'mp4', `${outDir}/fighter.mp4.part`]);
  renameSync(`${outDir}/fighter.mp4.part`, `${outDir}/fighter.mp4`);
  rmSync(frames, { recursive: true, force: true });
}

wall();
errors();
waves();
video();
console.log('ac01-wall ac03-errors ac04-waves fighter.mp4');
