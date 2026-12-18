import { GlbWriter, animationNamed, axisAngle, multiply, readAccessor, readGlb, worldMatrices, type Glb, type Matrix, type Quat, type Vec3 } from '../1988/glb.ts';

export const VERTICES = 10_000;
export const FIGURE_ITEM = 'walker';
export const FIGURE_ASSET = 'figure';
export const WALK = 'walk';
export const MESH_NODE = 'body';
export const FPS = 20;
export const TIMES = 20;
export const PLAYED = Array.from({ length: TIMES }, (_, n) => n);
export const SOUGHT = [13, 2, 17, 8, 0, 19, 5, 11, 3, 15, 9, 1, 18, 6, 12, 4, 16, 10, 7, 14];
export const BLUR_FRAME = 10;
export const BLUR_SAMPLES = 8;
export const VERTEX_TOLERANCE_M = 1e-5;
export const PASSES_OF_ONE_TIME = ['prepass', 'color', 'cascade.0', 'cascade.1', 'cascade.2', 'local.spot_a.', 'local.spot_b.'];
export const CAMERA = { position: [0, 2.1, 0.25] as Vec3, target: [0, 1, 0] as Vec3, near: 0.1, fov: 90 };
export const SUN = { cascades: 3, split: 0.5, shadow_far: 2.4 };
export const SPOTS: Record<string, Vec3> = { spot_a: [0.4, 3.5, 0.2], spot_b: [-0.4, 3.5, -0.2] };
export const SPOT_OUTER_DEG = 45;

const RING = 8;
const KEYS = 8;
const CYCLE_S = 1;

interface Bone { name: string; parent: number | null; t: Vec3; segment: Vec3; radius: number }
const BONES: Bone[] = [
  { name: 'hips', parent: null, t: [0, 0.94, 0], segment: [0, 0.2, 0], radius: 0.13 },
  { name: 'spine', parent: 0, t: [0, 0.2, 0], segment: [0, 0.4, 0], radius: 0.14 },
  { name: 'head', parent: 1, t: [0, 0.45, 0], segment: [0, 0.22, 0], radius: 0.09 },
  { name: 'arm_l', parent: 1, t: [0.2, 0.35, 0], segment: [0, -0.55, 0], radius: 0.04 },
  { name: 'arm_r', parent: 1, t: [-0.2, 0.35, 0], segment: [0, -0.55, 0], radius: 0.04 },
  { name: 'thigh_l', parent: 0, t: [0.1, -0.05, 0], segment: [0, -0.45, 0], radius: 0.06 },
  { name: 'shin_l', parent: 5, t: [0, -0.45, 0], segment: [0, -0.43, 0], radius: 0.05 },
  { name: 'foot_l', parent: 6, t: [0, -0.43, 0], segment: [0, 0.02, 0.15], radius: 0.03 },
  { name: 'thigh_r', parent: 0, t: [-0.1, -0.05, 0], segment: [0, -0.45, 0], radius: 0.06 },
  { name: 'shin_r', parent: 8, t: [0, -0.45, 0], segment: [0, -0.43, 0], radius: 0.05 },
  { name: 'foot_r', parent: 9, t: [0, -0.43, 0], segment: [0, 0.02, 0.15], radius: 0.03 },
];
export const FIGURE_BONES = BONES.map((b) => b.name);

const add = (a: Vec3, b: Vec3): Vec3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const scale = (a: Vec3, k: number): Vec3 => [a[0] * k, a[1] * k, a[2] * k];
const cross = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (a: Vec3): Vec3 => scale(a, 1 / Math.hypot(...a));

function bindPosition(b: number): Vec3 {
  const bone = BONES[b]!;
  return bone.parent === null ? bone.t : add(bindPosition(bone.parent), bone.t);
}

function swing(name: string, t: number): Quat {
  const s = Math.sin(2 * Math.PI * t);
  const knee = Math.sin(2 * Math.PI * t - 0.8);
  const arm = Math.sin(2 * Math.PI * t + 0.6);
  switch (name) {
    case 'thigh_l': return axisAngle('X', 25 * s);
    case 'thigh_r': return axisAngle('X', -25 * s);
    case 'shin_l': return axisAngle('X', 30 * Math.max(0, knee));
    case 'shin_r': return axisAngle('X', 30 * Math.max(0, -knee));
    case 'arm_l': return axisAngle('X', -20 * arm);
    case 'arm_r': return axisAngle('X', 20 * arm);
    default: return axisAngle('Y', 6 * arm);
  }
}
const SWUNG = ['spine', 'arm_l', 'arm_r', 'thigh_l', 'shin_l', 'thigh_r', 'shin_r'];

export function figureGlb(): Buffer {
  const w = new GlbWriter();
  const positions: number[][] = []; const normals: number[][] = []; const joints: number[][] = []; const weights: number[][] = []; const indices: number[][] = [];
  const rings = VERTICES / RING;
  BONES.forEach((bone, b) => {
    const count = Math.floor(rings / BONES.length) + (b < rings % BONES.length ? 1 : 0);
    const from = bindPosition(b); const d = unit(bone.segment);
    const u = unit(cross(d, Math.abs(d[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0])); const v = cross(d, u);
    const base = positions.length;
    for (let r = 0; r < count; r++) {
      const s = count > 1 ? r / (count - 1) : 0.5;
      const centre = add(from, scale(bone.segment, s));
      for (let k = 0; k < RING; k++) {
        const a = (2 * Math.PI * k) / RING;
        const radial = add(scale(u, Math.cos(a)), scale(v, Math.sin(a)));
        positions.push(add(centre, scale(radial, bone.radius))); normals.push(radial);
        if (bone.parent !== null && s < 0.25) { joints.push([b, bone.parent, 0, 0]); weights.push([0.5 + 2 * s, 0.5 - 2 * s, 0, 0]); }
        else { joints.push([b, 0, 0, 0]); weights.push([1, 0, 0, 0]); }
      }
    }
    for (let r = 0; r + 1 < count; r++) for (let k = 0; k < RING; k++) {
      const p = base + r * RING + k; const q = base + r * RING + ((k + 1) % RING);
      indices.push([p], [q], [p + RING], [q], [q + RING], [p + RING]);
    }
  });
  const attributes = {
    POSITION: w.accessor(positions, 'VEC3', 5126, true), NORMAL: w.accessor(normals, 'VEC3'),
    JOINTS_0: w.accessor(joints, 'VEC4', 5121), WEIGHTS_0: w.accessor(weights, 'VEC4'),
  };
  const ibm = w.accessor(BONES.map((_, b) => { const p = bindPosition(b); return [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, -p[0], -p[1], -p[2], 1]; }), 'MAT4');
  w.json.nodes = [
    ...BONES.map((bone, b) => {
      const children = BONES.flatMap((c, k) => (c.parent === b ? [k] : []));
      return { name: bone.name, translation: bone.t, ...(children.length ? { children } : {}) };
    }),
    { name: MESH_NODE, mesh: 0, skin: 0 },
  ];
  w.json.scenes = [{ nodes: [0, BONES.length] }];
  w.json.meshes = [{ name: MESH_NODE, primitives: [{ attributes, indices: w.accessor(indices, 'SCALAR', 5125), mode: 4 }] }];
  w.json.skins = [{ name: MESH_NODE, joints: BONES.map((_, b) => b), inverseBindMatrices: ibm }];
  const keyTimes = Array.from({ length: KEYS + 1 }, (_, k) => (k * CYCLE_S) / KEYS);
  const at = (k: number): number => (k === KEYS ? 0 : keyTimes[k]!);
  const input = w.accessor(keyTimes.map((t) => [t]), 'SCALAR', 5126, true);
  const samplers: object[] = []; const channels: object[] = [];
  for (const name of SWUNG) {
    samplers.push({ input, output: w.accessor(keyTimes.map((_, k) => swing(name, at(k))), 'VEC4'), interpolation: 'LINEAR' });
    channels.push({ sampler: samplers.length - 1, target: { node: FIGURE_BONES.indexOf(name), path: 'rotation' } });
  }
  samplers.push({ input, output: w.accessor(keyTimes.map((_, k) => [0, 0.94 + 0.01 * Math.cos(4 * Math.PI * at(k)), 0]), 'VEC3'), interpolation: 'LINEAR' });
  channels.push({ sampler: samplers.length - 1, target: { node: 0, path: 'translation' } });
  w.json.animations = [{ name: WALK, samplers, channels }];
  w.json.asset = { version: '2.0', generator: 'deepbuild acceptance 526 redraft a: the walking figure' };
  return w.bytes();
}

export interface Entry { node: string; primitive: number; positions: number[][] }

export function skinnedReference(glb: Buffer, t: number): Entry[] {
  const g: Glb = readGlb(glb);
  const worlds = worldMatrices(g, animationNamed(g, WALK) ?? [], ((t % CYCLE_S) + CYCLE_S) % CYCLE_S);
  const skin = g.json.skins[0]; const prim = g.json.meshes[0].primitives[0];
  const ibm = readAccessor(g, skin.inverseBindMatrices);
  const palette: Matrix[] = (skin.joints as number[]).map((node, j) => multiply(worlds.get(node)!, ibm[j]!));
  const read = (name: string): number[][] => readAccessor(g, prim.attributes[name]);
  const [pos, js, ws] = ['POSITION', 'JOINTS_0', 'WEIGHTS_0'].map(read) as number[][][];
  const positions = pos!.map((p, v) => {
    const sum = ws![v]!.reduce((a, b) => a + b, 0);
    const out = [0, 0, 0];
    js![v]!.forEach((j, k) => {
      const wt = ws![v]![k]! / sum;
      if (wt === 0) return;
      const m = palette[j]!;
      for (let r = 0; r < 3; r++) out[r]! += wt * (m[r]! * p[0]! + m[4 + r]! * p[1]! + m[8 + r]! * p[2]! + m[12 + r]!);
    });
    return out;
  });
  return [{ node: MESH_NODE, primitive: 0, positions }];
}

export function positionFailures(got: Entry[], want: Entry[], what: string): string[] {
  if (got.length !== want.length) return [`${what}: ${got.length} skinned primitives, ${want.length} wanted (${want.map((e) => `${e.node}/${e.primitive}`).join(', ')})`];
  const out: string[] = [];
  got.forEach((g, e) => {
    const w = want[e]!;
    if (g.node !== w.node || g.primitive !== w.primitive) { out.push(`${what}: primitive ${e} is ${g.node}/${g.primitive}, ${w.node}/${w.primitive} wanted`); return; }
    if (g.positions.length !== w.positions.length) { out.push(`${what}: ${g.node}/${g.primitive} has ${g.positions.length} vertices, ${w.positions.length} wanted`); return; }
    let off = 0;
    g.positions.forEach((p, v) => {
      const d = Math.max(...w.positions[v]!.map((x, c) => Math.abs((p[c] ?? NaN) - x)));
      if (d <= VERTEX_TOLERANCE_M) return;
      if (off < 3) out.push(`${what}: ${g.node}/${g.primitive} vertex ${v} is ${JSON.stringify(p)}, ${JSON.stringify(w.positions[v]!.map((x) => +x.toFixed(7)))} wanted (off by ${d} m)`);
      off++;
    });
    if (off > 3) out.push(`${what}: ${off} of ${w.positions.length} vertices off by more than ${VERTEX_TOLERANCE_M} m`);
  });
  return out;
}

export interface SkinRow { pass: string; item: string; vertices: number }

export function paletteCountFailures(rows: SkinRow[], times: number, what: string): string[] {
  const mine = rows.filter((r) => r.item === FIGURE_ITEM);
  const total = mine.reduce((a, r) => a + r.vertices, 0);
  const wanted = VERTICES * times;
  if (total === wanted && mine.length === times) return [];
  const passes = mine.map((r) => `${r.pass} ${r.vertices}`).join(', ') || 'none';
  return [`${what}: ${total} vertices of ${FIGURE_ITEM} through the palette in ${mine.length} encoded draws or dispatches, ${wanted} wanted in ${times} (one per evaluated time); by pass: ${passes}`];
}

export const frameTime = (n: number): number => n / FPS;

export interface Reached { frame: number; from: number | null }
export const playedOrder = (): Reached[] => PLAYED.map((n, i) => ({ frame: n, from: i === 0 ? null : PLAYED[i - 1]! }));
export const soughtOrder = (): Reached[] => SOUGHT.map((n, i) => ({ frame: n, from: i === 0 ? null : SOUGHT[i - 1]! }));
export const reachedLabel = (run: 'played' | 'sought', r: Reached): string =>
  `${run} frame ${r.frame} (t ${frameTime(r.frame)} s${r.from === null ? ', the first drawn' : run === 'sought' ? `, reached by a seek from frame ${r.from}` : `, played on from frame ${r.from}`})`;
