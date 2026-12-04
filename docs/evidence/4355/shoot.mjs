import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { inflateSync } from 'node:zlib';

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = join(HERE, '..', '..', '..');
const bin = (name) => join(process.env.CARGO_TARGET_DIR ?? join(REPO, 'target'), 'debug', name);
const [W, H, HZ, FPS, SECONDS] = [480, 360, 120, 30, 4];
const STEPS = SECONDS * HZ;
const FRAMES = SECONDS * FPS + 1;
const DEG = 180 / Math.PI;
const TENSOR = [0.055, 0.055, 0.1, -0.045, 0, 0];
const MOMENTS = [0.01, 0.1, 0.1];
const PLANK = [0.35, 0.15, 0.02];
const ARM = 0.1;
const ANGULAR_IMPULSE = 0.025;
const VIEW = { width: 1.6, label: [0, 0.5] };
const ROOM = { px: 1, size: 1.5, deg: 0.5 };
const sha = (b) => createHash('sha256').update(b).digest('hex');
const LOOK = { ...JSON.parse(readFileSync(join(REPO, 'docs', 'evidence', '182', 'look.json'), 'utf8')), id: 'look-4355-shoot' };

function lines(file, args, calls) {
  const r = spawnSync(file, args, { input: `${calls.map((c) => JSON.stringify(c)).join('\n')}\n`, encoding: 'utf8', maxBuffer: 1 << 30 });
  if (r.status !== 0) throw Error(`${file} ${args.join(' ')} exited ${r.status}: ${(r.stderr ?? '').slice(-2000)}`);
  return r.stdout.trim().split('\n').map((l) => JSON.parse(l));
}
function physics(calls, planted) {
  const replies = lines(bin('deep-physics'), planted ? ['--planted', planted] : [], calls);
  replies.forEach((r) => { if (!r.ok) throw Error(`deep-physics: ${JSON.stringify(r).slice(0, 800)}`); });
  return replies;
}
function ffmpeg(args) {
  const r = spawnSync('ffmpeg', ['-v', 'error', '-y', ...args], { encoding: 'utf8' });
  if (r.status !== 0) throw Error(`ffmpeg ${args.join(' ')}: ${(r.stderr ?? '').slice(-1500)}`);
}

function quatOfDeg([x, y, z]) {
  const h = [x, y, z].map((a) => a / DEG / 2);
  const [cx, cy, cz] = h.map(Math.cos), [sx, sy, sz] = h.map(Math.sin);
  return [sx * cy * cz - cx * sy * sz, cx * sy * cz + sx * cy * sz, cx * cy * sz - sx * sy * cz, cx * cy * cz + sx * sy * sz];
}
function times([ax, ay, az, aw], [bx, by, bz, bw]) {
  return [aw * bx + ax * bw + ay * bz - az * by, aw * by - ax * bz + ay * bw + az * bx, aw * bz + ax * by - ay * bx + az * bw, aw * bw - ax * bx - ay * by - az * bz];
}
function spin([x, y, z, w], v) {
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const t = cross([x, y, z], v).map((c) => 2 * c);
  const u = cross([x, y, z], t);
  return v.map((c, i) => c + w * t[i] + u[i]);
}
function euler([x, y, z, w]) {
  return [Math.atan2(2 * (w * x + y * z), 1 - 2 * (x * x + y * y)) * DEG, Math.asin(Math.max(-1, Math.min(1, 2 * (w * y - z * x)))) * DEG,
    Math.atan2(2 * (w * z + x * y), 1 - 2 * (y * y + z * z)) * DEG];
}
function turnBetween(a, b) {
  const dot = Math.abs(a.reduce((s, c, i) => s + c * b[i], 0));
  return 2 * Math.acos(Math.min(1, dot)) * DEG;
}
const turnOf = ([x, y]) => Math.atan2(y, x) * DEG;
const apart = (a, b) => 90 - ((((90 - a + b) % 180) + 180) % 180);

function world(body) {
  return {
    kind: 'physics.world@1', dimensions: 3, step_rate: HZ, substeps: 4, gravity: [0, 0, 0], seed: 4355, mode: 'dynamic',
    capacity: { bodies: 2, shapes: 2, joints: 0, contacts: 8, particles: 0 },
    backend: { name: 'rapier3d', version: '=0.36.1' },
    contact_materials: { m: { friction: 0.5, restitution: 0, density: 1000 } },
    shapes: { plank: { kind: 'box', half: PLANK } },
    bodies: { plank: { kind: 'dynamic', mass: 1, sleep: false, ...body } },
    inputs: { twist: { kind: 'poke', targets: ['plank'] } },
  };
}
const half = ANGULAR_IMPULSE / (2 * ARM);
const TRACK = [
  { step: 0, kind: 'poke', target: 'plank', data: { point: [0, 0, ARM], impulse: [0, -half, 0] } },
  { step: 0, kind: 'poke', target: 'plank', data: { point: [0, 0, -ARM], impulse: [0, half, 0] } },
];
const RUNS = [
  { name: 'tensor', inner: [0, 0, 45], label: 'six entries [0.055, 0.055, 0.1, -0.045, 0, 0]',
    world: world({ shapes: [{ shape: 'plank', contact_material: 'm', offset: { pos: [0, 0, 0], rot: [0, 0, 45] } }], pose: { pos: [0, 0, 0] }, inertia: TENSOR }) },
  { name: 'turned', inner: [0, 0, 0], label: 'three moments [0.01, 0.1, 0.1], body turned 45°',
    world: world({ shapes: [{ shape: 'plank', contact_material: 'm' }], pose: { pos: [0, 0, 0], rot: [0, 0, 45] }, inertia: MOMENTS }) },
];

function scene(name, { label, inner, axis, live, posed, w }) {
  const items = {};
  let order = 0;
  const add = (key, item) => { items[key] = { id: key, name: key, order: `a${String(order++).padStart(3, '0')}`, layer: 'main', ...item }; };
  const fill = (role) => ({ paint: { fill: { role } } });
  add('cam', { kind: 'camera@1', params: { projection: 'orthographic', position: [0, 0, 30], target: [0, 0, 0], view_width: VIEW.width, near: 0.1, far: 100 } });
  add('label', { kind: 'mark.text@1', params: { text: label, size: 13, ...fill('stone') }, at: { pos: [VIEW.label[0], VIEW.label[1], 6] } });
  add('axis', { kind: 'mark.box@1', params: { size: [1.5, 0.008, 0.008], ...fill('accent') }, at: { pos: [0, 0, -0.5], rot: [0, 0, turnOf(axis)] } });
  add('plank', { kind: 'mark.box@1', params: { size: [0.002, 0.002, 0.002], ...fill('ink') }, at: posed ?? { pos: [0, 0, 0], rot: [0, 0, 0] } });
  add('board', { kind: 'mark.box@1', parent: 'plank', params: { size: PLANK.map((h) => 2 * h), ...fill('sand') }, at: { pos: [0, 0, 0], rot: inner } });
  const doc = {
    format: 1, id: name, profile: 'scene', title: name, description: 'A body of issue 4355 as its bake left it.', size: [W, H], camera: 'cam',
    transport: { span: `${SECONDS + 1}s`, frame_rate: [FPS, 1] }, requires: { modules: { scene3d: '^1', ...(live ? { physics: '^1' } : {}) } },
    layers: { main: { writer: 'agent:shoot-4355', title: 'main', order: 'a0' } }, items,
  };
  if (live) doc.worlds = { lab: { ...w, outputs: { drawn: { from: 'plank', read: 'pose', to: 'items/plank/at' } } } };
  return doc;
}

function pixels(path) {
  const b = readFileSync(path);
  let [at, w, h, n] = [8, 0, 0, 0];
  const idat = [];
  while (at < b.length) {
    const len = b.readUInt32BE(at), name = b.toString('latin1', at + 4, at + 8), data = b.subarray(at + 8, at + 8 + len);
    if (name === 'IHDR') {
      [w, h, n] = [data.readUInt32BE(0), data.readUInt32BE(4), data[9] === 6 ? 4 : data[9] === 2 ? 3 : 0];
      if (data[8] !== 8 || !n || data[12] !== 0) throw Error(`${path}: a PNG form this reader doesn't take`);
    }
    if (name === 'IDAT') idat.push(data);
    at += 12 + len;
  }
  const raw = inflateSync(Buffer.concat(idat)), row = w * n, px = Buffer.alloc(row * h);
  for (let y = 0; y < h; y++) {
    const [f, src, dst] = [raw[y * (row + 1)], y * (row + 1) + 1, y * row];
    for (let i = 0; i < row; i++) {
      const a = i >= n ? px[dst + i - n] : 0, up = y ? px[dst + i - row] : 0, ul = y && i >= n ? px[dst + i - row - n] : 0;
      const [pa, pb, pc] = [Math.abs(up - ul), Math.abs(a - ul), Math.abs(a + up - 2 * ul)];
      const pred = [0, a, up, (a + up) >> 1, pa <= pb && pa <= pc ? a : pb <= pc ? up : ul][f];
      px[dst + i] = (raw[src + i] + pred) & 255;
    }
  }
  return { w, h, n, px };
}
const isSand = (r, g, b) => r - b > 50 && r > 90;
function hull(points) {
  const pts = [...points].sort((p, q) => p[0] - q[0] || p[1] - q[1]);
  const turn = (o, p, q) => (p[0] - o[0]) * (q[1] - o[1]) - (p[1] - o[1]) * (q[0] - o[0]);
  const halfHull = (list) => {
    const h = [];
    for (const p of list) {
      while (h.length >= 2 && turn(h.at(-2), h.at(-1), p) <= 0) h.pop();
      h.push(p);
    }
    return h.slice(0, -1);
  };
  return [...halfHull(pts), ...halfHull(pts.reverse())];
}
function rectangle(points) {
  const outline = hull(points);
  let [area, sx, sy, sxx, syy, sxy] = [0, 0, 0, 0, 0, 0];
  outline.forEach(([x0, y0], i) => {
    const [x1, y1] = outline[(i + 1) % outline.length];
    const c = x0 * y1 - x1 * y0;
    area += c / 2; sx += (x0 + x1) * c / 6; sy += (y0 + y1) * c / 6;
    sxx += (x0 * x0 + x0 * x1 + x1 * x1) * c / 12; syy += (y0 * y0 + y0 * y1 + y1 * y1) * c / 12;
    sxy += (x0 * y1 + 2 * x0 * y0 + 2 * x1 * y1 + x1 * y0) * c / 24;
  });
  const [mx, my] = [sx / area, sy / area];
  const along = 0.5 * Math.atan2(2 * (sxy / area - mx * my), sxx / area - mx * mx - (syy / area - my * my));
  const [ex, ey] = [Math.cos(along), Math.sin(along)];
  const reach = (of) => [Math.min(...outline.map(of)), Math.max(...outline.map(of))];
  const [u, v] = [reach(([x, y]) => x * ex + y * ey), reach(([x, y]) => y * ex - x * ey)];
  return { at: [mx, my], turn: along * DEG, long: u[1] - u[0], short: v[1] - v[0] };
}
function drawnPlank(path) {
  const img = pixels(path);
  const pts = [];
  for (let y = 0; y < img.h; y++) {
    let [first, last] = [-1, -1];
    for (let x = 0; x < img.w; x++) {
      const i = (y * img.w + x) * img.n;
      if (!isSand(img.px[i], img.px[i + 1], img.px[i + 2])) continue;
      if (first < 0) first = x;
      last = x;
    }
    if (first >= 0) pts.push([first + 0.5 - img.w / 2, img.h / 2 - y - 0.5], [last + 0.5 - img.w / 2, img.h / 2 - y - 0.5]);
  }
  return pts.length ? rectangle(pts) : null;
}
function wantPlank(state, inner) {
  const q = times(state.rot, quatOfDeg(inner));
  const scale = W / VIEW.width;
  const corners = [-1, 1].flatMap((x) => [-1, 1].flatMap((y) => [-1, 1].map((z) => spin(q, [x * PLANK[0], y * PLANK[1], z * PLANK[2]]))));
  return rectangle(corners.map((c) => [(c[0] + state.pos[0]) * scale, (c[1] + state.pos[1]) * scale]));
}
function offBy(drawn, want) {
  const off = { place: 0, turn: 0, size: 0 };
  drawn.forEach((d, k) => {
    const wnt = want(k);
    off.place = Math.max(off.place, Math.hypot(d.at[0] - wnt.at[0], d.at[1] - wnt.at[1]));
    if (wnt.long - wnt.short > 4) off.turn = Math.max(off.turn, Math.abs(apart(d.turn, wnt.turn)));
    off.size = Math.max(off.size, Math.abs(d.long - wnt.long), Math.abs(d.short - wnt.short));
  });
  return off;
}
const within = (off) => off.place <= ROOM.px && off.size <= ROOM.size && off.turn <= ROOM.deg;
const rounded = (o) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, typeof v === 'number' ? +v.toFixed(4) : v]));

const work = mkdtempSync(join(tmpdir(), 'deep-4355-shoot-'));
const written = [];
const save = (name, bytes) => {
  writeFileSync(join(HERE, name), bytes);
  written.push(`${name}  ${sha(bytes)}`);
};
const failures = [];
try {
  const bake = (w) => ({ call: 'bake', world: w, track: TRACK, steps: STEPS, frame_rate: `${HZ}/1`, read: ['plank'] });
  const [tensor, turned] = physics(RUNS.map((r) => bake(r.world)));
  const [planted] = physics([bake(RUNS[0].world)], 'inertia_off_diagonal_dropped');
  const states = { tensor: tensor.bodies.plank, turned: turned.bodies.plank, planted: planted.bodies.plank };
  const want = ANGULAR_IMPULSE * DEG;
  const det = TENSOR[0] * TENSOR[1] - TENSOR[3] * TENSOR[3];
  const worked = [want * TENSOR[1] / det, -want * TENSOR[3] / det, 0];
  const spinOf = (name) => states[name][1].angular;
  const readings = {
    'worked ω after the couple, deg/s': worked.map((x) => +x.toFixed(4)),
    ...Object.fromEntries(Object.keys(states).map((n) => [`${n}: ω after one step, deg/s`, spinOf(n).map((x) => +x.toFixed(4))])),
  };
  ['tensor', 'turned'].forEach((n) => spinOf(n).forEach((x, i) => {
    if (Math.abs(x - worked[i]) > 0.01 * Math.hypot(...worked)) failures.push(`${n}: ω after one step is ${spinOf(n)}, not ${worked} within 1%`);
  }));
  if (Math.abs(spinOf('planted')[1]) > 1e-9) failures.push(`planted: ω_y after one step is ${spinOf('planted')[1]}, not 0`);
  const boardTurn = (name, k) => times(states[name][k].rot, quatOfDeg(RUNS.find((r) => r.name === name)?.inner ?? [0, 0, 45]));
  const apartMost = (a, b) => Math.max(...states.tensor.map((_, k) => turnBetween(boardTurn(a, k), boardTurn(b, k))));
  readings['the board, tensor against turned: most apart over 4 s, deg'] = +apartMost('tensor', 'turned').toFixed(6);
  readings['the board, tensor against planted: most apart over 4 s, deg'] = +apartMost('tensor', 'planted').toFixed(2);
  if (readings['the board, tensor against turned: most apart over 4 s, deg'] > 0.1) failures.push('tensor and turned bodies part by more than 0.1°');

  const axisOf = (name) => spinOf(name).slice(0, 2);
  const docs = [
    ...RUNS.map((r) => ({ name: r.name, label: r.label, inner: r.inner, axis: axisOf(r.name), live: true, w: r.world, frames: FRAMES })),
    ...Array.from({ length: FRAMES }, (_, k) => {
      const s = states.planted[(k * HZ) / FPS];
      return { name: `planted-${String(k).padStart(4, '0')}`, label: 'planted: off-diagonal entries dropped', inner: [0, 0, 45], axis: axisOf('planted'), live: false, posed: { pos: s.pos, rot: euler(s.rot) }, frames: 1 };
    }),
  ];
  const calls = docs.map((d) => {
    const path = join(work, `${d.name}.json`);
    writeFileSync(path, JSON.stringify(scene(d.name, d)));
    return { call: 'view3d', look: LOOK, doc: path, size: [W, H], fps: FPS, from: 0, frames: d.frames, capture: 'every', targets: ['final'], ...(d.live ? { tracks: { lab: TRACK } } : {}) };
  });
  const [answer] = lines(bin('deep-gpu'), ['run'], [{ out: work, calls }]);
  if (!answer.ok) throw Error(`deep-gpu run: ${JSON.stringify(answer).slice(0, 2000)}`);
  const frames = { tensor: [], turned: [], planted: [] };
  docs.forEach((d, i) => {
    const got = answer.replies[i].frames?.map((f) => f.final);
    if (!got || got.length !== d.frames || got.some((h) => typeof h !== 'string')) throw Error(`${d.name}: ${JSON.stringify(answer.replies[i]).slice(0, 1200)}`);
    const run = d.live ? d.name : 'planted';
    got.forEach((hash) => frames[run].push(join(work, `${hash}.png`)));
  });
  for (const run of Object.keys(frames)) {
    mkdirSync(join(work, run));
    frames[run].forEach((p, k) => copyFileSync(p, join(work, run, `${String(k).padStart(4, '0')}.png`)));
  }
  const drawn = Object.fromEntries(Object.entries(frames).map(([run, paths]) => [run, paths.map((p, k) => {
    const d = drawnPlank(p);
    if (!d) throw Error(`${run} frame ${k}: no board drawn`);
    return d;
  })]));
  const innerOf = { tensor: [0, 0, 45], turned: [0, 0, 0], planted: [0, 0, 45] };
  const onBake = (run, bakeOf) => offBy(drawn[run], (k) => wantPlank(states[bakeOf][(k * HZ) / FPS], innerOf[bakeOf]));
  const checks = {};
  for (const run of Object.keys(frames)) {
    const off = onBake(run, run);
    checks[`${run} frames against its own bake, most (px, deg)`] = rounded(off);
    if (!within(off)) failures.push(`${run}: a frame is off its bake: ${JSON.stringify(rounded(off))}`);
  }
  const wrong = { 'tensor frames against the turned bake': onBake('tensor', 'turned'), 'tensor frames against the planted bake': onBake('tensor', 'planted'), 'planted frames against the tensor bake': onBake('planted', 'tensor') };
  for (const [name, off] of Object.entries(wrong)) checks[`${name}, most (px, deg)`] = rounded(off);
  if (!within(wrong['tensor frames against the turned bake'])) failures.push('the tensor frames read off the turned bake');
  for (const name of ['tensor frames against the planted bake', 'planted frames against the tensor bake']) if (within(wrong[name])) failures.push(`${name}: the check read the frames as on it`);

  const grid = (cols, n) => Array.from({ length: n }, (_, i) => `${(i % cols) * W}_${Math.floor(i / cols) * H}`).join('|');
  const order = ['tensor', 'turned', 'planted'];
  const at = [0, 1, 2, 4].map((s) => s * FPS);
  const sheet = at.flatMap((k) => order.map((run) => frames[run][k]));
  ffmpeg([...sheet.flatMap((p) => ['-i', p]), '-filter_complex', `xstack=inputs=${sheet.length}:layout=${grid(3, sheet.length)}`, '-frames:v', '1', join(work, 'stills.png')]);
  save('stills.png', readFileSync(join(work, 'stills.png')));
  const inputs = order.flatMap((run) => ['-framerate', String(FPS), '-i', join(work, run, '%04d.png')]);
  ffmpeg([...inputs, '-filter_complex', `xstack=inputs=3:layout=${grid(3, 3)}`, '-plays', '0', '-f', 'apng', join(work, 'tilted.apng')]);
  save('tilted.apng', readFileSync(join(work, 'tilted.apng')));
  if (process.env.SHOOT_MP4) ffmpeg([...inputs, '-filter_complex', `xstack=inputs=3:layout=${grid(3, 3)}`, '-pix_fmt', 'yuv420p', '-c:v', 'libx264', '-crf', '18', process.env.SHOOT_MP4]);
  const read = { room: ROOM, readings, checks, failures };
  save('check.json', `${JSON.stringify(read, null, 1)}\n`);
  console.log(JSON.stringify(read, null, 1));
} finally {
  rmSync(work, { recursive: true, force: true });
}
for (const line of written) console.log(line);
if (failures.length) {
  console.error(`FAIL shoot: ${failures.join('; ')}`);
  process.exit(1);
}
console.log('PASS shoot: every frame is on its bake, the tensor and turned bodies move as one, and the planted program reads off them');
