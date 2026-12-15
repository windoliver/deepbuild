import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';

const [, , scenesPath, outDir] = process.argv;
const S = JSON.parse(readFileSync(scenesPath, 'utf8'));
mkdirSync(outDir, { recursive: true });

const INK = '#1f2328', MUTED = '#59636e', PASS = '#1a7f37', FAIL = '#cf222e', FAST = '#0969da', SLOW = '#8250df', TRACK = '#eaeef2';
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;');
const STRIP = 200;
const RATE = 60;

function page(w0, h, body, caption) {
  const w = Math.max(w0, 1500);
  const lines = caption.map((t, i) => `<text x="24" y="${h + 34 + i * 26}" font-size="18" fill="${i ? MUTED : INK}" font-family="Helvetica">${esc(t)}</text>`).join('');
  const side = Math.max(w, h + STRIP);
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${side}" height="${side}" viewBox="0 0 ${side} ${side}"><rect width="${side}" height="${side}" fill="#fff"/>${body}<rect y="${h}" width="${w}" height="${STRIP}" fill="#f6f8fa"/><line x1="0" x2="${w}" y1="${h}" y2="${h}" stroke="#d0d7de"/>${lines}</svg>`;
}

function png(name, svg, w0, h) {
  const w = Math.max(w0, 1500);
  const svgPath = `${outDir}/${name}.svg`;
  writeFileSync(svgPath, svg);
  execFileSync('qlmanage', ['-t', '-s', String(2 * Math.max(w, h + STRIP)), '-o', outDir, svgPath], { stdio: 'ignore' });
  execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', `${svgPath}.png`, '-vf', `crop=${2 * w}:${2 * (h + STRIP)}:0:0`, `${outDir}/${name}.png`]);
  rmSync(`${svgPath}.png`);
  rmSync(svgPath);
}

function plan(x0, x1, z0, z1, W) {
  const k = W / (x1 - x0), H = (z1 - z0) * k;
  const X = (x) => (x - x0) * k, Z = (z) => H - (z - z0) * k;
  const line = (pts, stroke, width, dash = '') => `<polyline points="${[...pts, pts[0]].map((p) => `${X(p[0])},${Z(p[2])}`).join(' ')}" fill="none" stroke="${stroke}" stroke-width="${width}" stroke-linejoin="round" ${dash ? `stroke-dasharray="${dash}"` : ''}/>`;
  const track = line(S.line, TRACK, 8 * k) + line(S.line, '#8c959f', 1.5, '6 6');
  const gates = (set) => Object.entries(set).map(([name, b]) => `<rect x="${X(b.min[0])}" y="${Z(b.max[2])}" width="${(b.max[0] - b.min[0]) * k}" height="${(b.max[2] - b.min[2]) * k}" fill="${PASS}" fill-opacity="0.12" stroke="${PASS}" stroke-width="1.5"/><text x="${X(b.max[0]) + 4}" y="${Z((b.min[2] + b.max[2]) / 2) + 5}" font-size="15" fill="${PASS}" font-family="Helvetica">${esc(name)}</text>`).join('');
  const path = (pos, color, upTo = pos.length, every = 3) => `<polyline points="${pos.slice(0, upTo).filter((_, i) => i % every === 0).map((p) => `${X(p[0])},${Z(p[2])}`).join(' ')}" fill="none" stroke="${color}" stroke-width="2.5" stroke-linejoin="round"/>`;
  const box = (a, b, c, d, fill) => `<rect x="${X(a)}" y="${Z(d)}" width="${(b - a) * k}" height="${(d - c) * k}" fill="${fill}"/>`;
  const dot = (p, color, label) => `<circle cx="${X(p[0])}" cy="${Z(p[2])}" r="6" fill="${color}"/>${label ? `<text x="${X(p[0]) + 10}" y="${Z(p[2]) + 5}" font-size="15" fill="${color}" font-family="Helvetica">${esc(label)}</text>` : ''}`;
  return { X, Z, k, H, track, gates, path, box, dot };
}

const median = (xs) => { const s = [...xs].sort((a, b) => a - b); return s.length % 2 ? s[(s.length - 1) / 2] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2; };
const inThird = (p) => {
  const deg = (a) => (a * 180) / Math.PI;
  if (p[2] > 50) { const a = deg(Math.atan2(p[2] - 50, p[0] + 20)); return a >= 60 && a <= 120; }
  if (p[2] < 0) { const a = deg(Math.atan2(-p[2], p[0] + 20)); return a >= 60 && a <= 120; }
  return false;
};
const fmt = (x) => (x === null ? 'none' : x.toFixed(2));

function oval() {
  const W = 760, t = plan(-50, 10, -28, 80, W);
  const L = S.levels, f = L.fast, s = L.slow;
  const band = (runs, b) => runs.filter((r) => r.best !== null && r.best >= b[0] && r.best <= b[1]).length;
  const fast0 = f[0], slow0 = s[0], c = S.curvature;
  const body = t.track + t.gates(S.oval) + t.path(c.pos, FAIL) + t.path(slow0.pos, SLOW) + t.path(fast0.pos, FAST) + t.dot(fast0.pos[0], INK, 'start, 10 m/s up +Z');
  const legend = [[FAST, `grip_use 0.8, run 0`], [SLOW, `grip_use 0.5, run 0`], [FAIL, `planted driver-ignores-curvature`]].map(([col, text], i) => `<rect x="${W + 20}" y="${30 + i * 30}" width="24" height="6" fill="${col}"/><text x="${W + 52}" y="${38 + i * 30}" font-size="16" font-family="Helvetica" fill="${INK}">${esc(text)}</text>`).join('');
  png('ac1-ac5-oval', page(W + 340, t.H, body + legend, [
    `AC1, AC5: the oval (two 50 m straights, 20 m bends, 8 m wide, 8 gates), top-down; wander 0.5 m, ${f.length} seeded runs a level, playtest ${L.result.outcome.toUpperCase()} (${L.result.testsRun} runs)`,
    `grip_use 0.8: best laps median ${fmt(median(f.map((r) => r.best)))} s, ${band(f, S.bands.fast.best)}/${f.length} in [${S.bands.fast.best.join(', ')}] s; run 0 laps ${fast0.laps.map(fmt).join(', ')} s`,
    `grip_use 0.5: best laps median ${fmt(median(s.map((r) => r.best)))} s, ${band(s, S.bands.slow.best)}/${s.length} in [${S.bands.slow.best.join(', ')}] s; run 0 laps ${slow0.laps.map(fmt).join(', ')} s`,
    `playtest.replay (a run's track played again without its bot differs in a checkpoint or the final hash): ${L.result.failures.filter((m) => m.startsWith('playtest.replay')).length} of ${L.result.testsRun} runs`,
    `red: the curvature-blind twin meets the top bend at ${fmt(c.v[c.pos.findIndex((p, k) => k > 0 && p[2] > 50)])} m/s and runs off`,
    `${c.result.failures[0]?.replace(/ \(seed \d+\)/g, '') ?? ''}`,
  ]), W + 340, t.H);
}

function speeds() {
  const W = 1100, H = 520, T = 60, V = 20;
  const X = (k) => 60 + (k / RATE / T) * (W - 80), Y = (v) => H - 40 - (v / V) * (H - 80);
  const trace = (v, color) => `<polyline points="${v.slice(1, T * RATE).filter((_, i) => i % 2 === 0).map((x, i) => `${X(1 + 2 * i)},${Y(x)}`).join(' ')}" fill="none" stroke="${color}" stroke-width="2"/>`;
  const cap = (v, color, label) => `<line x1="60" x2="${W - 20}" y1="${Y(v)}" y2="${Y(v)}" stroke="${color}" stroke-dasharray="6 5"/><text x="${W - 300}" y="${Y(v) - 6}" font-size="14" fill="${color}" font-family="Helvetica">${esc(label)}</text>`;
  const axes = `<line x1="60" x2="60" y1="20" y2="${H - 40}" stroke="${INK}"/><line x1="60" x2="${W - 20}" y1="${H - 40}" y2="${H - 40}" stroke="${INK}"/>` +
    [0, 5, 10, 15, 20].map((v) => `<text x="20" y="${Y(v) + 5}" font-size="14" font-family="Helvetica" fill="${MUTED}">${v}</text>`).join('') +
    [0, 10, 20, 30, 40, 50, 60].map((s) => `<text x="${X(s * RATE) - 8}" y="${H - 16}" font-size="14" font-family="Helvetica" fill="${MUTED}">${s} s</text>`).join('');
  const f = S.bends.fast, s = S.bends.slow, c = S.curvature;
  const most = (r) => Math.max(...r.pos.map((p, k) => (k > 0 && inThird(p) ? r.v[k] : 0)));
  const body = axes + cap(S.caps['0.8'], FAST, `0.8 cap ${S.caps['0.8'].toFixed(2)} m/s`) + cap(S.caps['0.5'], SLOW, `0.5 cap ${S.caps['0.5'].toFixed(2)} m/s`) + cap(15, FAIL, '15 m/s') + trace(c.v, FAIL) + trace(s.v, SLOW) + trace(f.v, FAST);
  png('ac3-speeds', page(W, H, body, [
    `AC3: the unit's speed, m/s, over the first 60 s of one run a level, wander 0 (distance a step × 60, as the suite measures it); playtest ${S.bends.result.outcome.toUpperCase()}`,
    `blue: grip_use 0.8, fastest through a bend's middle third ${most(f).toFixed(2)} m/s, cap ${S.caps['0.8'].toFixed(2)}; purple: grip_use 0.5, ${most(s).toFixed(2)} m/s, cap ${S.caps['0.5'].toFixed(2)}`,
    `the dips are the bends: each driver brakes from target + 0.5 m/s to the target before it and holds it through`,
    `red: the curvature-blind twin never brakes and leaves the track at the first bend`,
  ]), W, H);
}

function frame() {
  const W = 760, t = plan(-14, 10, -6, 18, W);
  const o = S.frame.own, w = S.frame.world;
  const body = t.track + t.gates({ g1: S.near.g1 }) + t.path(w.pos, FAIL, undefined, 2) + t.path(o.pos, PASS, undefined, 2) + t.dot(o.pos[0], INK, 'start, heading −90°');
  png('ac2-frame', page(W, t.H, body, [
    `AC2: the turned start, top-down: the kart at rest at (2, 0, 0) facing −X, the line ahead along +Z; 6 s; gate 1 at z 3 to 7 (the redraft's)`,
    `green: the driver steers in its own frame; first steer x ${o.first} (left), reaches g1, ${o.result.outcome.toUpperCase()}`,
    `red: planted driver-world-steer; first steer x ${w.first} (right), never enters g1, ${w.result.outcome.toUpperCase()}:`,
    `${(w.result.failures[0] ?? '').replace(/ \(seed \d+\)/g, '')}`,
  ]), W, t.H);
}

function cut() {
  const W = 860, t = plan(-84, 10, -28, 80, W), g = S.infield;
  const infield = t.box(-35, -5, 0, g.z0, '#57606a') + t.box(-35, -5, 50 - g.z0, 50, '#57606a');
  const body = t.track + infield + t.gates(S.gap) + t.path(S.cut.pos, FAIL, undefined, 2) + t.dot(S.cut.pos[0], INK, 'start');
  const said = S.cut.result.failures.filter((m) => m.startsWith('playtest.expect'));
  png('ac4-cut', page(W, t.H, body, [
    `AC4: the infield-gap oval, top-down; dark boxes: the infield, 2 m high; the finish g8 sits across the gap's mouth on the back straight`,
    `red: the cut policy passes g1 and g2, turns across the gap and crosses g8 without g3 to g7; the gate goal stays unreached`,
    `with expect: {gate_lap: miss, lap_1: miss}: ${said.length ? said.join(' | ') : 'no playtest.expect failure'}`,
    `the playtest still reads ${S.cut.result.outcome.toUpperCase()}: a goal no run reaches raises playtest.goal_missed (${S.cut.result.failures.filter((m) => m.startsWith('playtest.goal_missed')).length} here), as for every goal`,
  ]), W, t.H);
}

oval();
speeds();
frame();
cut();
