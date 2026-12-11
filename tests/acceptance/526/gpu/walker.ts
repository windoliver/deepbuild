import { GlbWriter, animationNamed, axisAngle, multiply, quatMultiply, readAccessor, readGlb, worldMatrices, type Glb, type Matrix, type Quat, type Vec3 } from '../../1988/glb.ts';

type Axis = 'X' | 'Y' | 'Z';
interface Joint { name: string; parent: number | null; at: Vec3; end: Vec3; radius: number; swing: [Axis, number, number] }

const BODY: [string, string | null, Vec3, Vec3, number, [Axis, number, number]][] = [
  ['hips', null, [0, 1, 0], [0, 1.2, 0], 0.12, ['Y', 4, 0]],
  ['spine', 'hips', [0, 1.2, 0], [0, 1.4, 0], 0.11, ['Y', 6, 0]],
  ['chest', 'spine', [0, 1.4, 0], [0, 1.6, 0], 0.13, ['Y', -6, 0]],
  ['head', 'chest', [0, 1.6, 0], [0, 1.82, 0], 0.09, ['X', 4, 0.5]],
  ['upper_arm_l', 'chest', [0.2, 1.45, 0], [0.2, 1.2, 0], 0.04, ['X', 25, 0.5]],
  ['forearm_l', 'upper_arm_l', [0.2, 1.2, 0], [0.2, 0.95, 0], 0.035, ['X', -15, 0.75]],
  ['upper_arm_r', 'chest', [-0.2, 1.45, 0], [-0.2, 1.2, 0], 0.04, ['X', 25, 0]],
  ['forearm_r', 'upper_arm_r', [-0.2, 1.2, 0], [-0.2, 0.95, 0], 0.035, ['X', -15, 0.25]],
  ['thigh_l', 'hips', [0.1, 0.95, 0], [0.1, 0.5, 0], 0.06, ['X', -30, 0]],
  ['shin_l', 'thigh_l', [0.1, 0.5, 0], [0.1, 0.08, 0], 0.05, ['X', 25, 0.25]],
  ['foot_l', 'shin_l', [0.1, 0.08, 0], [0.1, 0.03, 0.15], 0.04, ['X', 10, 0.5]],
  ['thigh_r', 'hips', [-0.1, 0.95, 0], [-0.1, 0.5, 0], 0.06, ['X', -30, 0.5]],
  ['shin_r', 'thigh_r', [-0.1, 0.5, 0], [-0.1, 0.08, 0], 0.05, ['X', 25, 0.75]],
  ['foot_r', 'shin_r', [-0.1, 0.08, 0], [-0.1, 0.03, 0.15], 0.04, ['X', 10, 0]],
];
export const BODY_BONES = BODY.map(([name]) => name);
export const SPAN_S = 1;
const KEYS = 8;

function skeleton(bones: number): Joint[] {
  const joints: Joint[] = BODY.map(([name, parent, at, end, radius, swing]) => ({ name, parent: parent === null ? null : BODY.findIndex(([n]) => n === parent), at, end, radius, swing }));
  for (let k = 0; joints.length < bones; k++) {
    const at: Vec3 = [0.02 * (Math.floor(k / 8) - 5), 0.98, -0.1 - 0.005 * (k % 8)];
    joints.push({ name: `tail_${k}`, parent: k % 8 === 0 ? 0 : joints.length - 1, at, end: [at[0], 0.98, at[2] - 0.005], radius: 0.01, swing: ['Y', 3, (k % 16) / 16] });
  }
  return joints;
}

const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (a: Vec3): Vec3 => { const l = Math.hypot(...a); return [a[0] / l, a[1] / l, a[2] / l]; };

function frameOf(d: Vec3): [Vec3, Vec3] {
  const helper: Vec3 = Math.abs(d[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0];
  const u = unit(cross(d, helper));
  return [u, unit(cross(d, u))];
}

const swingAt = (j: Joint, t: number): Quat => axisAngle(j.swing[0], j.swing[1] * Math.sin(2 * Math.PI * (t / SPAN_S + j.swing[2])));

export interface Character { glb: Buffer; bones: string[]; vertices: number }

export function walker(o: { vertices: number; bones?: number }): Character {
  const joints = skeleton(o.bones ?? BODY.length);
  const w = new GlbWriter();
  const positions: number[][] = []; const normals: number[][] = []; const tangents: number[][] = []; const uvs: number[][] = [];
  const influences: number[][] = []; const weights: number[][] = []; const triangles: number[][] = [];
  joints.forEach((j, b) => {
    const n = Math.floor(o.vertices / joints.length) + (b < o.vertices % joints.length ? 1 : 0);
    const d = unit(sub(j.end, j.at)); const [u, v] = frameOf(d); const len = Math.hypot(...sub(j.end, j.at));
    const rings = Math.ceil(n / 8); const base = positions.length;
    for (let k = 0; k < n; k++) {
      const ring = Math.floor(k / 8); const a = ((k % 8) * Math.PI) / 4; const s = rings > 1 ? ring / (rings - 1) : 0.5;
      const radial: Vec3 = [Math.cos(a) * u[0] + Math.sin(a) * v[0], Math.cos(a) * u[1] + Math.sin(a) * v[1], Math.cos(a) * u[2] + Math.sin(a) * v[2]];
      const around: Vec3 = [-Math.sin(a) * u[0] + Math.cos(a) * v[0], -Math.sin(a) * u[1] + Math.cos(a) * v[1], -Math.sin(a) * u[2] + Math.cos(a) * v[2]];
      positions.push([0, 1, 2].map((c) => j.at[c]! + s * len * d[c]! + j.radius * radial[c]!));
      normals.push(radial); tangents.push([...around, 1]); uvs.push([(k % 8) / 8, s]);
      if (j.parent !== null && s < 0.25) { influences.push([b, j.parent, 0, 0]); weights.push([0.5 + 2 * s, 0.5 - 2 * s, 0, 0]); }
      else { influences.push([b, 0, 0, 0]); weights.push([1, 0, 0, 0]); }
    }
    for (let r = 0; r + 1 < Math.floor(n / 8); r++) for (let k = 0; k < 8; k++) {
      const p = base + r * 8 + k; const q = base + r * 8 + ((k + 1) % 8);
      triangles.push([p, q, p + 8], [q, q + 8, p + 8]);
    }
  });
  const attributes = {
    POSITION: w.accessor(positions, 'VEC3', 5126, true), NORMAL: w.accessor(normals, 'VEC3'), TANGENT: w.accessor(tangents, 'VEC4'),
    TEXCOORD_0: w.accessor(uvs, 'VEC2'), JOINTS_0: w.accessor(influences, 'VEC4', 5123), WEIGHTS_0: w.accessor(weights, 'VEC4'),
  };
  const indices = w.accessor(triangles.flat().map((i) => [i]), 'SCALAR', 5125);
  const ibm = w.accessor(joints.map((j) => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, -j.at[0], -j.at[1], -j.at[2], 1]), 'MAT4');
  w.json.nodes = [
    ...joints.map((j, i) => {
      const from = j.parent === null ? [0, 0, 0] : joints[j.parent]!.at;
      const children = joints.flatMap((c, k) => (c.parent === i ? [k] : []));
      return { name: j.name, translation: [0, 1, 2].map((c) => j.at[c]! - from[c]!), ...(children.length ? { children } : {}) };
    }),
    { name: 'body', mesh: 0, skin: 0, translation: [0, 0, 5], rotation: axisAngle('Y', 90) },
  ];
  w.json.scenes = [{ nodes: [0, joints.length] }];
  w.json.meshes = [{ name: 'body', primitives: [{ attributes, indices, mode: 4 }] }];
  w.json.skins = [{ name: 'body', joints: joints.map((_, i) => i), inverseBindMatrices: ibm, skeleton: 0 }];
  const times = Array.from({ length: KEYS + 1 }, (_, k) => [(k * SPAN_S) / KEYS]);
  const input = w.accessor(times, 'SCALAR', 5126, true);
  const samplers: object[] = []; const channels: object[] = [];
  joints.forEach((j, i) => {
    const keys = times.map(([t], k) => swingAt(j, k === KEYS ? 0 : t!));
    samplers.push({ input, output: w.accessor(keys, 'VEC4'), interpolation: 'LINEAR' });
    channels.push({ sampler: samplers.length - 1, target: { node: i, path: 'rotation' } });
  });
  const bob = times.map(([t], k) => [0, 1 + 0.02 * Math.cos(4 * Math.PI * (k === KEYS ? 0 : t!)), 0]);
  samplers.push({ input, output: w.accessor(bob, 'VEC3'), interpolation: 'LINEAR' });
  channels.push({ sampler: samplers.length - 1, target: { node: 0, path: 'translation' } });
  w.json.animations = [{ name: 'walk', samplers, channels }];
  w.json.asset = { version: '2.0', generator: 'deepbuild acceptance 526 gpu: the generated walker' };
  return { glb: w.bytes(), bones: joints.map((j) => j.name), vertices: positions.length };
}

export function mirroredStrip(): Character {
  const w = new GlbWriter();
  const positions: number[][] = []; const normals: number[][] = []; const tangents: number[][] = []; const uvs: number[][] = [];
  const influences: number[][] = []; const weights: number[][] = []; const triangles: number[][] = [];
  for (const side of [-1, 1]) {
    const base = positions.length;
    for (let r = 0; r <= 20; r++) for (let c = 0; c <= 5; c++) {
      const x = (side * c * 0.25) / 5; const y = r / 20;
      positions.push([x, y, 0]); normals.push([0, 0, 1]); uvs.push([(c * 0.25) / 5 / 0.25, y]);
      tangents.push([side, 0, 0, side]);
      const s = Math.min(1, Math.max(0, (y - 0.4) / 0.2));
      influences.push([0, 1, 0, 0]); weights.push([1 - s, s, 0, 0]);
    }
    for (let r = 0; r < 20; r++) for (let c = 0; c < 5; c++) {
      const p = base + r * 6 + c;
      triangles.push(side > 0 ? [p, p + 1, p + 7] : [p, p + 7, p + 1], side > 0 ? [p, p + 7, p + 6] : [p, p + 6, p + 7]);
    }
  }
  const attributes = {
    POSITION: w.accessor(positions, 'VEC3', 5126, true), NORMAL: w.accessor(normals, 'VEC3'), TANGENT: w.accessor(tangents, 'VEC4'),
    TEXCOORD_0: w.accessor(uvs, 'VEC2'), JOINTS_0: w.accessor(influences, 'VEC4', 5123), WEIGHTS_0: w.accessor(weights, 'VEC4'),
  };
  const indices = w.accessor(triangles.flat().map((i) => [i]), 'SCALAR', 5125);
  const ibm = w.accessor([[1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1], [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, -0.5, 0, 1]], 'MAT4');
  w.json.nodes = [
    { name: 'root', children: [1] },
    { name: 'mirror', translation: [0, 0.5, 0], scale: [-1, 1, 1] },
    { name: 'strip', mesh: 0, skin: 0 },
  ];
  w.json.scenes = [{ nodes: [0, 2] }];
  w.json.meshes = [{ name: 'strip', primitives: [{ attributes, indices, mode: 4 }] }];
  w.json.skins = [{ name: 'strip', joints: [0, 1], inverseBindMatrices: ibm, skeleton: 0 }];
  const times = Array.from({ length: KEYS + 1 }, (_, k) => [(k * SPAN_S) / KEYS]);
  const input = w.accessor(times, 'SCALAR', 5126, true);
  const keyed = (f: (t: number) => Quat): number[][] => times.map(([t], i) => f(i === KEYS ? 0 : t!));
  const root = keyed((t) => axisAngle('Y', 40 * Math.sin(2 * Math.PI * t)));
  const bend = keyed((t) => quatMultiply(axisAngle('X', 50 * Math.sin(2 * Math.PI * t)), axisAngle('Z', 20 * Math.cos(2 * Math.PI * t))));
  w.json.animations = [{
    name: 'bend',
    samplers: [{ input, output: w.accessor(root, 'VEC4'), interpolation: 'LINEAR' }, { input, output: w.accessor(bend, 'VEC4'), interpolation: 'LINEAR' }],
    channels: [{ sampler: 0, target: { node: 0, path: 'rotation' } }, { sampler: 1, target: { node: 1, path: 'rotation' } }],
  }];
  w.json.asset = { version: '2.0', generator: 'deepbuild acceptance 526 gpu: the mirrored strip' };
  return { glb: w.bytes(), bones: ['root', 'mirror'], vertices: positions.length };
}

export interface Posed { positions: Vec3[]; normals: Vec3[]; tangents: [number, number, number, number][] }

const local = (t: number): number => ((t % SPAN_S) + SPAN_S) % SPAN_S;

export function bonesAt(c: Character, clip: string, t: number): Map<string, Matrix> {
  const g = readGlb(c.glb);
  const worlds = worldMatrices(g, animationNamed(g, clip) ?? [], local(t));
  return new Map(c.bones.map((name, i) => [name, worlds.get(i)!]));
}

const apply3 = (m: Matrix, v: number[]): Vec3 => [0, 1, 2].map((r) => m[r]! * v[0]! + m[4 + r]! * v[1]! + m[8 + r]! * v[2]!) as Vec3;
function cofactor(m: Matrix): [Matrix, number] {
  const a = (r: number, c: number): number => m[c * 4 + r]!;
  const cof = (r: number, c: number): number => {
    const rs = [0, 1, 2].filter((x) => x !== r); const cs = [0, 1, 2].filter((x) => x !== c);
    const minor = a(rs[0]!, cs[0]!) * a(rs[1]!, cs[1]!) - a(rs[0]!, cs[1]!) * a(rs[1]!, cs[0]!);
    return (r + c) % 2 ? -minor : minor;
  };
  const out = new Array<number>(16).fill(0);
  for (let r = 0; r < 3; r++) for (let col = 0; col < 3; col++) out[col * 4 + r] = cof(r, col);
  const det = a(0, 0) * cof(0, 0) + a(0, 1) * cof(0, 1) + a(0, 2) * cof(0, 2);
  return [out, det];
}

export function skinnedAt(c: Character, clip: string, t: number): Posed {
  const g: Glb = readGlb(c.glb);
  const worlds = worldMatrices(g, animationNamed(g, clip) ?? [], local(t));
  const skin = g.json.skins[0]; const prim = g.json.meshes[0].primitives[0];
  const ibm = readAccessor(g, skin.inverseBindMatrices);
  const palette = (skin.joints as number[]).map((node, j) => multiply(worlds.get(node)!, ibm[j]!));
  const read = (name: string): number[][] => readAccessor(g, prim.attributes[name]);
  const [pos, nor, tan, js, ws] = ['POSITION', 'NORMAL', 'TANGENT', 'JOINTS_0', 'WEIGHTS_0'].map(read) as number[][][];
  const out: Posed = { positions: [], normals: [], tangents: [] };
  pos!.forEach((p, v) => {
    const m = new Array<number>(16).fill(0);
    js![v]!.forEach((j, k) => { const wt = ws![v]![k]!; if (wt !== 0) palette[j]!.forEach((x, e) => { m[e]! += wt * x; }); });
    out.positions.push([0, 1, 2].map((r) => m[r]! * p[0]! + m[4 + r]! * p[1]! + m[8 + r]! * p[2]! + m[12 + r]!) as Vec3);
    const [cof, det] = cofactor(m);
    const n = unit(apply3(cof, nor![v]!)); out.normals.push(n.map((x) => x * Math.sign(det)) as Vec3);
    const tt = unit(apply3(m, tan![v]!)); out.tangents.push([tt[0], tt[1], tt[2], tan![v]![3]!]);
  });
  return out;
}

export const sourceTangentW = (c: Character): number[] => {
  const g = readGlb(c.glb);
  return readAccessor(g, g.json.meshes[0].primitives[0].attributes.TANGENT).map((r) => r[3]!);
};
