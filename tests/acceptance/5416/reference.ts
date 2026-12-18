import { GlbWriter, IDENTITY, animationNamed, axisAngle, multiply, readAccessor, readGlb, trs, worldMatrices, type Matrix, type Quat, type Vec3 } from '../1988/glb.ts';

export const ITEM = 'walker';
export const FPS = 10;
export const FRAMES = 20;
export const SPAN_S = 2;
export const TOLERANCE = 1e-6;
export const MISMATCH_M = 0.0002;

export interface Joint { name: string; parent: string | null; t: Vec3 }
export interface Track { bone: string; axis: 'X' | 'Y' | 'Z'; times: number[]; deg: number[] }
export interface Rig { joints: Joint[]; table: string[]; clip: string; tracks: Track[]; generator: string }

export const SPINE_RIG: Joint[] = [
  { name: 'hips', parent: null, t: [0, 1, 0] },
  { name: 'spine', parent: 'hips', t: [0, 0.3, 0] },
  { name: 'head', parent: 'spine', t: [0, 0.4, 0] },
];
export const WALK: Track = { bone: 'spine', axis: 'Z', times: [0, 0.7, 1.4, 2], deg: [0, 25, -15, 10] };
export const CHANNEL_DEG: [number, number] = [0, 60];

export const LEGS_RIG: Joint[] = [
  { name: 'hips', parent: null, t: [0, 1, 0] },
  { name: 'leg_l', parent: 'hips', t: [0.12, -0.1, 0] },
  { name: 'leg_r', parent: 'hips', t: [-0.12, -0.1, 0] },
];
export const KICK: Track = { bone: 'leg_l', axis: 'X', times: [0, 0.8, 2], deg: [0, 45, -30] };
export const TARGET_TABLE = ['hips', 'leg_l', 'leg_r'];
export const SOURCE_TABLE = ['hips', 'leg_r', 'leg_l'];

export const MIXAMO_RIG: Joint[] = [
  { name: 'mixamorig:Hips', parent: null, t: [0, 1, 0] },
  { name: 'mixamorig:Spine', parent: 'mixamorig:Hips', t: [0, 0.3, 0] },
  { name: 'mixamorig:Head', parent: 'mixamorig:Spine', t: [0, 0.4, 0] },
  { name: 'mixamorig:LeftUpLeg', parent: 'mixamorig:Hips', t: [0.12, -0.1, 0] },
  { name: 'mixamorig:RightUpLeg', parent: 'mixamorig:Hips', t: [-0.12, -0.1, 0] },
];
export const PROFILE_IDS: Record<string, string> = {
  hips: 'mixamorig:Hips', spine: 'mixamorig:Spine', head: 'mixamorig:Head', upper_leg_l: 'mixamorig:LeftUpLeg', upper_leg_r: 'mixamorig:RightUpLeg',
};
export const MIXAMO_WALK: Track = { bone: 'mixamorig:Spine', axis: 'Z', times: [0, 1, 2], deg: [0, 30, -20] };

const restAt = (joints: readonly Joint[], name: string): Vec3 => {
  const out: Vec3 = [0, 0, 0];
  for (let j = joints.find((x) => x.name === name); j; j = joints.find((x) => x.name === j!.parent)) j.t.forEach((v, c) => { out[c] = out[c]! + v; });
  return out;
};

export function rigGlb(rig: Rig): Buffer {
  const w = new GlbWriter();
  const at = (name: string): number => rig.table.indexOf(name);
  const joint = (name: string): Joint => rig.joints.find((j) => j.name === name)!;
  const positions: number[][] = []; const normals: number[][] = []; const joints: number[][] = []; const weights: number[][] = []; const triangles: number[][] = [];
  for (const name of rig.table) {
    const base = positions.length; const c = restAt(rig.joints, name);
    for (const sx of [-1, 1]) for (const sy of [-1, 1]) for (const sz of [-1, 1]) {
      positions.push([c[0] + 0.05 * sx, c[1] + 0.05 * sy, c[2] + 0.05 * sz]);
      normals.push([sx, sy, sz].map((x) => x / Math.sqrt(3)));
      joints.push([at(name), 0, 0, 0]); weights.push([1, 0, 0, 0]);
    }
    for (const [a, b, cc, d] of [[0, 1, 3, 2], [4, 6, 7, 5], [0, 4, 5, 1], [2, 3, 7, 6], [0, 2, 6, 4], [1, 5, 7, 3]] as const) triangles.push([base + a, base + b, base + cc], [base + a, base + cc, base + d]);
  }
  const attributes = {
    POSITION: w.accessor(positions, 'VEC3', 5126, true), NORMAL: w.accessor(normals, 'VEC3'),
    JOINTS_0: w.accessor(joints, 'VEC4', 5121), WEIGHTS_0: w.accessor(weights, 'VEC4'),
  };
  const indices = w.accessor(triangles.flat().map((i) => [i]), 'SCALAR', 5125);
  const ibm = w.accessor(rig.table.map((name) => { const c = restAt(rig.joints, name); return [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, -c[0], -c[1], -c[2], 1]; }), 'MAT4');
  w.json.nodes = [
    ...rig.table.map((name) => {
      const children = rig.joints.filter((j) => j.parent === name).map((j) => at(j.name));
      return { name, translation: joint(name).t, ...(children.length ? { children } : {}) };
    }),
    { name: 'body', mesh: 0, skin: 0 },
  ];
  w.json.scenes = [{ nodes: [...rig.joints.filter((j) => j.parent === null).map((j) => at(j.name)), rig.table.length] }];
  w.json.meshes = [{ name: 'body', primitives: [{ attributes, indices, mode: 4 }] }];
  w.json.skins = [{ name: 'body', joints: rig.table.map(at), inverseBindMatrices: ibm }];
  const samplers = rig.tracks.map((tr) => ({
    input: w.accessor(tr.times.map((t) => [t]), 'SCALAR', 5126, true),
    output: w.accessor(tr.deg.map((d) => axisAngle(tr.axis, d)), 'VEC4'),
    interpolation: 'LINEAR',
  }));
  w.json.animations = [{ name: rig.clip, samplers, channels: rig.tracks.map((tr, k) => ({ sampler: k, target: { node: at(tr.bone), path: 'rotation' } })) }];
  w.json.asset = { version: '2.0', generator: rig.generator };
  return w.bytes();
}

export function clipWorlds(glb: Buffer, clip: string | null, t: number): Map<string, Matrix> {
  const g = readGlb(glb);
  const worlds = worldMatrices(g, clip === null ? [] : animationNamed(g, clip) ?? [], t);
  const nodes = g.json.nodes as { name: string }[];
  return new Map(nodes.map((n, i) => [n.name, worlds.get(i) ?? IDENTITY]));
}

const lerpKeys = (times: readonly number[], values: readonly number[], t: number): number => {
  if (t <= times[0]!) return values[0]!;
  if (t >= times[times.length - 1]!) return values[values.length - 1]!;
  let k = 0;
  while (times[k + 1]! < t) k++;
  return values[k]! + ((values[k + 1]! - values[k]!) * (t - times[k]!)) / (times[k + 1]! - times[k]!);
};
const keyedAngle = (glb: Buffer, t: number): number => {
  const g = readGlb(glb);
  const anim = (g.json.animations as { samplers: { input: number; output: number }[] }[])[0]!;
  const s = anim.samplers[0]!;
  const times = readAccessor(g, s.input).map((r) => r[0]!);
  const deg = readAccessor(g, s.output).map((q) => (2 * Math.atan2(q[2]!, q[3]!) * 180) / Math.PI);
  return lerpKeys(times, deg, t);
};
export const channelDeg = (t: number): number => lerpKeys([0, SPAN_S], CHANNEL_DEG, t);

export type Blend = 'add' | 'replace';
export function spineWorld(glb: Buffer, t: number, blend: Blend): Matrix {
  const hips = clipWorlds(glb, null, t).get('hips')!;
  const deg = blend === 'add' ? keyedAngle(glb, t) + channelDeg(t) : channelDeg(t);
  const spine = SPINE_RIG.find((j) => j.name === 'spine')!;
  return multiply(hips, trs(spine.t, axisAngle('Z', deg) as Quat, [1, 1, 1]));
}

export function matrixFailures(address: string, at: string, got: number[] | null, want: Matrix): string[] {
  if (!got || got.length !== 16 || got.some((x) => !Number.isFinite(x))) return [`${address} at ${at}: its world reads ${JSON.stringify(got)}, not 16 numbers`];
  const d = Math.max(...want.map((x, k) => Math.abs(got[k]! - x)));
  return d <= TOLERANCE ? [] : [`${address} at ${at}: its world ${JSON.stringify(got.map((x) => +x.toFixed(7)))} is off the f64 reference ${JSON.stringify(want.map((x) => +x.toFixed(7)))} by ${d}`];
}

export function skinnedAt(glb: Buffer, clip: string | null, t: number): number[][] {
  const g = readGlb(glb);
  const worlds = worldMatrices(g, clip === null ? [] : animationNamed(g, clip) ?? [], t);
  const skin = g.json.skins[0] as { joints: number[]; inverseBindMatrices: number };
  const ibm = readAccessor(g, skin.inverseBindMatrices);
  const palette = skin.joints.map((j, k) => multiply(worlds.get(j)!, ibm[k]!));
  const prim = g.json.meshes[0].primitives[0] as { attributes: Record<string, number> };
  const joints = readAccessor(g, prim.attributes['JOINTS_0']!);
  return readAccessor(g, prim.attributes['POSITION']!).map((p, v) => {
    const m = palette[joints[v]![0]!]!;
    return [0, 1, 2].map((r) => m[r]! * p[0]! + m[4 + r]! * p[1]! + m[8 + r]! * p[2]! + m[12 + r]!);
  });
}
