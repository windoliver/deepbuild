import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';

const [, , scenesPath, outDir] = process.argv;
const S = JSON.parse(readFileSync(scenesPath, 'utf8'));
mkdirSync(outDir, { recursive: true });

const INK = '#1f2328', MUTED = '#59636e', NODE = '#8c959f', PASS = '#1a7f37', FAIL = '#cf222e', RUNS = ['#0969da', '#8250df', '#bc4c00'];
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;');
const STRIP = 120;

function page(w0, h, body, caption) {
  const w = Math.max(w0, 1100);
  const lines = caption.map((t, i) => `<text x="24" y="${h + 34 + i * 26}" font-size="18" fill="${i ? MUTED : INK}" font-family="Helvetica">${esc(t)}</text>`).join('');
  const side = Math.max(w, h + STRIP);
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${side}" height="${side}" viewBox="0 0 ${side} ${side}"><rect width="${side}" height="${side}" fill="#fff"/>${body}<rect y="${h}" width="${w}" height="${STRIP}" fill="#f6f8fa"/><line x1="0" x2="${w}" y1="${h}" y2="${h}" stroke="#d0d7de"/>${lines}</svg>`;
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

function topDown(level, size, extent = [0, 12]) {
  const k = size / (extent[1] - extent[0]);
  const X = (x) => (x - extent[0]) * k, Z = (z) => size - (z - extent[0]) * k;
  const solids = Object.values(level.solids).map((s) => {
    const top = s.pos[1] + s.half[1];
    const fill = top > 0.3 ? '#57606a' : top > -0.05 ? '#eaeef2' : '#d0d7de';
    return `<rect x="${X(s.pos[0] - s.half[0])}" y="${Z(s.pos[2] + s.half[2])}" width="${2 * s.half[0] * k}" height="${2 * s.half[2] * k}" fill="${fill}" stroke="#d0d7de" stroke-width="0.5"/>`;
  }).join('');
  const nodes = (color = () => NODE, r = 1.6) => level.nodes.map((p, i) => `<circle cx="${X(p[0])}" cy="${Z(p[2])}" r="${r}" fill="${color(i)}"/>`).join('');
  const regions = Object.entries(level.regions).map(([name, b]) => `<rect x="${X(b.min[0])}" y="${Z(b.max[2])}" width="${(b.max[0] - b.min[0]) * k}" height="${(b.max[2] - b.min[2]) * k}" fill="${PASS}" fill-opacity="0.15" stroke="${PASS}" stroke-width="2"/><text x="${X(b.min[0]) + 4}" y="${Z(b.max[2]) - 6}" font-size="16" fill="${PASS}" font-family="Helvetica">${esc(name)}</text>`).join('');
  const path = (pos, color, every = 4) => `<polyline points="${pos.filter((_, i) => i % every === 0).map((p) => `${X(p[0])},${Z(p[2])}`).join(' ')}" fill="none" stroke="${color}" stroke-width="2.5" stroke-linejoin="round"/>`;
  return { X, Z, k, solids, nodes, regions, path };
}

function twelve() {
  const W = 720, s = S.twelve, t = topDown(s.level, W);
  const paths = s.runs.map((r, i) => t.path(r.pos, RUNS[i])).join('');
  const start = `<circle cx="${t.X(s.level.start[0])}" cy="${t.Z(s.level.start[2])}" r="8" fill="${INK}"/><text x="${t.X(s.level.start[0]) + 12}" y="${t.Z(s.level.start[2]) + 5}" font-size="16" font-family="Helvetica">start</text>`;
  png('ac02-twelve', page(W, W, t.solids + t.nodes() + t.regions + paths + start, [
    `AC2: walker on #183's 12 × 12 m level, top-down; ${s.runs.length} seeded runs from the replica, ${s.result.outcome.toUpperCase()} ${s.result.testsRun}/${s.result.testsRun}`,
    `each run reaches first, second, third in order; jitter 0, so the three seeds take one route, drawn over each other`,
    `grey dots: the nav.graph's ${s.level.nodes.length} nodes; dark boxes stand above the floor (the level's two ramps are not drawn)`,
    `seeds ${s.runs.map((r) => r.seed).join(', ')}`,
  ]), W, W);
}

function pit() {
  const W = 960, x0 = 2, x1 = 14, y0 = -10.5, y1 = 3.5, H = ((y1 - y0) * W) / (x1 - x0);
  const X = (x) => ((x - x0) / (x1 - x0)) * W, Y = (y) => ((y1 - y) / (y1 - y0)) * H;
  const box = (a, b, lo, hi, fill) => `<rect x="${X(a)}" y="${Y(hi)}" width="${X(b) - X(a)}" height="${Y(lo) - Y(hi)}" fill="${fill}"/>`;
  const ground = box(0, 6, -0.2, 0, '#8c959f') + box(6, 9.5, -4.2, -4, '#8c959f') + box(9.5, 15.5, -0.2, 0, '#8c959f');
  const kill = `<line x1="0" x2="${W}" y1="${Y(-10)}" y2="${Y(-10)}" stroke="${FAIL}" stroke-dasharray="6 6"/><text x="8" y="${Y(-10) - 6}" font-size="14" fill="${FAIL}" font-family="Helvetica">the piece's kill line, y −10</text>`;
  const far = S.pit.level.regions.far;
  const region = `<rect x="${X(far.min[0])}" y="${Y(far.max[1])}" width="${X(far.max[0]) - X(far.min[0])}" height="${Y(far.min[1]) - Y(far.max[1])}" fill="${PASS}" fill-opacity="0.15" stroke="${PASS}" stroke-width="2"/><text x="${X(far.min[0]) + 4}" y="${Y(far.max[1]) - 6}" font-size="16" fill="${PASS}" font-family="Helvetica">far</text>`;
  const trace = (pos, color, upTo) => `<polyline points="${pos.slice(0, upTo).filter((p) => p[0] >= x0 && p[0] <= x1).map((p) => `${X(p[0])},${Y(p[1])}`).join(' ')}" fill="none" stroke="${color}" stroke-width="3"/>`;
  const presses = (r, color) => r.jumps.map((k) => { const p = r.pos[k] ?? r.pos.at(-1); return `<circle cx="${X(p[0])}" cy="${Y(p[1])}" r="7" fill="none" stroke="${color}" stroke-width="3"/><text x="${X(p[0]) - 30}" y="${Y(p[1]) - 12}" font-size="14" fill="${color}" font-family="Helvetica">jump @${k}</text>`; }).join('');
  const crossed = S.pit.runs[0], once = S.pitOnce.runs[0];
  const share = S.pitJitter.crossed.filter(Boolean).length;
  png('ac09-pit', page(W, H, ground + kill + region + trace(once.pos, FAIL, 400) + trace(crossed.pos, PASS, 400) + presses(crossed, PASS) + presses(once, FAIL), [
    `AC9: #271's gap course side-on (x across, y up), a 3.5 m pit; replica runs`,
    `green: the walker, jitter 0, presses at take-off and at the peak, lands at the far floor's edge, steps up and reaches far (${S.pit.result.testsRun}/${S.pit.result.testsRun} runs pass)`,
    `red: the planted walker-presses-once twin presses once, drops past the pit floor's end to the kill line and fails playtest.stuck`,
    `jitter 8 in a 60 Hz piece: ${share} of ${S.pitJitter.crossed.length} runs cross (${share / S.pitJitter.crossed.length}), inside the brief's band [0.3, 0.9]`,
  ]), W, H);
  return { X, Y, ground, kill, region, trace, crossed, W, H };
}

function holed() {
  const W = 720, s = S.holed, t = topDown(s.level, W, [-3, 13]);
  const hole = `<rect x="${t.X(9)}" y="${t.Z(10)}" width="${t.k}" height="${t.k}" fill="#fff" stroke="${FAIL}" stroke-width="2" stroke-dasharray="5 4"/><text x="${t.X(9) - 40}" y="${t.Z(10) - 8}" font-size="14" fill="${FAIL}" font-family="Helvetica">missing tile</text>`;
  const falls = s.falls.map((f, i) => {
    const firstOut = f.pos.findIndex((p) => p[1] < -0.1);
    const at = f.pos[Math.max(firstOut, 0)];
    return t.path(f.pos, RUNS[i], 1) + `<circle cx="${t.X(at[0])}" cy="${t.Z(at[2])}" r="7" fill="${FAIL}"/><text x="${t.X(at[0]) + 10}" y="${t.Z(at[2]) + 5}" font-size="14" fill="${RUNS[i]}" font-family="Helvetica">${esc(f.run.replace('bot 0 ', ''))}</text>`;
  }).join('');
  png('ac10-fell', page(W, W, t.solids + t.nodes() + hole + falls, [
    `AC10: roamer on #183's level with the tile at (9, 0, 9) missing, kill_y −2, top-down; ${s.falls.length} seeded runs`,
    `each line is the finding's own track replayed in a fresh replica without the bot; it puts the unit below −2 at the finding's step`,
    `${s.falls.map((f) => `${f.run.replace('bot 0 ', '')} below −2 at step ${f.step}`).join('; ')}; the red dot is where each leaves the floor`,
    `the first fall each run finds is off the level's open edge, not through the missing tile`,
  ]), W, W);
}

function rooms() {
  const W = 1200, half = 580;
  const panel = (name, dx) => {
    const s = S[name], t = topDown(s.level, half);
    const missed = new Set(s.unreached.flatMap((u) => u.nodes));
    const body = t.solids + t.nodes((i) => (missed.has(i) ? FAIL : PASS), missed.size ? 3 : 2.4) + [...missed].map((i) => { const p = s.level.nodes[i]; return `<circle cx="${t.X(p[0])}" cy="${t.Z(p[2])}" r="9" fill="none" stroke="${FAIL}" stroke-width="2"/>`; }).join('');
    return `<g transform="translate(${dx},0)">${body}<text x="8" y="22" font-size="18" fill="${INK}" font-family="Helvetica">${name}: ${missed.size} of ${s.level.nodes.length} nodes unreached</text></g>`;
  };
  png('ac12-unreached', page(W, half, panel('room', 0) + panel('open', W - half), [
    `AC12: roamer, 6,000 steps a run, 2 seeded runs each; green nodes lie in a cell the roamer archived, red ones in none`,
    `room: the three nodes inside the walled 2 × 2 m room are unreached in both runs (nodes ${[...new Set(S.room.unreached.flatMap((u) => u.nodes))].join(', ')}); open: none`,
  ]), W, half);
}

function video(p) {
  const frames = `${outDir}/frames`;
  rmSync(frames, { recursive: true, force: true });
  mkdirSync(frames, { recursive: true });
  const { X, Y, ground, kill, region, trace, crossed, W, H } = p;
  const last = Math.min(crossed.pos.findIndex((q) => q[0] >= S.pit.level.regions.far.min[0]) + 30, crossed.pos.length);
  let n = 0;
  const frame = (svg, w, h) => {
    const name = `f${String(n++).padStart(4, '0')}`;
    writeFileSync(`${frames}/${name}.svg`, svg);
    return [name, w, h];
  };
  const made = [];
  for (let k = 0; k < last; k += 1) {
    const q = crossed.pos[k];
    const unit = `<rect x="${X(q[0] - 0.38)}" y="${Y(q[1] + 1.45)}" width="${X(0.76) - X(0)}" height="${Y(0) - Y(1.45)}" rx="12" fill="${PASS}" fill-opacity="0.8"/>`;
    const pressed = crossed.jumps.filter((j) => j <= k).map((j) => `<circle cx="${X(crossed.pos[j][0])}" cy="${Y(crossed.pos[j][1])}" r="7" fill="none" stroke="${PASS}" stroke-width="3"/>`).join('');
    made.push(frame(page(W, H, ground + kill + region + trace(crossed.pos, PASS, k + 1) + pressed + unit, [`the walker crossing #271's 3.5 m pit, replica run (seed ${crossed.seed}), step ${k}`, `jump presses at steps ${crossed.jumps.join(' and ')}: take-off, then the peak`]), W, H));
  }
  const s = S.twelve, t = topDown(s.level, 720), r = s.runs[0];
  for (let k = 0; k < r.pos.length; k += 24) {
    const q = r.pos[k];
    made.push(frame(page(720, 720, t.solids + t.nodes() + t.regions + t.path(r.pos.slice(0, k + 1), RUNS[0]) + `<circle cx="${t.X(q[0])}" cy="${t.Z(q[2])}" r="9" fill="${RUNS[0]}"/>`, [`the walker on #183's level, replica run (seed ${r.seed}), step ${k} of ${r.pos.length}`, `it reaches first, second and third in order`]), 720, 720));
  }
  const size = 2 * 1100;
  execFileSync('qlmanage', ['-t', '-s', String(size), '-o', frames, ...made.map(([f]) => `${frames}/${f}.svg`)], { stdio: 'ignore' });
  for (const [f, w0, h] of made) {
    const w = Math.max(w0, 1100);
    const f2 = size / Math.max(w, h + STRIP);
    execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', `${frames}/${f}.svg.png`, '-vf', `crop=${Math.round(f2 * w)}:${Math.round(f2 * (h + STRIP))}:0:0,scale=1440:1300:force_original_aspect_ratio=decrease,pad=1440:1300:(ow-iw)/2:0:white`, `${frames}/${f}.png`]);
  }
  execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-framerate', '30', '-i', `${frames}/f%04d.png`, '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-crf', '28', '-f', 'mp4', `${outDir}/walker.mp4.part`]);
  renameSync(`${outDir}/walker.mp4.part`, `${outDir}/walker.mp4`);
  rmSync(frames, { recursive: true, force: true });
}

twelve();
const p = pit();
holed();
rooms();
video(p);
console.log('ac02-twelve ac09-pit ac10-fell ac12-unreached walker.mp4');
