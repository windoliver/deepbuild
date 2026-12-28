import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { inflateSync } from 'node:zlib';
import { importUrdf } from '../../../packages/jobs/import/urdf/urdf.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = join(HERE, '..', '..', '..');
const TARGETS = { base: process.env.BASE_TARGET_DIR, change: process.env.CARGO_TARGET_DIR ?? join(REPO, 'target') };
if (!TARGETS.base) throw Error('BASE_TARGET_DIR names the target folder of a build at the merge base');
const bin = (side, name) => join(TARGETS[side], 'debug', name);
const [W, H, HZ, FPS, STEPS] = [480, 360, 120, 60, 120];
const FRAMES = (STEPS * FPS) / HZ + 1;
const ROOM = { px: 1.5, deg: 2 };
const sha = (b) => createHash('sha256').update(b).digest('hex');
const LOOK = { ...JSON.parse(readFileSync(join(REPO, 'docs', 'evidence', '182', 'look.json'), 'utf8')), id: 'look-4353-shoot' };
const SIDES = { base: 'merge base 8d10937f7', change: 'this change' };

function lines(file, args, calls) {
  const r = spawnSync(file, args, { input: `${calls.map((c) => JSON.stringify(c)).join('\n')}\n`, encoding: 'utf8', maxBuffer: 1 << 30 });
  if (r.status !== 0) throw Error(`${file} ${args.join(' ')} exited ${r.status}: ${(r.stderr ?? '').slice(-2000)}`);
  return r.stdout.trim().split('\n').map((l) => JSON.parse(l));
}
function ffmpeg(args) {
  const r = spawnSync('ffmpeg', ['-v', 'error', '-y', ...args], { encoding: 'utf8' });
  if (r.status !== 0) throw Error(`ffmpeg ${args.join(' ')}: ${(r.stderr ?? '').slice(-1500)}`);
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
const isSand = (r, g, b) => r - b > 70 && r > 120;
const isTeal = (r, g, b) => g - r > 40 && b - r > 40;
const isStone = (r, g, b) => r > 150 && g > 150 && b > 150 && Math.abs(r - b) < 40;

function blob(img, is, box) {
  let [n, sx, sy, sxx, syy, sxy] = [0, 0, 0, 0, 0, 0];
  for (let y = box?.[1] ?? 0; y < (box?.[3] ?? img.h); y++) for (let x = box?.[0] ?? 0; x < (box?.[2] ?? img.w); x++) {
    const i = (y * img.w + x) * img.n;
    if (!is(img.px[i], img.px[i + 1], img.px[i + 2])) continue;
    const [u, v] = [x + 0.5, y + 0.5];
    n++; sx += u; sy += v; sxx += u * u; syy += v * v; sxy += u * v;
  }
  if (!n) return null;
  const [mx, my] = [sx / n, sy / n];
  const turn = -0.5 * Math.atan2(2 * (sxy / n - mx * my), sxx / n - mx * mx - (syy / n - my * my)) * (180 / Math.PI);
  return { at: [mx, my], turn, n };
}
const apart = (a, b) => 90 - ((((90 - a + b) % 180) + 180) % 180);
const yaw = ([x, y, z, w]) => Math.atan2(2 * (w * z + x * y), 1 - 2 * (y * y + z * z)) * (180 / Math.PI);

function scene(name, { view, items, worlds, label }) {
  const all = {};
  let order = 0;
  const add = (key, item) => { all[key] = { id: key, name: key, order: `a${String(order++).padStart(3, '0')}`, layer: 'main', ...item }; };
  add('cam', { kind: 'camera@1', params: { projection: 'orthographic', position: [view.at[0], view.at[1], 30], target: [view.at[0], view.at[1], 0], view_width: view.width, near: 0.1, far: 100 } });
  add('label', { kind: 'mark.text@1', params: { text: label, size: 15, paint: { fill: { role: 'muted' } } }, at: { pos: [view.label[0], view.label[1], 6] } });
  for (const [key, item] of Object.entries(items)) add(key, item);
  const doc = {
    format: 1, id: name, profile: 'scene', title: name, description: 'A scene of issue 4353, drawn by view3d from its own bake.', size: [W, H], camera: 'cam',
    transport: { span: '2s', frame_rate: [FPS, 1] }, requires: { modules: { scene3d: '^1', ...(worlds ? { physics: '^1' } : {}) } },
    layers: { main: { writer: 'agent:shoot-4353', title: 'main', order: 'a0' } }, items: all,
  };
  if (worlds) doc.worlds = worlds;
  return doc;
}
const solid = (kind, size, role, pos, rot = [0, 0, 0]) => ({ kind, params: { size, paint: { fill: { role } } }, at: { pos, rot } });

const FALL_VIEW = { at: [0, 7.3], width: 9, label: [0, 4.3] };
const shapeless = (pos, extra) => ({ kind: 'dynamic', shapes: [], sleep: false, mass: 2, pose: { pos }, ...extra });
const FALL_WORLD = {
  kind: 'physics.world@1', dimensions: 3, step_rate: HZ, substeps: 4, gravity: [0, -9.81, 0], mode: 'dynamic',
  capacity: { bodies: 4, shapes: 4, joints: 2, contacts: 16, particles: 0 }, backend: { name: 'rapier3d', version: '=0.36.1' }, shapes: {},
  bodies: { faller: shapeless([-2.5, 10, 0], { inertia: [0.5, 0.5, 0.5] }), point: shapeless([0, 10, 0]), spinner: shapeless([2.5, 7.5, 0], { inertia: [0.5, 0.5, 0.5] }) },
  joints: { axle: { kind: 'hinge', a: 'world', b: 'spinner', frame_a: { anchor: [2.5, 7.5, 0], axis: [0, 0, 1] }, frame_b: { anchor: [0, 0, 0], axis: [0, 0, 1] },
    motor: { mode: 'velocity', target: 36000, max_torque: 1, hz: 10, damping_ratio: 1 } } },
};
const FALL_BODIES = { faller: isSand, point: isTeal, spinner: isStone };
function fallScene(side) {
  const world = { ...FALL_WORLD, outputs: { ...Object.fromEntries(Object.keys(FALL_BODIES).map((b) => [b, { from: b, read: 'pose', to: `items/${b}/at` }])), m: { from: 'faller', read: 'mass' } } };
  return scene(`fall-${side}`, {
    view: FALL_VIEW, label: SIDES[side], worlds: { lab: world },
    items: {
      start: solid('mark.box@1', [7, 0.02, 0.02], 'muted', [0, 10, -1]),
      goal: solid('mark.box@1', [7, 0.02, 0.02], 'muted', [0, 5.095, -1]),
      faller: solid('mark.sphere@1', [0.6, 0.6, 0.6], 'sand', [-2.5, 10, 0]),
      point: solid('mark.sphere@1', [0.6, 0.6, 0.6], 'accent', [0, 10, 0]),
      spinner: solid('mark.box@1', [1.6, 0.3, 0.3], 'stone', [2.5, 7.5, 0]),
    },
  });
}

const CHAIN_VIEW = { at: [0.1, -0.3], width: 2.2, label: [0.1, -1.0] };
const imported = (file) => Object.values(JSON.parse(String(importUrdf({ from: 'urdf' }, readFileSync(join(REPO, 'tests', 'acceptance', '4353', 'fixtures', file), 'utf8')).document)).worlds)[0];
const behind = (w, dz) => ({ ...w, bodies: Object.fromEntries(Object.entries(w.bodies).map(([b, body]) => [b, { ...body, pose: { ...body.pose, pos: [body.pose.pos[0], body.pose.pos[1], body.pose.pos[2] + dz] } }])) });
const CHAIN = { shapeless: imported('gimbal-chain.urdf'), shaped: behind(imported('gimbal-chain-shaped.urdf'), -0.2) };
function chainScene(side) {
  const posed = (w, prefix) => ({ ...w, outputs: Object.fromEntries(Object.keys(w.bodies).map((b) => [b, { from: b, read: 'pose', to: `items/${prefix}${b}/at` }])) });
  const links = (w, prefix, role, gimbal) => Object.fromEntries(Object.entries(w.bodies).map(([b, body]) => [`${prefix}${b}`,
    body.kind === 'static' ? solid('mark.box@1', [0.1, 0.1, 0.1], 'muted', body.pose.pos) : solid('mark.sphere@1', Array(3).fill(b === 'gimbal' ? 0.1 : 0.07), b === 'gimbal' ? gimbal : role, body.pose.pos)]));
  return scene(`chain-${side}`, {
    view: CHAIN_VIEW, label: SIDES[side], worlds: { twin: posed(CHAIN.shaped, 'twin-'), lab: posed(CHAIN.shapeless, '') },
    items: { ...links(CHAIN.shaped, 'twin-', 'stone', 'stone'), ...links(CHAIN.shapeless, '', 'sand', 'accent') },
  });
}

const FLAT_VIEW = { at: [0, 7.3], width: 9, label: [0, 4.3] };
const FLAT_WORLD = {
  kind: 'physics.world@1', dimensions: 2, step_rate: HZ, substeps: 4, mode: 'dynamic', capacity: { bodies: 4, shapes: 4, joints: 2, contacts: 16, particles: 0 },
  backend: { name: 'rapier2d', version: '=0.36.1' }, shapes: {}, bodies: { faller: { kind: 'dynamic', shapes: [], sleep: false, mass: 2, pose: { pos: [0, 10] } } },
};
function flatScene(side, at, when) {
  return scene(`flat-${side}`, {
    view: FLAT_VIEW, label: `${SIDES[side]}, 2D at ${when}`,
    items: {
      start: solid('mark.box@1', [7, 0.02, 0.02], 'muted', [0, 10, -1]),
      goal: solid('mark.box@1', [7, 0.02, 0.02], 'muted', [0, 5.095, -1]),
      faller: solid('mark.sphere@1', [0.6, 0.6, 0.6], 'sand', [at[0], at[1], 0]),
    },
  });
}

const onFrame = (view, [x, y]) => [(x - view.at[0]) * (W / view.width) + W / 2, H / 2 - (y - view.at[1]) * (W / view.width)];
const work = mkdtempSync(join(tmpdir(), 'deep-4353-shoot-'));
const written = [];
const save = (name, bytes) => { writeFileSync(join(HERE, name), bytes); written.push(`${name}  ${sha(bytes)}`); };
const failures = [];
const read = { room: ROOM, sides: SIDES, fall: {}, chain: {}, flat: {}, refusal: {}, 'held to the other side': {} };
try {
  const bakes = {}, frames = {};
  for (const side of Object.keys(SIDES)) {
    const physics = (calls) => lines(bin(side, 'deep-physics'), [], calls);
    const [fall, chain, twin, flat, check3, check2] = physics([
      { call: 'bake', world: { ...FALL_WORLD, outputs: { m: { from: 'faller', read: 'mass' } } }, steps: STEPS },
      { call: 'bake', world: CHAIN.shapeless, steps: STEPS },
      { call: 'bake', world: CHAIN.shaped, steps: STEPS },
      { call: 'bake', world: FLAT_WORLD, steps: STEPS },
      { call: 'check', world: { ...FALL_WORLD, bodies: { faller: { kind: 'dynamic', shapes: [], sleep: false, pose: { pos: [0, 10, 0] } } }, joints: {} } },
      { call: 'check', world: { ...FLAT_WORLD, bodies: { faller: { kind: 'dynamic', shapes: [], sleep: false, pose: { pos: [0, 10] } } } } },
    ]);
    for (const [n, r] of Object.entries({ fall, chain, twin, flat })) if (!r.ok) throw Error(`${side} ${n}: ${JSON.stringify(r).slice(0, 800)}`);
    bakes[side] = { fall, chain, twin, flat };
    const end = (b, id) => b.bodies[id][STEPS];
    read.fall[side] = {
      'faller mass output, kg': fall.outputs.series.m.at(-1), 'faller y at 1 s, m': +end(fall, 'faller').pos[1].toFixed(4), 'point y at 1 s, m': +end(fall, 'point').pos[1].toFixed(4),
      'point angular at 1 s, deg/s': end(fall, 'point').angular, 'spinner angular z at 1 s, deg/s': +end(fall, 'spinner').angular[2].toFixed(2), 'spinner turned at 1 s, deg': +yaw(end(fall, 'spinner').rot).toFixed(2),
    };
    const most = Math.max(...chain.bodies.gimbal.map((s, k) => Math.hypot(...s.pos.slice(0, 2).map((c, i) => c - twin.bodies.gimbal[k].pos[i]))));
    read.chain[side] = { 'gimbal y at 1 s, m': +end(chain, 'gimbal').pos[1].toFixed(4), 'shaped twin gimbal y at 1 s, m': +end(twin, 'gimbal').pos[1].toFixed(4), 'gimbal most off the shaped twin, mm': +(1000 * most).toFixed(2) };
    read.flat[side] = { 'faller y at 1 s, m': +end(flat, 'faller').pos[1].toFixed(4) };
    const refused = (r) => (r.issues ?? []).filter((i) => i.severity === 'error').map((i) => `${i.code} at ${i.path}`);
    read.refusal[side] = { '3D, no mass': refused(check3), '2D, no mass': refused(check2) };

    const docs = [fallScene(side), chainScene(side), flatScene(side, end(flat, 'faller').pos, '1 s'), flatScene(side, [0, 10], '0 s')];
    const calls = docs.map((d, i) => {
      const path = join(work, `${d.id}-${i}.json`);
      writeFileSync(path, JSON.stringify(d));
      return { call: 'view3d', look: LOOK, doc: path, size: [W, H], fps: FPS, from: 0, frames: i < 2 ? FRAMES : 1, capture: 'every', targets: ['final'] };
    });
    const [answer] = lines(bin(side, 'deep-gpu'), ['run'], [{ out: work, calls }]);
    if (!answer.ok) throw Error(`${side} deep-gpu run: ${JSON.stringify(answer).slice(0, 2000)}`);
    frames[side] = ['fall', 'chain', 'flat', 'flat-start'].map((name, i) => {
      const got = answer.replies[i].frames?.map((f) => f.final);
      if (!got || got.some((h) => typeof h !== 'string')) throw Error(`${side} ${name}: ${JSON.stringify(answer.replies[i]).slice(0, 1200)}`);
      mkdirSync(join(work, side, name), { recursive: true });
      got.forEach((hash, k) => copyFileSync(join(work, `${hash}.png`), join(work, side, name, `${String(k).padStart(4, '0')}.png`)));
      return got.map((hash) => join(work, `${hash}.png`));
    });
  }

  const offBy = (side, held) => {
    const off = { 'fall place, px': 0, 'spinner turn, deg': 0, 'gimbal place, px': 0 };
    frames[side][0].forEach((path, k) => {
      const img = pixels(path), step = (k * HZ) / FPS;
      for (const [id, is] of Object.entries(FALL_BODIES)) {
        const s = bakes[held].fall.bodies[id][step];
        const want = onFrame(FALL_VIEW, s.pos);
        const got = blob(img, is, [Math.round(want[0] - 70), 0, Math.round(want[0] + 70), H]);
        if (!got) { off['fall place, px'] = Infinity; continue; }
        off['fall place, px'] = Math.max(off['fall place, px'], Math.hypot(got.at[0] - want[0], got.at[1] - want[1]));
        if (id === 'spinner') off['spinner turn, deg'] = Math.max(off['spinner turn, deg'], Math.abs(apart(got.turn, yaw(s.rot))));
      }
    });
    frames[side][1].forEach((path, k) => {
      const s = bakes[held].chain.bodies.gimbal[(k * HZ) / FPS];
      const want = onFrame(CHAIN_VIEW, s.pos), got = blob(pixels(path), isTeal);
      off['gimbal place, px'] = Math.max(off['gimbal place, px'], got ? Math.hypot(got.at[0] - want[0], got.at[1] - want[1]) : Infinity);
    });
    return Object.fromEntries(Object.entries(off).map(([k, v]) => [k, +v.toFixed(2)]));
  };
  const within = (off) => off['fall place, px'] <= ROOM.px && off['gimbal place, px'] <= ROOM.px && off['spinner turn, deg'] <= ROOM.deg;
  read['frames off their own bake'] = {};
  for (const side of Object.keys(SIDES)) {
    const off = offBy(side, side);
    read['frames off their own bake'][side] = off;
    if (!within(off)) failures.push(`${side}: a frame is off its own bake: ${JSON.stringify(off)}`);
    const other = side === 'base' ? 'change' : 'base';
    const wrong = offBy(side, other);
    read['held to the other side'][`${side} frames held to the ${other} bake`] = wrong;
    if (within(wrong)) failures.push(`${side}: its frames read as on the ${other} bake`);
  }
  const c = read.fall.change, cc = read.chain.change;
  if (Math.abs(c['faller mass output, kg'] - 2) > 1e-4) failures.push('change: the faller does not read 2 kg');
  if (Math.abs(c['faller y at 1 s, m'] - 5.095) > 0.05 || Math.abs(c['point y at 1 s, m'] - 5.095) > 0.05) failures.push('change: a 3D body is not at 5.095 m within 1% at 1 s');
  if (Math.abs(c['spinner angular z at 1 s, deg/s'] - 114.59) > 1.15) failures.push('change: the spinner is not at 2 rad/s within 1% at 1 s');
  if (c['point angular at 1 s, deg/s'].some((w) => Math.abs(w) > 1e-6)) failures.push('change: the point mass turns');
  if (cc['gimbal most off the shaped twin, mm'] > 10) failures.push('change: the gimbal leaves the shaped chain by more than 10 mm');
  if (Math.abs(read.flat.change['faller y at 1 s, m'] - 5.095) > 0.05) failures.push('change: the 2D body is not at 5.095 m within 1% at 1 s');
  if (read.refusal.change['3D, no mass'].join() !== 'physics.missing_field at bodies/faller/mass' || read.refusal.change['2D, no mass'].join() !== 'physics.missing_field at bodies/faller/mass') failures.push('change: a shapeless body with no mass is not refused at bodies/faller/mass');

  const pair = (name, k) => [frames.base[name === 'fall' ? 0 : 1].at(k), frames.change[name === 'fall' ? 0 : 1].at(k)];
  const stack = (inputs, layout, out) => ffmpeg([...inputs.flatMap((p) => ['-i', p]), '-filter_complex', `xstack=inputs=${inputs.length}:layout=${layout}`, '-frames:v', '1', join(work, out)]);
  const grid2 = `0_0|${W}_0|0_${H}|${W}_${H}`;
  stack([...pair('fall', 0), ...pair('fall', -1)], grid2, 'fall.png');
  stack([...pair('chain', 0), ...pair('chain', -1)], grid2, 'chain.png');
  stack([frames.base[3][0], frames.change[3][0], frames.base[2][0], frames.change[2][0]], grid2, 'flat.png');
  for (const f of ['fall.png', 'chain.png', 'flat.png']) save(f, readFileSync(join(work, f)));
  const film = (name, i) => {
    ffmpeg(['-framerate', String(FPS / 2), '-i', join(work, 'base', name, '%04d.png'), '-framerate', String(FPS / 2), '-i', join(work, 'change', name, '%04d.png'),
      '-filter_complex', 'hstack=inputs=2,tpad=stop_mode=clone:stop_duration=1', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-crf', '18', join(work, `${name}.mp4`)]);
    save(`${name}.mp4`, readFileSync(join(work, `${name}.mp4`)));
    return i;
  };
  film('fall', 0);
  film('chain', 1);
  read.failures = failures;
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
console.log('PASS shoot: every frame is on its own side\'s bake and off the other side\'s; this change reads the issue\'s numbers');
