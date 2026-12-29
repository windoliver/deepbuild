import { GlbWriter, axisAngle, type Quat, type Vec3 } from '../1988/glb.ts';
import { ANKLE_Y, ARM_OUT, HIP_X, JOINTS, LEG_OUT, SHIN, SIDES, THIGH, body, jointIndex, sign, type Side } from '../526-redraft-ac15/body.ts';
import { ease } from '../526-redraft-ac15/field.ts';
import { CYCLE_S, PATH, chained, inverse, poseAt, reached, type Pose } from '../526-redraft-ac15/gait.ts';

export const CLIP_NAMES = ['idle', 'walk', 'run', 'jump', 'attack'] as const;
export type ClipName = (typeof CLIP_NAMES)[number];
export const SPANS: Record<ClipName, number> = { idle: 2, walk: CYCLE_S, run: 0.72, jump: 1, attack: 0.5 };
export const WALK_SPEED = PATH.stride / CYCLE_S;
export const RUN_SPEED = 2.52 / SPANS.run;
export const STAND_Y = ANKLE_Y + 0.842;
export const JUMP_APEX_S = 0.45;
export const JUMP_RISE = 0.45;
export const PUNCH_S = 0.25;

const RAD = Math.PI / 180;
const KEYS_PER_S = 60;
const STILL: Quat = [0, 0, 0, 1];
const FOOT_APART = HIP_X + 0.03;

interface Arm { forward: number; out: number; elbow: number }
interface Leg { aside: number; lean: number; bend: number }
interface Stance { hips: Vec3; pelvis: Quat; chest: Quat; head: Quat; arms: Record<Side, Arm>; legs: Record<Side, Leg>; pitch: Record<Side, number> }

const rotated = (q: Quat, [x, y, z]: Vec3): Vec3 => chained(q, [x, y, z, 0], inverse(q)).slice(0, 3) as Vec3;
const halved = ([x, y, z, w]: Quat): Quat => { const n = Math.hypot(x, y, z, 1 + w); return [x / n, y / n, z / n, (1 + w) / n]; };
const bySide = <T>(of: (side: Side) => T): Record<Side, T> => ({ l: of('l'), r: of('r') });
const cycled = (v: number): number => v - Math.floor(v);

function reaching(hips: Vec3, pelvis: Quat, side: Side, ankle: Vec3): Leg {
  const hip = rotated(pelvis, [HIP_X * sign(side), 0, 0]).map((v, c) => v + hips[c]!) as Vec3;
  return reached([ankle[0] - hip[0], ankle[1] - hip[1], ankle[2] - hip[2]]);
}

function posed(s: Stance): Pose {
  const spine = chained(s.pelvis, halved(chained(inverse(s.pelvis), s.chest)));
  const neck = chained(s.chest, halved(chained(inverse(s.chest), s.head)));
  const turns: Record<string, Quat> = {
    hips: s.pelvis, spine: chained(inverse(s.pelvis), spine), chest: chained(inverse(spine), s.chest), neck: chained(inverse(s.chest), neck), head: chained(inverse(neck), s.head),
  };
  for (const side of SIDES) {
    const x = sign(side);
    const arm = s.arms[side];
    const hang = axisAngle('Z', (-ARM_OUT / RAD) * x);
    const upper = chained(axisAngle('Z', arm.out * x), axisAngle('X', -arm.forward));
    turns[`clavicle_${side}`] = STILL;
    turns[`upper_arm_${side}`] = chained(inverse(s.chest), upper, hang);
    turns[`forearm_${side}`] = chained(inverse(hang), axisAngle('X', -arm.elbow), hang);
    turns[`hand_${side}`] = STILL;
    const leg = s.legs[side];
    const stand = axisAngle('Z', (-LEG_OUT / RAD) * x);
    const thigh = chained(axisAngle('Z', leg.aside), axisAngle('X', -leg.lean));
    const shin = chained(thigh, axisAngle('X', leg.bend));
    turns[`thigh_${side}`] = chained(inverse(s.pelvis), thigh, stand);
    turns[`shin_${side}`] = chained(inverse(stand), axisAngle('X', leg.bend), stand);
    turns[`foot_${side}`] = chained(inverse(chained(shin, stand)), axisAngle('X', s.pitch[side]));
    turns[`toes_${side}`] = STILL;
    for (const [half, whole] of [['shoulder', 'upper_arm'], ['elbow', 'forearm'], ['hip', 'thigh'], ['knee', 'shin']]) turns[`${half}_${side}`] = halved(turns[`${whole}_${side}`]!);
  }
  return { hips: s.hips, turns };
}

const planted = (hips: Vec3, pelvis: Quat): Record<Side, Leg> => bySide((side) => reaching(hips, pelvis, side, [FOOT_APART * sign(side), ANKLE_Y, 0]));

function keyed(times: number[], rows: Record<string, number[]>): (t: number) => Record<string, number> {
  return (t) => {
    let i = 0;
    while (i + 2 < times.length && times[i + 1]! <= t) i++;
    const f = ease((t - times[i]!) / (times[i + 1]! - times[i]!));
    return Object.fromEntries(Object.entries(rows).map(([k, v]) => [k, v[i]! + (v[i + 1]! - v[i]!) * f]));
  };
}

function idleAt(t: number): Pose {
  const b = Math.sin((2 * Math.PI * t) / SPANS.idle);
  const hips: Vec3 = [0, STAND_Y + 0.002 * b, 0];
  const arm: Arm = { forward: 3 + 1.5 * b, out: 7, elbow: 12 + 2 * b };
  return posed({ hips, pelvis: STILL, chest: axisAngle('X', 2 + 1.2 * b), head: axisAngle('X', -1), arms: bySide(() => arm), legs: planted(hips, STILL), pitch: bySide(() => 0) });
}

function walkAt(t: number): Pose {
  const phase = t / SPANS.walk;
  const p = poseAt(phase);
  return { hips: [p.hips[0], p.hips[1], p.hips[2] - PATH.stride * phase], turns: p.turns };
}

const runLean = (q: number): number => 25 * Math.cos(2 * Math.PI * q) + 5;
const runBend = (q: number): number => (q < 0.35 ? 25 + 15 * Math.sin((Math.PI * q) / 0.35) : 25 + 75 * Math.sin((Math.PI * (q - 0.35)) / 0.65));
const runLift = (q: number): number => (q >= 0.35 && q < 0.5 ? 0.05 * Math.sin((Math.PI * (q - 0.35)) / 0.15) : 0);
function runAt(t: number): Pose {
  const p = t / SPANS.run;
  const q = bySide((side) => cycled(p + (side === 'l' ? 0.5 : 0)));
  const legs = bySide((side): Leg => ({ aside: 0, lean: runLean(q[side]), bend: runBend(q[side]) }));
  const drop = (leg: Leg): number => THIGH * Math.cos(leg.lean * RAD) + SHIN * Math.cos((leg.lean - leg.bend) * RAD);
  const hips: Vec3 = [0, ANKLE_Y + Math.max(drop(legs.l), drop(legs.r)) - 0.005 + Math.max(runLift(q.l), runLift(q.r)), 0];
  const twist = Math.cos(2 * Math.PI * p);
  return posed({
    hips, pelvis: axisAngle('Y', 7 * twist), chest: chained(axisAngle('Y', -9 * twist), axisAngle('X', 12)), head: axisAngle('X', 4),
    arms: bySide((side) => ({ forward: -30 * Math.cos(2 * Math.PI * q[side]), out: 10, elbow: 88 + 8 * Math.sin(2 * Math.PI * q[side]) })),
    legs, pitch: bySide((side) => 12 + 18 * Math.sin(2 * Math.PI * (q[side] - 0.15))),
  });
}

const jumpKeys = keyed([0, 0.15, 0.27, JUMP_APEX_S, 0.66, 0.78, SPANS.jump], {
  rise: [0, -0.2, 0.05, JUMP_RISE, 0.02, -0.14, 0],
  lift: [0, 0, 0.05, 0.55, 0, 0, 0],
  lean: [3, 28, 5, 12, 8, 22, 3],
  forward: [3, -45, 150, 100, 30, -10, 3],
  elbow: [12, 20, 15, 40, 30, 25, 12],
});
function jumpAt(t: number): Pose {
  const k = jumpKeys(t);
  const hips: Vec3 = [0, STAND_Y + k['rise']!, 0];
  const tucked = k['lift']! / 0.55;
  return posed({
    hips, pelvis: STILL, chest: axisAngle('X', k['lean']!), head: axisAngle('X', 0.3 * k['lean']!),
    arms: bySide(() => ({ forward: k['forward']!, out: 12, elbow: k['elbow']! })),
    legs: bySide((side) => reaching(hips, STILL, side, [FOOT_APART * sign(side), ANKLE_Y + k['lift']!, -0.15 * tucked])),
    pitch: bySide(() => 25 * tucked),
  });
}

const attackKeys = keyed([0, 0.12, PUNCH_S, 0.36, SPANS.attack], {
  twist: [0, -18, 28, 20, 0],
  lean: [2, 4, 8, 6, 2],
  sink: [0, 0.01, 0.03, 0.025, 0],
  rForward: [3, -15, 88, 80, 3], rOut: [7, 10, -4, -2, 7], rElbow: [12, 115, 4, 20, 12],
  lForward: [3, 40, 30, 35, 3], lOut: [7, 6, 4, 4, 7], lElbow: [12, 110, 120, 110, 12],
});
function attackAt(t: number): Pose {
  const k = attackKeys(t);
  const hips: Vec3 = [0, STAND_Y - k['sink']!, 0];
  const pelvis = axisAngle('Y', 0.35 * k['twist']!);
  return posed({
    hips, pelvis, chest: chained(axisAngle('Y', k['twist']!), axisAngle('X', k['lean']!)), head: STILL,
    arms: { r: { forward: k['rForward']!, out: k['rOut']!, elbow: k['rElbow']! }, l: { forward: k['lForward']!, out: k['lOut']!, elbow: k['lElbow']! } },
    legs: planted(hips, pelvis), pitch: bySide(() => 0),
  });
}

const POSES: Record<ClipName, (t: number) => Pose> = { idle: idleAt, walk: walkAt, run: runAt, jump: jumpAt, attack: attackAt };

const aligned = (rows: Quat[]): Quat[] => rows.reduce<Quat[]>((out, q) => {
  const last = out.at(-1);
  out.push(last && last.reduce((s, v, i) => s + v * q[i]!, 0) < 0 ? (q.map((v) => -v) as Quat) : q);
  return out;
}, []);

export function statefulPerson(): Buffer {
  const w = new GlbWriter();
  const { positions, normals, triangles, colors, joints, weights } = body();
  const attributes = {
    POSITION: w.accessor(positions, 'VEC3', 5126, true), NORMAL: w.accessor(normals, 'VEC3'), COLOR_0: w.accessor(colors, 'VEC3'),
    JOINTS_0: w.accessor(joints, 'VEC4', 5123), WEIGHTS_0: w.accessor(weights, 'VEC4'),
  };
  const indices = w.accessor(triangles.flat().map((i) => [i]), 'SCALAR', 5125);
  const inverseBindMatrices = w.accessor(JOINTS.map(({ at: [x, y, z] }) => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, -x, -y, -z, 1]), 'MAT4');
  w.json.nodes = [
    ...JOINTS.map(({ name, parent, at }) => {
      const from = parent === null ? [0, 0, 0] : JOINTS[jointIndex(parent)]!.at;
      const children = JOINTS.flatMap((j, k) => (j.parent === name ? [k] : []));
      return { name, translation: at.map((v, c) => v - from[c]!), ...(children.length ? { children } : {}) };
    }),
    { name: 'hero', mesh: 0, skin: 0 },
  ];
  w.json.scenes = [{ nodes: [0, JOINTS.length] }];
  w.json.materials = [{ name: 'cloth and skin', pbrMetallicRoughness: { baseColorFactor: [1, 1, 1, 1], metallicFactor: 0, roughnessFactor: 0.8 } }];
  w.json.meshes = [{ name: 'hero', primitives: [{ attributes, indices, material: 0, mode: 4 }] }];
  w.json.skins = [{ name: 'hero', joints: JOINTS.map((_, i) => i), inverseBindMatrices, skeleton: 0 }];
  w.json.animations = CLIP_NAMES.map((name) => {
    const n = Math.round(SPANS[name] * KEYS_PER_S);
    const times = Array.from({ length: n + 1 }, (_, k) => (k === n ? SPANS[name] : (k * SPANS[name]) / n));
    const poses = times.map((t) => POSES[name](t));
    const input = w.accessor(times.map((t) => [t]), 'SCALAR', 5126, true);
    const samplers = [
      { input, output: w.accessor(poses.map((p) => p.hips), 'VEC3'), interpolation: 'LINEAR' },
      ...JOINTS.map(({ name: joint }) => ({ input, output: w.accessor(aligned(poses.map((p) => p.turns[joint]!)), 'VEC4'), interpolation: 'LINEAR' })),
    ];
    const channels = samplers.map((_, i) => ({ sampler: i, target: i === 0 ? { node: 0, path: 'translation' } : { node: i - 1, path: 'rotation' } }));
    return { name, samplers, channels };
  });
  w.json.asset = { version: '2.0', generator: 'deepbuild acceptance 1059 redraft 6525: a person with idle, walk, run, jump and attack clips' };
  return w.bytes();
}
