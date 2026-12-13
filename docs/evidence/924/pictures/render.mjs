import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';

const [, , scenesPath, outDir] = process.argv;
const S = JSON.parse(readFileSync(scenesPath, 'utf8'));
mkdirSync(outDir, { recursive: true });

const INK = '#1f2328', MUTED = '#59636e', PASS = '#1a7f37', FAIL = '#cf222e', BLUE = '#0969da', VIOLET = '#8250df', PLATE = '#d4a72c', SOLID = '#afb8c1', GRID = '#eaeef2';
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;');
const STRIP = 200, W = 1500;
const RADIUS = 0.3, HALF_TALL = 0.9;
const PIT = { NEAR_X: 6.75, TRAVEL: 6.625, DOCK: 120, CROSS: 240, CYCLE: 720, HALF: 1, EDGE_A: 6, EDGE_B: 12, DEPTH: 4, FAR: { min: [15, -0.5, 2], max: [17, 1.5, 4] } };
const font = 'font-family="Helvetica"';
const text = (x, y, s, fill = INK, size = 16, anchor = 'start') => `<text x="${x}" y="${y}" font-size="${size}" fill="${fill}" text-anchor="${anchor}" ${font}>${esc(s)}</text>`;

function page(h, body, caption) {
  const lines = caption.map((t, i) => text(24, h + 34 + i * 26, t, i ? MUTED : INK, 18)).join('');
  const side = Math.max(W, h + STRIP);
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${side}" height="${side}" viewBox="0 0 ${side} ${side}"><rect width="${side}" height="${side}" fill="#fff"/>${body}<rect y="${h}" width="${W}" height="${STRIP}" fill="#f6f8fa"/><line x1="0" x2="${W}" y1="${h}" y2="${h}" stroke="#d0d7de"/>${lines}</svg>`;
}
function png(name, svg, h) {
  const svgPath = `${outDir}/${name}.svg`;
  writeFileSync(svgPath, svg);
  execFileSync('qlmanage', ['-t', '-s', String(2 * Math.max(W, h + STRIP)), '-o', outDir, svgPath], { stdio: 'ignore' });
  execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', `${svgPath}.png`, '-vf', `crop=${2 * W}:${2 * (h + STRIP)}:0:0`, `${outDir}/${name}.png`]);
  rmSync(`${svgPath}.png`);
  rmSync(svgPath);
}

function view(x0, x1, y0, y1, left, top, width, height, id) {
  const kx = width / (x1 - x0), ky = height / (y1 - y0), k = Math.min(kx, ky);
  const X = (x) => left + (x - x0) * k, Y = (y) => top + height - (y - y0) * k;
  const clip = `<clipPath id="${id}"><rect x="${left}" y="${top}" width="${width}" height="${height}"/></clipPath>`;
  const frame = `<rect x="${left}" y="${top}" width="${width}" height="${height}" fill="none" stroke="#d0d7de"/>`;
  const box = (cx, cy, hx, hy, fill, opacity = 1) => `<rect x="${X(cx - hx)}" y="${Y(cy + hy)}" width="${2 * hx * k}" height="${2 * hy * k}" fill="${fill}" fill-opacity="${opacity}"/>`;
  const capsule = (cx, cy, fill, opacity = 0.85) => `<rect x="${X(cx - RADIUS)}" y="${Y(cy + HALF_TALL)}" width="${2 * RADIUS * k}" height="${2 * HALF_TALL * k}" rx="${RADIUS * k}" fill="${fill}" fill-opacity="${opacity}"/>`;
  const line = (pts, stroke, w = 2.5, dash = '') => `<polyline points="${pts.map(([a, b]) => `${X(a).toFixed(1)},${Y(b).toFixed(1)}`).join(' ')}" fill="none" stroke="${stroke}" stroke-width="${w}" stroke-linejoin="round" ${dash ? `stroke-dasharray="${dash}"` : ''}/>`;
  const wrap = (body) => `${clip}<g clip-path="url(#${id})">${body}</g>${frame}`;
  return { X, Y, k, box, capsule, line, wrap };
}

function chart(x0, x1, y0, y1, left, top, width, height, xs, ys, xLabel, yLabel) {
  const X = (x) => left + ((x - x0) / (x1 - x0)) * width, Y = (y) => top + height - ((y - y0) / (y1 - y0)) * height;
  const grid = ys.map((y) => `<line x1="${left}" x2="${left + width}" y1="${Y(y)}" y2="${Y(y)}" stroke="${GRID}"/>${text(left - 8, Y(y) + 5, y, MUTED, 14, 'end')}`).join('')
    + xs.map((x) => `<line x1="${X(x)}" x2="${X(x)}" y1="${top}" y2="${top + height}" stroke="${GRID}"/>${text(X(x), top + height + 20, x, MUTED, 14, 'middle')}`).join('');
  const axes = `<rect x="${left}" y="${top}" width="${width}" height="${height}" fill="none" stroke="#d0d7de"/>${text(left + width / 2, top + height + 42, xLabel, MUTED, 15, 'middle')}${text(left, top - 10, yLabel, MUTED, 15)}`;
  const line = (pts, stroke, w = 2.5, dash = '') => `<polyline points="${pts.map(([a, b]) => `${X(a).toFixed(1)},${Y(Math.max(y0, Math.min(y1, b))).toFixed(1)}`).join(' ')}" fill="none" stroke="${stroke}" stroke-width="${w}" stroke-linejoin="round" ${dash ? `stroke-dasharray="${dash}"` : ''}/>`;
  return { X, Y, grid: grid + axes, line };
}
const legend = (x, y, items) => items.map(([col, s], i) => `<rect x="${x}" y="${y + i * 26 - 8}" width="22" height="6" fill="${col}"/>${text(x + 30, y + i * 26, s)}`).join('');
const airborne = (rs) => rs.findIndex((r, k) => k >= 1 && !r.g);
const lowest = (r) => r.p[1] - HALF_TALL;
const sec = (k) => (k / 120).toFixed(2);

function film(left, top, width, height, sc, steps, color, id, range) {
  const n = steps.length, cw = width / n;
  return steps.map((k, i) => {
    const v = view(...range, left + i * cw + 6, top, cw - 12, height, `${id}${i}`);
    const r = sc.rider[k];
    return v.wrap(v.line(sc.rider.slice(0, k + 1).map((q) => [q.p[0], q.p[1]]), color, 1.5, '5 4') + v.box(sc.lift[k][0], sc.lift[k][1], 2, 0.1, PLATE) + v.capsule(r.p[0], r.p[1], color))
      + text(left + i * cw + 16, top + 22, `step ${k} (t ${sec(k)} s): x ${r.p[0].toFixed(2)} m, ${r.g ? 'grounded' : 'airborne'}`, r.g ? INK : FAIL, 14);
  }).join('');
}

function carry() {
  const c = S.carry, s = c.shipped, n = c.noCarry, last = s.rider.length - 1;
  const k = airborne(n.rider);
  const H = 640;
  const R = [-3, 9, -3, 2.6];
  const body = text(24, 34, 'shipped: standing with no input on a 4 × 4 m platform (gold) moving +x at 2 m/s, side view', INK, 17) + film(20, 50, W - 40, 250, s, [0, 120, 240, last], BLUE, 'c1', R)
    + text(24, 344, 'planted platform_no_carry: the platform slides out from under it', INK, 17) + film(20, 360, W - 40, 250, n, [0, k - 1, k + 30, last], FAIL, 'c2', R);
  png('ac1-carry', page(H, body, [
    `AC1 (120 Hz, 360 steps): the carried body ends at x ${s.rider[last].p[0].toFixed(4)} m (6.00 within 1 cm) and reads grounded at all ${last + 1} states (airborne steps: ${s.rider.filter((r, j) => j >= 1 && !r.g).length})`,
    `planted platform_no_carry: it stays at x ${n.rider[k].p[0].toFixed(4)} while the platform's back edge passes; it first reads airborne at step ${k} (platform x ${n.lift[k][0].toFixed(3)}) and falls`,
    'Drawn from the deep-physics bakes of the blind suite\'s own scene (tests/acceptance/924/ac1-carry.test.ts); dashes trace the body\'s path so far.',
  ]), H);
}

function rise() {
  const c = S.rise, s = c.shipped, l = c.late, last = s.rider.length - 1;
  const gap = (sc) => sc.rider.map((r, k) => [k, (lowest(r) - (sc.lift[k][1] + 0.1 + 0.01)) * 1000]);
  const H = 570;
  const steps = [0, 120, last];
  const ghosts = steps.map((k, i) => { const v = view(-2.3, 2.3, -0.4, 4.2, 20 + i * 180, 60, 170, 460, `r${i}`); return v.wrap(v.box(s.lift[k][0], s.lift[k][1], 2, 0.1, PLATE) + v.capsule(s.rider[k].p[0], s.rider[k].p[1], BLUE)) + text(28 + i * 180, 84, `t ${sec(k)} s`, INK, 14); }).join('');
  const ch = chart(0, last, -10, 2, 640, 80, 820, 420, [0, 60, 120, 180, 240], [-10, -8, -6, -4, -2, 0, 2], 'step (120 Hz)', 'lowest point − (platform top + 0.01 m offset), mm');
  const gl = gap(l), deepest = Math.min(...gl.slice(1).map(([, g]) => g));
  const first = gl.findIndex(([k, g]) => k >= 1 && g < -1);
  const body = ghosts + text(24, 40, 'shipped: rising at 1 m/s for 2 s, side view', INK, 17)
    + ch.grid + ch.line([[0, -1], [last, -1]], MUTED, 1.5, '5 5') + text(ch.X(last) - 6, ch.Y(-1) - 6, '−1 mm line', MUTED, 14, 'end')
    + ch.line(gap(s), BLUE, 3) + ch.line(gl, FAIL, 3)
    + legend(ch.X(30), ch.Y(-4), [[BLUE, 'shipped: carried before its own move'], [FAIL, 'planted platform_carry_after_move']]);
  png('ac2-rise', page(H + 30, body, [
    `AC2: shipped, the lowest point never lies below the platform's top plus its offset (its lowest gap is ${Math.abs(Math.min(...gap(s).slice(1).map(([, g]) => g))).toFixed(3)} mm) and it reads grounded at every step`,
    `planted platform_carry_after_move: first more than 1 mm inside at step ${first}, deepest ${(-deepest).toFixed(2)} mm, one step's rise (1 m/s ÷ 120 Hz = 8.33 mm)`,
    'Drawn from the deep-physics bakes of tests/acceptance/924/ac2-rise.test.ts\'s scene.',
  ]), H + 30);
}

function leave() {
  const L = S.leave, T = 60;
  const rel = (f) => f.rider.slice(T, f.land + 1).map((r, j) => [r.p[0] - f.lift[T + j][0] - (f.rider[T].p[0] - f.lift[T][0]), lowest(r) - lowest(f.rider[T])]);
  const behind = (f) => -((f.rider[f.land].p[0] - f.lift[f.land][0]) - (f.rider[T].p[0] - f.lift[T][0]));
  const a = chart(-2.4, 0.6, -0.2, 1.6, 90, 80, 560, 440, [-2, -1.5, -1, -0.5, 0, 0.5], [0, 0.5, 1, 1.5], 'x in the platform\'s frame from take-off, m', 'height of the lowest point above take-off, m');
  const plate = a.line([[-2.4, 0], [0.6, 0]], PLATE, 6);
  const left = plate + a.grid + a.line(rel(L.addVelocity), BLUE, 3) + a.line(rel(L.keep), VIOLET, 3) + a.line(rel(L.addsOnce), FAIL, 2.5, '7 5')
    + text(a.X(0) + 8, a.Y(0.6), 'add_velocity: straight up and down', BLUE, 14) + text(a.X(0) + 8, a.Y(0.6) + 18, 'in the platform\'s frame', BLUE, 14)
    + legend(110, 120, [[BLUE, `add_velocity: lands ${behind(L.addVelocity).toFixed(4)} m behind`], [VIOLET, `keep: lands ${behind(L.keep).toFixed(4)} m behind`], [FAIL, `planted adds once: ${behind(L.addsOnce).toFixed(4)} m behind`]])
    + text(90, 34, 'off a platform moving +x at 2 m/s, a 1 m jump at step 60', INK, 17);
  const rise = (f) => f.rider.slice(T, f.land + 1).map((r, j) => [j, lowest(r) - lowest(f.rider[T])]);
  const n = Math.max(L.addUpward.land, L.keepUp.land) - T;
  const b = chart(0, n, -0.2, 2.2, 820, 80, 620, 440, [0, 40, 80, 120, 160].filter((x) => x <= n), [0, 0.5, 1, 1.5], 'steps after take-off (120 Hz)', 'lowest point above take-off, m');
  const peak = (f, col) => { const p = rise(f), m = p.reduce((x, y) => (y[1] > x[1] ? y : x)); return `<circle cx="${b.X(m[0])}" cy="${b.Y(m[1])}" r="5" fill="${col}"/>${text(b.X(m[0]) + 8, b.Y(m[1]) - 8, `peak ${f.peak.toFixed(4)} m`, col, 15)}`; };
  const deck = (f) => f.lift.slice(T, f.land + 1).map((l, j) => [j, l[1] - f.lift[T][1]]);
  const right = b.line(deck(L.addUpward), PLATE, 5) + b.grid + b.line(rise(L.addUpward), BLUE, 3) + b.line(rise(L.keepUp), VIOLET, 3) + peak(L.addUpward, BLUE) + peak(L.keepUp, VIOLET)
    + legend(b.X(3), b.Y(2.05), [[BLUE, 'add_upward'], [VIOLET, 'keep'], [PLATE, 'the platform\'s top, rising 1 m/s']]) + text(820, 34, 'off a platform rising at 1 m/s, a 1 m jump at step 60', INK, 17);
  png('ac3-leave', page(600, left + right, [
    `AC3: add_velocity lands ${behind(L.addVelocity).toFixed(4)} m from its take-off point in the platform's frame (0 within 1 cm); keep lands ${behind(L.keep).toFixed(4)} m behind (1.83 within 2 cm)`,
    `rising: add_upward peaks ${L.addUpward.peak} m (1.5252 within 1 mm), keep ${L.keepUp.peak} m (1.0185 within 1 mm); planted platform_leave_adds_once lands ${behind(L.addsOnce).toFixed(4)} m behind and fails`,
    'Drawn from the deep-physics bakes of tests/acceptance/924/ac3-leave.test.ts\'s scenes; each line runs from take-off to landing.',
  ]), 600);
}

function course() {
  const C = S.course, s = C.shipped, d = C.dropped, n = s.rider.length - 1;
  const ch = chart(0, n, -2, 16, 90, 50, 1340, 440, [0, 200, 400, 600, 800, 1000, 1200], [-2, 0, 2, 4, 6, 8, 10, 12, 14, 16], 'step (120 Hz)', 'x, m');
  const band = (pos, col) => `<polygon points="${[...pos.map((p, k) => [k, p[0] + 2]), ...pos.map((p, k) => [k, p[0] - 2]).reverse()].map(([k, x]) => `${ch.X(k).toFixed(1)},${ch.Y(x).toFixed(1)}`).join(' ')}" fill="${col}" fill-opacity="0.18"/>`;
  const seg = (on, col) => s.rider.map((r, k) => (r.on === on ? [k, r.p[0]] : null)).reduce((acc, p) => { if (p) acc[acc.length - 1].push(p); else if (acc[acc.length - 1].length) acc.push([]); return acc; }, [[]]).filter((x) => x.length > 1).map((x) => ch.line(x, col, 3.5)).join('');
  const ticks = s.checkpoints.map((c) => `<line x1="${ch.X(c)}" x2="${ch.X(c)}" y1="${ch.Y(-2)}" y2="${ch.Y(-1.2)}" stroke="${INK}" stroke-width="2"/>`).join('');
  const body = band(s.lift, BLUE) + band(s.ferry, VIOLET) + ch.grid + ch.line(s.rider.map((r, k) => [k, r.p[0]]), MUTED, 1.5, '4 4') + seg('lift', BLUE) + seg('ferry', VIOLET) + ticks
    + `<line x1="${ch.X(300)}" x2="${ch.X(300)}" y1="${ch.Y(16)}" y2="${ch.Y(-2)}" stroke="${FAIL}" stroke-dasharray="4 4"/>${text(ch.X(300) + 6, ch.Y(15), 'jump, step 300', FAIL, 14)}`
    + legend(ch.X(620), ch.Y(4.6), [[BLUE, 'lift (x ± 2 m) and the body while it stands on the lift'], [VIOLET, 'ferry (x ± 2 m) and the body while it stands on the ferry'], [MUTED, 'the body, airborne or on neither'], [INK, 'checkpoints (ticks at the bottom)']]);
  const lands = s.rider.findIndex((r, k) => k > 300 && r.g && r.on === 'ferry');
  png('ac4-course', page(560, body, [
    `AC4: the 1,200-step course rides the lift, jumps at step 300 and lands on the moving ferry at step ${lands}; ${s.checkpoints.length} checkpoints, every 60 steps from ${s.checkpoints[0]} to ${s.checkpoints.at(-1)}`,
    `seeking from each checkpoint, mid-ride ones included, gives the straight run's states and step hashes: ${s.failures.length ? s.failures.join('; ') : 'no difference'}`,
    `planted checkpoint_drops_stands_on: ${d.failures[0] ?? 'no failure'}`,
  ]), 560);
}

function turn() {
  const T = S.turn, s = T.shipped, t = T.tangential, n = s.rider.length - 1;
  const v = view(-2.9, 2.9, -2.9, 2.9, 30, 20, 640, 640, 't1');
  const top = (x, z) => [x, -z];
  const disk = `<circle cx="${v.X(0)}" cy="${v.Y(0)}" r="${2.5 * v.k}" fill="${PLATE}" fill-opacity="0.25" stroke="${PLATE}" stroke-width="2"/><circle cx="${v.X(0)}" cy="${v.Y(0)}" r="${1.5 * v.k}" fill="none" stroke="${MUTED}" stroke-dasharray="4 4"/>`;
  const path = (sc, col) => v.line(sc.rider.map((r) => top(r.p[0], r.p[2])), col, 3);
  const heads = s.rider.filter((_, k) => k % 40 === 0).map((r) => {
    const [x, y] = top(r.p[0], r.p[2]), a = (r.yaw * Math.PI) / 180, dx = Math.sin(a) * 0.45, dz = Math.cos(a) * 0.45;
    const [ex, ey] = top(r.p[0] + dx, r.p[2] + dz);
    return `<circle cx="${v.X(x)}" cy="${v.Y(y)}" r="5" fill="${BLUE}"/><line x1="${v.X(x)}" y1="${v.Y(y)}" x2="${v.X(ex)}" y2="${v.Y(ey)}" stroke="${BLUE}" stroke-width="3" marker-end="url(#arrow)"/>`;
  }).join('');
  const marker = `<defs><marker id="arrow" markerWidth="4" markerHeight="4" refX="2" refY="2" orient="auto"><path d="M0,0 L4,2 L0,4 z" fill="${BLUE}"/></marker></defs>`;
  const across = (r) => Math.hypot(r.p[0], r.p[2]);
  const ch = chart(0, n, 1.44, 1.58, 780, 50, 660, 520, [0, 120, 240, 360, 480], [1.44, 1.47, 1.49, 1.5, 1.51, 1.53, 1.56], 'step (120 Hz)', 'distance from the axis, m');
  const off = t.rider.findIndex((r, k) => k >= 1 && Math.abs(across(r) - 1.5) > 0.01);
  const right = ch.grid + ch.line([[0, 1.51], [n, 1.51]], MUTED, 1.5, '5 5') + ch.line([[0, 1.49], [n, 1.49]], MUTED, 1.5, '5 5')
    + ch.line(s.rider.map((r, k) => [k, across(r)]), BLUE, 3) + ch.line(t.rider.map((r, k) => [k, across(r)]), FAIL, 3)
    + `<circle cx="${ch.X(off)}" cy="${ch.Y(across(t.rider[off]))}" r="6" fill="${FAIL}"/>${text(ch.X(off) + 10, ch.Y(across(t.rider[off])) + 18, `step ${off}: ${across(t.rider[off]).toFixed(4)} m`, FAIL, 15)}`
    + legend(800, 90, [[BLUE, 'shipped: carried by the composed pose'], [FAIL, 'planted platform_carry_by_tangential_velocity'], [MUTED, '1.5 m ± 1 cm']]);
  const end = s.rider[n], start = s.rider[0];
  png('ac7-turn', page(700, marker + v.wrap(disk + path(t, FAIL) + path(s, BLUE) + heads) + text(40, 44, 'top-down: a disk turning 90°/s about up, one turn', INK, 17) + right, [
    `AC7: 1.5 m out on the turning disk, its distance from the axis stays in [${Math.min(...s.rider.map(across)).toFixed(4)}, ${Math.max(...s.rider.map(across)).toFixed(4)}] m; it ends ${(Math.hypot(end.p[0] - start.p[0], end.p[2] - start.p[2]) * 100).toFixed(3)} cm from where it started`,
    `its heading (arrows, every 40 steps) turns with the disk: yaw ${start.yaw.toFixed(2)}° at the start, ${s.rider[n / 2].yaw.toFixed(2)}° after half a turn, ${end.yaw.toFixed(2)}° at the end`,
    `planted tangential carry: first more than 1 cm off at step ${off} and ${across(t.rider[n]).toFixed(4)} m out after the turn (1.5630 within 1 mm)`,
  ]), 700);
}

const liftX = (k) => {
  const { NEAR_X, TRAVEL, DOCK, CROSS, CYCLE } = PIT, m = k % CYCLE;
  if (m < DOCK) return NEAR_X + TRAVEL;
  if (m < DOCK + CROSS) return NEAR_X + TRAVEL - (TRAVEL / CROSS) * (m - DOCK);
  if (m < 2 * DOCK + CROSS) return NEAR_X;
  return NEAR_X + (TRAVEL / CROSS) * (m - 2 * DOCK - CROSS);
};
const nearDocked = (k) => { const m = k % PIT.CYCLE; return m >= PIT.DOCK + PIT.CROSS && m < 2 * PIT.DOCK + PIT.CROSS; };

function pitScene(v) {
  const slab = (x0, x1, y0, y1) => v.box((x0 + x1) / 2, (y0 + y1) / 2, (x1 - x0) / 2, (y1 - y0) / 2, SOLID);
  const far = PIT.FAR;
  return slab(0, PIT.EDGE_A, -0.2, 0) + slab(PIT.EDGE_A, PIT.EDGE_B, -PIT.DEPTH - 0.2, -PIT.DEPTH) + slab(PIT.EDGE_B, 18, -0.2, 0)
    + `<rect x="${v.X(far.min[0])}" y="${v.Y(far.max[1])}" width="${(far.max[0] - far.min[0]) * v.k}" height="${(far.max[1] - far.min[1]) * v.k}" fill="${PASS}" fill-opacity="0.12" stroke="${PASS}"/>`
    + text(v.X(16), v.Y(far.max[1]) - 8, 'goal far', PASS, 15, 'middle');
}

function pit() {
  const P = S.pit, Q = S.pitPlanted, r0 = P.runs[0], q0 = Q.runs[0];
  const v = view(-0.5, 18.5, -4.6, 2.4, 20, 20, W - 40, 370, 'p1');
  const nodes = [S.graph.start, S.graph.far].map((c, i) => `<circle cx="${v.X(c[0])}" cy="${v.Y(c[1])}" r="6" fill="${INK}"/>${text(v.X(c[0]), v.Y(c[1]) + 22, i ? 'far end node' : 'near end node', INK, 14, 'middle')}`).join('');
  const lifts = [0, 360, 600].map((k, i) => v.box(liftX(k), -0.1, PIT.HALF, 0.1, PLATE, 0.35 + 0.3 * i)).join('');
  const top = v.wrap(pitScene(v) + lifts + v.line(q0.pos.map((p) => [p[0], p[1]]), FAIL, 2.5, '7 5') + v.line(r0.pos.map((p) => [p[0], p[1]]), BLUE, 3) + nodes)
    + text(34, 44, 'side view: the 6 m pit, the lift shuttling between the docks (lift drawn docked near, crossing, docked far)', INK, 17);
  const n = r0.pos.length - 1;
  const ch = chart(0, n, -1, 18, 90, 450, 1340, 300, [0, 120, 240, 360, 480, 600, 720, 840, 960, 1080, 1200].filter((x) => x <= n), [0, 6, 12, 18], 'step (60 Hz)', 'x, m');
  const docks = [];
  for (let k = 0; k <= n; k++) if (nearDocked(k) && !nearDocked(k - 1)) { let e = k; while (e + 1 <= n && nearDocked(e + 1)) e++; docks.push(`<rect x="${ch.X(k)}" y="${ch.Y(18)}" width="${ch.X(e) - ch.X(k)}" height="${ch.Y(-1) - ch.Y(18)}" fill="${PASS}" fill-opacity="0.1"/>`); }
  const liftLine = ch.line(Array.from({ length: n + 1 }, (_, k) => [k, liftX(k)]), PLATE, 3);
  const bottom = docks.join('') + ch.grid + liftLine + ch.line(q0.pos.map((p, k) => [k, p[0]]), FAIL, 2.5, '7 5') + ch.line(r0.pos.map((p, k) => [k, p[0]]), BLUE, 3)
    + `<line x1="${ch.X(r0.board)}" x2="${ch.X(r0.board)}" y1="${ch.Y(18)}" y2="${ch.Y(-1)}" stroke="${BLUE}" stroke-dasharray="4 4"/>${text(ch.X(r0.board) + 6, ch.Y(16.5), `boards at step ${r0.board}`, BLUE, 14)}`
    + legend(ch.X(840), ch.Y(5), [[BLUE, `walker, run 0 (seed ${r0.seed})`], [FAIL, 'planted walker-boards-closed-ride'], [PLATE, 'lift x'], [PASS, 'near dock: ride link open']]);
  const boards = P.runs.filter((r) => r.boardDocked).length, reached = P.runs.filter((r) => r.reached >= 0).length;
  png('ac5-pit', page(800, top + bottom, [
    `AC5: nav.graph@${S.graph.version} holds two ride links naming the lift (${S.graph.rides.map((l) => `${l[0]}→${l[1]}`).join(', ')}); playtest ${P.result.outcome.toUpperCase()} over ${P.result.testsRun} seeded runs`,
    `every run waits on the near node while the link is closed and boards while the lift is docked near (${boards}/${P.runs.length}), never falls (lowest ${Math.min(...P.runs.map((r) => r.lowest)).toFixed(2)} m), reaches far (${reached}/${P.runs.length}, run 0 at step ${r0.reached})`,
    `planted walker-boards-closed-ride: steps off at step ${q0.board} while the link is closed, falls to ${q0.lowest.toFixed(2)} m; playtest ${Q.result.outcome.toUpperCase()}: stuck in both runs (last moved at step ${(/last moved at step (\d+)/.exec(Q.result.failures[0] ?? '') ?? [])[1]}), goal missed`,
  ]), 800);
}

function reach() {
  const R = S.reach;
  const ch = chart(300, 560, 0, 3, 120, 60, 1300, 300, [300, 360, 400, 480, 500, 560], [], 'step (60 Hz)', '');
  const open = `<rect x="${ch.X(360)}" y="${ch.Y(3)}" width="${ch.X(480) - ch.X(360)}" height="${ch.Y(0) - ch.Y(3)}" fill="${PASS}" fill-opacity="0.12"/>${text(ch.X(420), ch.Y(3) + 22, 'the piece\'s overlay opens the ride link (steps 360 to 480)', PASS, 15, 'middle')}`;
  const row = (y, label, res) => text(ch.X(300) + 8, ch.Y(y) + 5, label, INK, 16) + res.pairs.map((p) => `<circle cx="${ch.X(p.step)}" cy="${ch.Y(y)}" r="11" fill="${p.reachable ? PASS : FAIL}"/>${text(ch.X(p.step) + 18, ch.Y(y) + 5, p.reachable ? 'reachable' : 'unreachable', p.reachable ? PASS : FAIL, 15)}`).join('');
  const body = ch.grid + open + row(1.9, 'kinds walk, jump, drop, ride', R.withRide) + row(0.9, 'kinds walk, jump, drop', R.withoutRide);
  png('ac6-reach', page(420, body, [
    `AC6: nav.reach from the start to the goal past the pit, with ride: verdict ${R.withRide.verdict}, reachable at step 400 (open), failure at step ${R.withRide.failures.map((f) => f.step).join(', ')} (closed)`,
    `without ride: verdict ${R.withoutRide.verdict}, failures at steps ${R.withoutRide.failures.map((f) => `${f.step} (nearest node ${f.nearest})`).join(', ')}`,
    'Drawn from the deep-physics nav.reach calls of tests/acceptance/924/ac6-reach.test.ts.',
  ]), 420);
}

function video() {
  const frames = `${outDir}/frames`;
  rmSync(frames, { recursive: true, force: true });
  mkdirSync(frames, { recursive: true });
  const made = [];
  const add = (svg, h) => { const name = `f${String(made.length).padStart(4, '0')}`; writeFileSync(`${frames}/${name}.svg`, svg); made.push([name, h]); };
  const C = S.carry;
  for (let k = 0; k < C.shipped.rider.length; k += 3) {
    const one = (sc, col, top, id, title) => { const v = view(-3, 10, -3, 2.6, 20, top, W - 40, 290, id); return v.wrap(v.box(sc.lift[k][0], sc.lift[k][1], 2, 0.1, PLATE) + v.capsule(sc.rider[k].p[0], sc.rider[k].p[1], col) + v.line(sc.rider.slice(0, k + 1).map((r) => [r.p[0], r.p[1]]), col, 2, '6 4')) + text(30, top + 24, title, INK, 17); };
    add(page(640, one(C.shipped, BLUE, 20, 'a', 'shipped: carried with the platform') + one(C.noCarry, FAIL, 330, 'b', 'planted platform_no_carry'), [`AC1: a platform moving +x at 2 m/s, step ${k} (t ${sec(k)} s)`, `carried x ${C.shipped.rider[k].p[0].toFixed(3)} m, grounded ${C.shipped.rider[k].g}; planted x ${C.noCarry.rider[k].p[0].toFixed(3)} m, grounded ${C.noCarry.rider[k].g}`]), 640);
  }
  const T = S.turn;
  for (let k = 0; k < T.shipped.rider.length; k += 4) {
    const v = view(-2.9, 2.9, -2.9, 2.9, 430, 20, 640, 640, 'd');
    const mark = text(450, 50, 'gold spoke: a line fixed on the disk', MUTED, 15);
    const r = T.shipped.rider[k], q = T.tangential.rider[k], a = T.shipped.disk[k] * Math.PI / 180;
    const spoke = `<line x1="${v.X(0)}" y1="${v.Y(0)}" x2="${v.X(2.5 * Math.cos(a))}" y2="${v.Y(2.5 * Math.sin(a))}" stroke="${PLATE}" stroke-width="4"/>`;
    const disk = `<circle cx="${v.X(0)}" cy="${v.Y(0)}" r="${2.5 * v.k}" fill="${PLATE}" fill-opacity="0.25" stroke="${PLATE}" stroke-width="2"/>${spoke}`;
    const ya = (r.yaw * Math.PI) / 180;
    const dot = (p, col) => `<circle cx="${v.X(p.p[0])}" cy="${v.Y(-p.p[2])}" r="${RADIUS * v.k}" fill="${col}" fill-opacity="0.85"/>`;
    const head = `<line x1="${v.X(r.p[0])}" y1="${v.Y(-r.p[2])}" x2="${v.X(r.p[0] + 0.6 * Math.sin(ya))}" y2="${v.Y(-(r.p[2] + 0.6 * Math.cos(ya)))}" stroke="${INK}" stroke-width="4"/>`;
    add(page(700, mark + v.wrap(disk + v.line(T.tangential.rider.slice(0, k + 1).map((x) => [x.p[0], -x.p[2]]), FAIL, 2, '6 4') + dot(q, FAIL) + dot(r, BLUE) + head), [`AC7: a disk turning 90°/s, top-down, step ${k} (t ${sec(k)} s)`, `blue (shipped) ${Math.hypot(r.p[0], r.p[2]).toFixed(4)} m from the axis, heading ${r.yaw.toFixed(1)}°; red (planted tangential carry) ${Math.hypot(q.p[0], q.p[2]).toFixed(4)} m`]), 700);
  }
  const r0 = S.pit.runs[0], q0 = S.pitPlanted.runs[0];
  const endAt = Math.min(r0.reached + 60, r0.pos.length);
  for (let k = 0; k < endAt; k += 4) {
    const v = view(-0.5, 18.5, -4.6, 2.4, 20, 60, W - 40, 560, 'p');
    const p = r0.pos[k], q = q0.pos[Math.min(k, q0.pos.length - 1)];
    const unit = (u, col) => `<rect x="${v.X(u[0] - RADIUS)}" y="${v.Y(u[1] + 1.8)}" width="${2 * RADIUS * v.k}" height="${1.8 * v.k}" rx="${RADIUS * v.k}" fill="${col}" fill-opacity="0.85"/>`;
    const state = nearDocked(k) ? 'open (lift docked near)' : 'closed';
    add(page(640, v.wrap(pitScene(v) + v.box(liftX(k), -0.1, PIT.HALF, 0.1, PLATE) + unit(q, FAIL) + unit(p, BLUE)) + text(30, 40, `ride link ${state}`, nearDocked(k) ? PASS : FAIL, 20), [`AC5: the walker (blue, run 0) at the pit, step ${k} (t ${(k / 60).toFixed(2)} s); the planted twin (red) steps on while the link is closed`, `it waits on the near node, boards while the lift is docked near, rides and walks on to the goal (reached at step ${r0.reached})`]), 640);
  }
  const size = 2 * W;
  for (let i = 0; i < made.length; i += 60) execFileSync('qlmanage', ['-t', '-s', String(size), '-o', frames, ...made.slice(i, i + 60).map(([f]) => `${frames}/${f}.svg`)], { stdio: 'ignore' });
  for (const [f, h] of made) {
    const f2 = size / Math.max(W, h + STRIP);
    execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', `${frames}/${f}.svg.png`, '-vf', `crop=${Math.round(f2 * W)}:${Math.round(f2 * (h + STRIP))}:0:0,scale=1500:900:force_original_aspect_ratio=decrease,pad=1500:900:(ow-iw)/2:0:white`, `${frames}/${f}.png`]);
  }
  execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-framerate', '30', '-i', `${frames}/f%04d.png`, '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-crf', '28', '-f', 'mp4', `${outDir}/platforms.mp4.part`]);
  renameSync(`${outDir}/platforms.mp4.part`, `${outDir}/platforms.mp4`);
  rmSync(frames, { recursive: true, force: true });
}

carry();
rise();
leave();
course();
turn();
pit();
reach();
video();
console.log('ac1-carry ac2-rise ac3-leave ac4-course ac5-pit ac6-reach ac7-turn platforms.mp4');
