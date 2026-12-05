import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = join(HERE, '..', '..', '..');
const BINS = process.env.SHOOT_BINS ?? join(process.env.CARGO_TARGET_DIR ?? join(REPO, 'target'), 'debug');
const PREFIX = process.env.SHOOT_AS ?? 'after';
const bin = (name) => join(BINS, name);
const [W, H, HZ, FPS, SECONDS] = [960, 540, 120, 30, 2];
const FRAMES = SECONDS * FPS + 1;
const DEG = 180 / Math.PI;
const TORQUE = 1;
const INERTIA = 0.5;
const ARM = 0.3;
const HINGE_DEG_PER_S = 90;
const SLIDER_M_PER_S = 1.5;
const VIEW_WIDTH = 6.4;
const STILLS_AT = [0, 0.5, 1, 2];
const sha = (b) => createHash('sha256').update(b).digest('hex');
const LOOK = { ...JSON.parse(readFileSync(join(REPO, 'docs', 'evidence', '182', 'look.json'), 'utf8')), id: 'look-4356-shoot' };

function lines(file, args, calls) {
  const r = spawnSync(file, args, { input: `${calls.map((c) => JSON.stringify(c)).join('\n')}\n`, encoding: 'utf8', maxBuffer: 1 << 30 });
  if (r.status !== 0) throw Error(`${file} ${args.join(' ')} exited ${r.status}: ${(r.stderr ?? '').slice(-2000)}`);
  return r.stdout.trim().split('\n').map((l) => JSON.parse(l));
}
function ffmpeg(args) {
  const r = spawnSync('ffmpeg', ['-v', 'error', '-y', ...args], { encoding: 'utf8' });
  if (r.status !== 0) throw Error(`ffmpeg ${args.join(' ')}: ${(r.stderr ?? '').slice(-1500)}`);
}

const PLANK_AT = [-2.2, 0.1, 0];
const PIN_AT = [-0.4, 0.1, 0];
const LINK_AT = [1.6, 0.1, 0];
const RAIL_AT = [-2.6, -1.3, 0];
const BAR = [0.8, 0.12, 0.12];
const motor = (target, max) => ({ mode: 'velocity', target, ...max, hz: 10, damping_ratio: 1 });
const hinge = (b, at, extra = {}) => ({ kind: 'hinge', a: 'world', b, frame_a: { anchor: at, axis: [0, 0, 1] },
  frame_b: { anchor: [-BAR[0] / 2, 0, 0], axis: [0, 0, 1] }, motor: motor(HINGE_DEG_PER_S, { max_torque: 100 }), ...extra });
const bar = (at) => ({ kind: 'dynamic', shapes: [{ shape: 'bar', contact_material: 'm' }], pose: { pos: [at[0] + BAR[0] / 2, at[1], at[2]] }, mass: 1, sleep: false });

const WORLD = {
  kind: 'physics.world@1', dimensions: 3, step_rate: HZ, substeps: 4, gravity: [0, 0, 0], seed: 4356, mode: 'dynamic',
  capacity: { bodies: 4, shapes: 4, joints: 3, contacts: 8, particles: 0 },
  backend: { name: 'rapier3d', version: '=0.36.1' },
  contact_materials: { m: { friction: 0, restitution: 0, density: 1000 } },
  shapes: { plank: { kind: 'box', half: [0.5, 0.1, 0.05] }, bar: { kind: 'box', half: BAR.map((h) => h / 2) }, car: { kind: 'box', half: [0.2, 0.15, 0.1] } },
  bodies: {
    plank: { kind: 'dynamic', shapes: [{ shape: 'plank', contact_material: 'm' }], pose: { pos: PLANK_AT }, mass: 1, inertia: [INERTIA, INERTIA, INERTIA], sleep: false },
    pinned: bar(PIN_AT),
    linked: bar(LINK_AT),
    car: { kind: 'dynamic', shapes: [{ shape: 'car', contact_material: 'm' }], pose: { pos: RAIL_AT }, mass: 1, sleep: false },
  },
  joints: {
    pin: hinge('pinned', PIN_AT),
    link: hinge('linked', LINK_AT, { articulated: true }),
    rail: { kind: 'slider', a: 'world', b: 'car', frame_a: { anchor: RAIL_AT, axis: [1, 0, 0] }, frame_b: { anchor: [0, 0, 0], axis: [1, 0, 0] },
      motor: motor(SLIDER_M_PER_S, { max_force: 100 }) },
  },
  inputs: { twist: { kind: 'poke', targets: ['plank'] } },
};
const READS = {
  spin: { from: 'plank', read: 'angular_velocity', template: 'angular_velocity, free plank under 1 N·m: ω_z = {value/2} °/s' },
  pin_speed: { from: 'pin', read: 'joint_velocity', template: 'joint_velocity, separate hinge at 90°/s: {value} °/s' },
  link_speed: { from: 'link', read: 'joint_velocity', template: 'joint_velocity, articulated hinge at 90°/s: {value} °/s' },
  rail_speed: { from: 'rail', read: 'joint_velocity', template: 'joint_velocity, slider at 1.5 m/s: {value} m/s' },
};
const POSED = ['plank', 'pinned', 'linked', 'car'];
const half = TORQUE / HZ / (2 * ARM);
const TRACK = Array.from({ length: SECONDS * HZ }, (_, k) => [1, -1].map((side) => ({
  step: k, kind: 'poke', target: 'plank', data: { point: [PLANK_AT[0] + side * ARM, PLANK_AT[1], PLANK_AT[2]], impulse: [0, side * half, 0] },
}))).flat();

function world() {
  const outputs = Object.fromEntries([
    ...POSED.map((b) => [`${b}_pose`, { from: b, read: 'pose', to: `items/${b}/at` }]),
    ...Object.entries(READS).map(([id, r]) => [id, { from: r.from, read: r.read, to: `r_${id}` }]),
  ]);
  return { ...WORLD, outputs };
}

function scene() {
  const items = {};
  let order = 0;
  const add = (key, item) => { items[key] = { id: key, name: key, order: `a${String(order++).padStart(3, '0')}`, layer: 'main', ...item }; };
  const fill = (role) => ({ paint: { fill: { role } } });
  add('cam', { kind: 'camera@1', params: { projection: 'orthographic', position: [0, 0, 30], target: [0, 0, 0], view_width: VIEW_WIDTH, near: 0.1, far: 100 } });
  for (const id of Object.keys(READS)) add(`r_${id}`, { kind: 'overlay.text@1', params: { role: 'readout', template: READS[id].template } });
  add('plank', { kind: 'mark.box@1', params: { size: [1, 0.2, 0.1], ...fill('sand') }, at: { pos: PLANK_AT, rot: [0, 0, 0] } });
  for (const [id, at] of [['pinned', PIN_AT], ['linked', LINK_AT]]) {
    add(id, { kind: 'mark.box@1', params: { size: BAR, ...fill('accent') }, at: { pos: [at[0] + BAR[0] / 2, at[1], at[2]], rot: [0, 0, 0] } });
    add(`${id}_axle`, { kind: 'mark.box@1', params: { size: [0.12, 0.12, 0.3], ...fill('stone') }, at: { pos: at, rot: [0, 0, 0] } });
  }
  add('rail', { kind: 'mark.box@1', params: { size: [4.4, 0.03, 0.03], ...fill('muted') }, at: { pos: [RAIL_AT[0] + 2.2, RAIL_AT[1], -0.3], rot: [0, 0, 0] } });
  add('car', { kind: 'mark.box@1', params: { size: [0.4, 0.3, 0.2], ...fill('sand') }, at: { pos: RAIL_AT, rot: [0, 0, 0] } });
  const label = (key, text, pos) => add(key, { kind: 'mark.text@1', params: { text, size: 13, ...fill('muted') }, at: { pos: [...pos, 6] } });
  label('l_plank', 'free plank: angular_velocity', [PLANK_AT[0], -0.8]);
  label('l_pin', 'separate hinge', [PIN_AT[0] + 0.4, -0.8]);
  label('l_link', 'articulated hinge', [LINK_AT[0] + 0.4, -0.8]);
  label('l_rail', 'slider', [RAIL_AT[0] + 4.7, RAIL_AT[1]]);
  return {
    format: 1, id: `shoot-4356-${PREFIX}`, profile: 'scene', title: 'Speeds read as outputs', description: 'Issue 4356: a body\'s angular_velocity and a joint\'s joint_velocity written to readouts.',
    size: [W, H], camera: 'cam', transport: { span: `${SECONDS + 1}s`, frame_rate: [FPS, 1] }, requires: { modules: { scene3d: '^1', physics: '^1' } },
    layers: { main: { writer: 'agent:shoot-4356', title: 'main', order: 'a0' } }, items, worlds: { lab: world() },
  };
}

const at = (series, s) => series[Math.round(s * FPS)];
const near = (got, want, share) => typeof got === 'number' && Math.abs(got - want) <= share * Math.abs(want);
const work = mkdtempSync(join(tmpdir(), 'deep-4356-shoot-'));
const written = [];
const save = (name, bytes) => {
  writeFileSync(join(HERE, name), bytes);
  written.push(`${name}  ${sha(bytes)}`);
};
const failures = [];
const record = { as: PREFIX };
try {
  const docPath = join(work, 'scene.json');
  writeFileSync(docPath, JSON.stringify(scene()));
  const bake = { call: 'bake', world: world(), track: TRACK, steps: SECONDS * HZ, frame_rate: `${FPS}/1` };
  const baked = lines(bin('deep-physics'), [], [bake])[0];
  record.bake = baked.ok ? 'ok' : baked;
  const call = { call: 'view3d', look: LOOK, doc: docPath, size: [W, H], fps: FPS, from: 0, frames: FRAMES, capture: 'every', targets: ['final'], tracks: { lab: TRACK } };
  const [answer] = lines(bin('deep-gpu'), ['run'], [{ out: work, calls: [call] }]);
  const reply = answer.ok ? answer.replies[0] : answer;
  const frames = reply?.frames?.map((f) => f.final);
  if (!baked.ok || !answer.ok || !frames) {
    record.refused = { bake: baked.ok ? null : baked, view3d: frames ? null : reply };
    failures.push('the scene was not drawn');
  } else {
    const series = baked.outputs?.series ?? {};
    const spinZ = (series.spin ?? []).map((v) => v?.[2]);
    const readings = {
      'ω_z of the free plank at 1 s, °/s (worked τ t ÷ I = 114.5916)': at(spinZ, 1),
      'ω_z of the free plank at 2 s, °/s (worked 229.1831)': at(spinZ, 2),
      'separate hinge at 1 s, °/s (motor 90)': at(series.pin_speed ?? [], 1),
      'articulated hinge at 1 s, °/s (motor 90)': at(series.link_speed ?? [], 1),
      'slider at 1 s, m/s (motor 1.5)': at(series.rail_speed ?? [], 1),
    };
    record.readings = readings;
    record.at_each_still = Object.fromEntries(STILLS_AT.map((s) => [`${s} s`, {
      spin_z: at(spinZ, s), pin_speed: at(series.pin_speed ?? [], s), link_speed: at(series.link_speed ?? [], s), rail_speed: at(series.rail_speed ?? [], s),
    }]));
    const worked = [TORQUE / INERTIA * DEG, 2 * TORQUE / INERTIA * DEG, HINGE_DEG_PER_S, HINGE_DEG_PER_S, SLIDER_M_PER_S];
    Object.entries(readings).forEach(([name, got], i) => { if (!near(got, worked[i], 0.01)) failures.push(`${name}: ${got}, not ${worked[i]} within 1%`); });
    mkdirSync(join(work, 'frames'));
    frames.forEach((hash, k) => copyFileSync(join(work, `${hash}.png`), join(work, 'frames', `${String(k).padStart(4, '0')}.png`)));
    const stills = STILLS_AT.map((s) => join(work, 'frames', `${String(Math.round(s * FPS)).padStart(4, '0')}.png`));
    ffmpeg([...stills.flatMap((p) => ['-i', p]), '-filter_complex', `xstack=inputs=${stills.length}:layout=0_0|${W}_0|0_${H}|${W}_${H}`, '-frames:v', '1', join(work, 'stills.png')]);
    save(`${PREFIX}-stills.png`, readFileSync(join(work, 'stills.png')));
    ffmpeg(['-framerate', String(FPS), '-i', join(work, 'frames', '%04d.png'), '-pix_fmt', 'yuv420p', '-c:v', 'libx264', '-crf', '20', join(work, 'run.mp4')]);
    save(`${PREFIX}.mp4`, readFileSync(join(work, 'run.mp4')));
  }
  save(`${PREFIX}-check.json`, `${JSON.stringify({ ...record, failures }, null, 1)}\n`);
  console.log(JSON.stringify({ ...record, failures }, null, 1));
} finally {
  rmSync(work, { recursive: true, force: true });
}
for (const line of written) console.log(line);
if (failures.length) {
  console.error(`FAIL shoot ${PREFIX}: ${failures.join('; ')}`);
  process.exit(1);
}
console.log(`PASS shoot ${PREFIX}: the scene draws, and its readouts' bake reads the worked speeds within 1%`);
