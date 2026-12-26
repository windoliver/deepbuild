import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';

const [, , scenesPath, outDir] = process.argv;
const S = JSON.parse(readFileSync(scenesPath, 'utf8'));
mkdirSync(outDir, { recursive: true });

const INK = '#1f2328', MUTED = '#59636e', PASS = '#1a7f37', FAIL = '#cf222e', FAST = '#0969da', SLOW = '#8250df', PLANT = '#bc4c00', TRACK = '#eaeef2';
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;');
const STRIP = 200;
const RATE = 60;
const fmt = (x) => (x === null || x === undefined ? 'none' : Number(x).toFixed(2));
const median = (xs) => { const s = [...xs].sort((a, b) => a - b); return s.length % 2 ? s[(s.length - 1) / 2] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2; };
const plain = (m) => (m ?? '').replace(/ \(seed \d+\)/g, '');

function wrap(t, n) {
  const out = [];
  let line = '';
  for (const word of t.split(' ')) {
    if (line && line.length + 1 + word.length > n) { out.push(line); line = word; } else line = line ? `${line} ${word}` : word;
  }
  return [...out, line];
}

function page(w0, h, body, caption) {
  const w = Math.max(w0, 1500);
  const rows = caption.flatMap((t, i) => wrap(t, Math.floor((w - 48) / 8.8)).map((r, j) => [r, i === 0 && j === 0 ? INK : MUTED]));
  const strip = Math.max(STRIP, 60 + rows.length * 26);
  const lines = rows.map(([t, col], i) => `<text x="24" y="${h + 34 + i * 26}" font-size="18" fill="${col}" font-family="Helvetica">${esc(t)}</text>`).join('');
  const side = Math.max(w, h + strip);
  return { strip, svg: `<svg xmlns="http://www.w3.org/2000/svg" width="${side}" height="${side}" viewBox="0 0 ${side} ${side}"><rect width="${side}" height="${side}" fill="#fff"/>${body}<rect y="${h}" width="${w}" height="${strip}" fill="#f6f8fa"/><line x1="0" x2="${w}" y1="${h}" y2="${h}" stroke="#d0d7de"/>${lines}</svg>` };
}

function png(name, { svg, strip }, w0, h) {
  const w = Math.max(w0, 1500);
  const svgPath = `${outDir}/${name}.svg`;
  writeFileSync(svgPath, svg);
  execFileSync('qlmanage', ['-t', '-s', String(2 * Math.max(w, h + strip)), '-o', outDir, svgPath], { stdio: 'ignore' });
  execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', `${svgPath}.png`, '-vf', `crop=${2 * w}:${2 * (h + strip)}:0:0`, `${outDir}/${name}.png`]);
  rmSync(`${svgPath}.png`);
  rmSync(svgPath);
}

let clips = 0;
function view(a0, a1, b0, b1, W, ox, oy, pick, label) {
  const k = W / (a1 - a0), H = (b1 - b0) * k;
  const id = `clip${clips++}`;
  const A = (p) => ox + (pick(p)[0] - a0) * k, B = (p) => oy + H - (pick(p)[1] - b0) * k;
  const line = (pts, stroke, width, dash = '', closed = false) => `<polyline clip-path="url(#${id})" points="${(closed ? [...pts, pts[0]] : pts).map((p) => `${A(p)},${B(p)}`).join(' ')}" fill="none" stroke="${stroke}" stroke-width="${width}" stroke-linejoin="round" ${dash ? `stroke-dasharray="${dash}"` : ''}/>`;
  const gates = (set) => Object.entries(set).map(([name, b]) => {
    const [m, n] = [pick(b.min), pick(b.max)];
    const [p, q] = [[Math.min(m[0], n[0]), Math.min(m[1], n[1])], [Math.max(m[0], n[0]), Math.max(m[1], n[1])]];
    return `<rect x="${ox + (p[0] - a0) * k}" y="${oy + H - (q[1] - b0) * k}" width="${(q[0] - p[0]) * k}" height="${(q[1] - p[1]) * k}" fill="${PASS}" fill-opacity="0.12" stroke="${PASS}" stroke-width="1.5"/><text x="${ox + (q[0] - a0) * k + 4}" y="${oy + H - ((p[1] + q[1]) / 2 - b0) * k + 5}" font-size="14" fill="${PASS}" font-family="Helvetica">${esc(name)}</text>`;
  }).join('');
  const dot = (p, color, text) => `<circle cx="${A(p)}" cy="${B(p)}" r="6" fill="${color}"/>${text ? `<text x="${A(p) - 10}" y="${B(p) + 28}" font-size="15" fill="${color}" font-family="Helvetica">${esc(text)}</text>` : ''}`;
  const title = `<clipPath id="${id}"><rect x="${ox}" y="${oy}" width="${W}" height="${H}"/></clipPath><text x="${ox}" y="${oy - 10}" font-size="16" fill="${MUTED}" font-family="Helvetica">${esc(label)}</text>`;
  return { H, line, gates, dot, title };
}
const top = (p) => [-p[0], p[2]];
const ABOVE = 'seen from above: +x to the left, z up the page';
const near = (pos, line, d) => {
  const k = pos.findIndex((p) => line.every((q) => Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]) > d));
  return k < 0 ? pos : pos.slice(0, k);
};
const side = (p) => [p[2], p[1]];

function legend(x, items) {
  return items.map(([col, text], i) => `<rect x="${x}" y="${30 + i * 30}" width="24" height="6" fill="${col}"/><text x="${x + 32}" y="${38 + i * 30}" font-size="16" font-family="Helvetica" fill="${INK}">${esc(text)}</text>`).join('');
}

function course() {
  const L = S.levels, f = L.fast, s = L.slow, b = S.pitchBlind, c = S.curvature;
  const t = view(-62, 12, -38, 98, 520, 40, 40, top, ABOVE);
  const e = view(-38, 98, -6, 40, 760, 620, 40, side, 'from the side: z across, height up');
  const tracks = (v) => v.line(near(c.pos, S.climb, 12), PLANT, 2.5) + v.line(b.pos, FAIL, 2.5) + v.line(f[0].pos, FAST, 6) + v.line(s[0].pos, SLOW, 2.5);
  const body = t.title + t.line(S.climb, TRACK, 8 * (520 / 74), '', true) + t.line(S.climb, '#8c959f', 1.5, '6 6', true) + t.gates(S.gates) + tracks(t) + t.dot(f[0].pos[0], INK, 'start') +
    e.title + e.line(S.climb, '#8c959f', 1.5, '6 6', true) + e.gates(S.gates) + tracks(e) +
    legend(620, [[FAST, 'turn_use 0.8, wander 0.5, run 0 (wide)'], [SLOW, 'turn_use 0.5, wander 0.5, run 0 (thin, on top)'], [FAIL, 'the pitch-blind piece (AC2 twin)'], [PLANT, 'planted pilot-ignores-curvature (AC4 twin), until 12 m off the line']]).replace(/y="(\d+)"/g, (_, y) => `y="${Number(y) + 360}"`);
  const band = (runs, bd) => runs.filter((r) => r.best !== null && r.best >= bd[0] && r.best <= bd[1]).length;
  const H = Math.max(t.H, e.H + 200) + 60;
  png('ac2-ac6-course', page(1400, H, body, [
    `AC2, AC6: the climbing course (60 m straights at 0 m and 30 m, 25 m half turns climbing and falling 30 m, 8 gates of 8 × 8 m); playtest ${L.result.outcome.toUpperCase()} over ${L.result.testsRun} runs`,
    `turn_use 0.8: best laps median ${fmt(median(f.map((r) => r.best)))} s, ${band(f, S.bands.fast.best)}/${f.length} in [${S.bands.fast.best.join(', ')}] s; run 0 laps ${f[0].laps.map(fmt).join(', ')} s`,
    `turn_use 0.5: best laps median ${fmt(median(s.map((r) => r.best)))} s, ${band(s, S.bands.slow.best)}/${s.length} in [${S.bands.slow.best.join(', ')}] s; run 0 laps ${s[0].laps.map(fmt).join(', ')} s`,
    `playtest.replay over the ${L.result.testsRun} runs: ${L.result.failures.filter((m) => m.startsWith('playtest.replay')).length}. Red: ${plain(b.result.failures[0])}`,
    `Orange: the curvature-blind pilot meets the first turn at ${fmt(c.v[c.pos.findIndex((p) => p[2] > 60) * 3])} m/s and runs wide; ${plain(c.result.failures[0])}`,
  ]), 1400, H);
}

function speeds() {
  const W = 1200, H = 520, T = 60, V = 32;
  const X = (k) => 60 + (k / RATE / T) * (W - 80), Y = (v) => H - 40 - (v / V) * (H - 80);
  const trace = (v, color, dash = '') => `<polyline points="${v.slice(1, T * RATE).filter((_, i) => i % 3 === 0).map((x, i) => `${X(1 + 3 * i)},${Y(Math.min(x, V))}`).join(' ')}" fill="none" stroke="${color}" stroke-width="2" ${dash ? `stroke-dasharray="${dash}"` : ''}/>`;
  const cap = (v, color, label) => `<line x1="60" x2="${W - 20}" y1="${Y(v)}" y2="${Y(v)}" stroke="${color}" stroke-dasharray="6 5"/><text x="${W + 30}" y="${Y(v) + 5}" font-size="14" fill="${color}" font-family="Helvetica">${esc(label)}</text>`;
  const axes = `<line x1="60" x2="60" y1="20" y2="${H - 40}" stroke="${INK}"/><line x1="60" x2="${W - 20}" y1="${H - 40}" y2="${H - 40}" stroke="${INK}"/>` +
    [0, 5, 10, 15, 20, 25, 30].map((v) => `<text x="20" y="${Y(v) + 5}" font-size="14" font-family="Helvetica" fill="${MUTED}">${v}</text>`).join('') +
    [0, 10, 20, 30, 40, 50, 60].map((s) => `<text x="${X(s * RATE) - 8}" y="${H - 16}" font-size="14" font-family="Helvetica" fill="${MUTED}">${s} s</text>`).join('');
  const sp = S.speeds, c = S.curvature;
  const third = (p) => {
    const [x, z] = [p[0], p[2]];
    const a = z > 60 ? Math.atan2(z - 60, 25 - x) : z < 0 ? Math.atan2(-z, x - 25) : null;
    return a !== null && a >= Math.PI / 3 && a <= (2 * Math.PI) / 3;
  };
  const most = (r) => Math.max(...r.pos.map((p, k) => (k > 0 && third(p) ? r.v[3 * k] : 0)));
  const body = axes + cap(S.caps['0.8'], FAST, `0.8: ${S.caps['0.8'].toFixed(2)} m/s (16.58 + 0.3)`) + cap(S.caps['0.5'], SLOW, `0.5: ${S.caps['0.5'].toFixed(2)} m/s (13.11 + 0.3)`) +
    trace(c.v, PLANT) + trace(sp.rider5.v, SLOW, '5 4') + trace(sp.rider8.v, FAST, '5 4') + trace(sp.yawing5.v, SLOW) + trace(sp.yawing8.v, FAST) +
    legend(W + 30, [[FAST, 'yawing craft, turn_use 0.8'], [SLOW, 'yawing craft, turn_use 0.5'], [FAST, 'line rider, 0.8 (dashed)'], [SLOW, 'line rider, 0.5 (dashed)'], [PLANT, 'pilot-ignores-curvature']]);
  png('ac4-speeds', page(W + 330, H, body, [
    `AC4: the unit's speed over the first 60 s on the climbing course, wander 0 (3D distance a step × 60, as the suite measures it)`,
    `fastest step in a half turn's middle third (R = 28.65 m): yawing ${most(sp.yawing8).toFixed(2)} and ${most(sp.yawing5).toFixed(2)} m/s; line rider ${most(sp.rider8).toFixed(2)} and ${most(sp.rider5).toFixed(2)} m/s`,
    `the dips are the half turns: the pilot brakes for √(turn_use × 12 m/s² × R) before each and holds it through`,
    `orange: the curvature-blind pilot never brakes, meets the first turn above 21 m/s and leaves the line`,
  ]), W + 330, H);
}

function frame() {
  const o = S.frame.own, w = S.frame.world;
  const t = view(-20, 20, -6, 44, 420, 40, 40, top, ABOVE);
  const e = view(-6, 44, -2, 16, 640, 520, 40, side, 'from the side: z across, height up');
  const ramp = S.ramp.slice(0, S.ramp.findIndex((p, k) => k > 0 && p[2] <= S.ramp[k - 1][2]));
  const body = t.title + t.line(ramp, '#8c959f', 1.5, '6 6') + t.gates(S.rampGates) + t.line(w.pos, FAIL, 2.5) + t.line(o.pos, PASS, 2.5) + t.dot(o.pos[0], INK, 'start, facing −X') +
    e.title + e.line(ramp, '#8c959f', 1.5, '6 6') + e.gates(S.rampGates) + e.line(w.pos, FAIL, 2.5) + e.line(o.pos, PASS, 2.5);
  const H = Math.max(t.H, e.H) + 60;
  png('ac3-frame', page(1200, H, body, [
    `AC3: the turned start: 8 m/s from (2, 0, 0) at heading −90°, facing −X, the line ahead along +Z rising 1 in 4; gate 1 the 8 m cube at (0, 8, 32); 6 s`,
    `green: the pilot in its unit's own frame: first yaw x ${o.yaw} (left), first pitch x ${o.pitch} (nose up); ${o.result.outcome.toUpperCase()}`,
    `red: planted pilot-world-axes: first yaw x ${w.yaw} (right), never in gate 1; ${w.result.outcome.toUpperCase()}:`,
    plain(w.result.failures[0]),
  ]), 1200, H);
}

function bank() {
  const W = 1200, H = 480, T = 60, lo = -10, hi = 55;
  const o = S.banking.own, l = S.banking.level;
  const X = (k) => 60 + (k / RATE / T) * (W - 80), Y = (d) => 20 + ((hi - d) / (hi - lo)) * (H - 60);
  const third = (p) => {
    const [x, z] = [p[0], p[2]];
    const a = z > 60 ? Math.atan2(z - 60, 25 - x) : z < 0 ? Math.atan2(-z, x - 25) : null;
    return a !== null && a >= Math.PI / 3 && a <= (2 * Math.PI) / 3;
  };
  const shade = o.pos.map((p, k) => (third(p) ? `<rect x="${X(k)}" y="20" width="${Math.max(1, X(k + 1) - X(k))}" height="${H - 60}" fill="${PASS}" fill-opacity="0.08"/>` : '')).join('');
  const bandRect = `<rect x="60" y="${Y(S.bank.deg + 3)}" width="${W - 80}" height="${Y(S.bank.deg - 3) - Y(S.bank.deg + 3)}" fill="${FAST}" fill-opacity="0.12"/>`;
  const trace = (v, color) => `<polyline points="${v.slice(0, T * RATE).filter((_, i) => i % 2 === 0).map((d, i) => `${X(2 * i)},${Y(d)}`).join(' ')}" fill="none" stroke="${color}" stroke-width="2"/>`;
  const axes = `<line x1="60" x2="60" y1="20" y2="${H - 40}" stroke="${INK}"/><line x1="60" x2="${W - 20}" y1="${Y(0)}" y2="${Y(0)}" stroke="${INK}"/>` +
    [0, 20, 40, 50].map((d) => `<text x="18" y="${Y(d) + 5}" font-size="14" font-family="Helvetica" fill="${MUTED}">${d}°</text>`).join('') +
    [0, 10, 20, 30, 40, 50, 60].map((s) => `<text x="${X(s * RATE) - 8}" y="${H - 16}" font-size="14" font-family="Helvetica" fill="${MUTED}">${s} s</text>`).join('');
  const held = o.pos.flatMap((p, k) => (k > 0 && third(p) ? [o.bank[k]] : []));
  const body = shade + bandRect + axes + trace(l.bank, FAIL) + trace(o.bank, FAST);
  png('ac5-bank', page(W, H, body, [
    `AC5: the banking craft's bank (craft.bank, degrees, positive left wing down) over 60 s of the level oval; shaded: steps in a bend's middle third; band: 44.4° ± 3°`,
    `blue: the pilot rolls toward atan(speed × wanted turn ÷ g), within 50.7°; in the middle thirds its bank runs ${Math.min(...held).toFixed(2)}° to ${Math.max(...held).toFixed(2)}°; ${o.result.outcome.toUpperCase()}`,
    `red: planted pilot-wings-level holds 0°, never turns and fails: ${plain(l.result.failures[0])}`,
  ]), W, H);
}

course();
speeds();
frame();
bank();
