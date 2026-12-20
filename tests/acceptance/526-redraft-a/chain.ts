import { GlbWriter, IDENTITY, multiply, readAccessor, trs, type Glb, type Matrix, type Quat, type Vec3 } from '../1988/glb.ts';

export const CHAIN_ITEM = 'rig';
export const CHAIN_ASSET = 'chain';
export const BEND = 'bend';
export const CHAIN = ['first', 'second', 'third'] as const;
export type Joint = (typeof CHAIN)[number];
export const NODE_TRANSLATION: Record<Joint, Vec3> = { first: [1, 0, 0], second: [0, 1, 0], third: [0, 0, 1] };
export const JOINTS_LISTED: Joint[] = ['third', 'second', 'first'];
export const CHAIN_FPS = 24;
export const CHAIN_FRAMES = 48;
export const CHAIN_TOLERANCE = 1e-6;
const KEY_TIMES = [0, 0.5, 1, 1.5, 2];
const KEY_DEG = [20, 80, -35, 130, 40];
const AXIS: Vec3 = [1, 2, 3];

const unit = (a: Vec3): Vec3 => { const l = Math.hypot(...a); return [a[0] / l, a[1] / l, a[2] / l]; };
const turn = (deg: number): Quat => { const h = (deg * Math.PI) / 360; const a = unit(AXIS); return [a[0] * Math.sin(h), a[1] * Math.sin(h), a[2] * Math.sin(h), Math.cos(h)]; };
const translate = (t: Vec3): Matrix => trs(t, [0, 0, 0, 1], [1, 1, 1]);

function boxAround(c: Vec3, r: number): { p: number[][]; n: number[][]; tri: number[] } {
  const p: number[][] = []; const n: number[][] = []; const tri: number[] = [];
  for (let axis = 0; axis < 3; axis++) for (const side of [-1, 1]) {
    const u = (axis + 1) % 3; const v = (axis + 2) % 3; const base = p.length;
    for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
      const q = [...c]; q[axis] = c[axis]! + side * r; q[u] = c[u]! + a! * r; q[v] = c[v]! + b! * r;
      const normal = [0, 0, 0]; normal[axis] = side;
      p.push(q); n.push(normal);
    }
    tri.push(...(side > 0 ? [base, base + 1, base + 2, base, base + 2, base + 3] : [base, base + 2, base + 1, base, base + 3, base + 2]));
  }
  return { p, n, tri };
}

export function chainGlb(): Buffer {
  const w = new GlbWriter();
  const bind = bindWorlds();
  const positions: number[][] = []; const normals: number[][] = []; const joints: number[][] = []; const weights: number[][] = []; const indices: number[][] = [];
  for (const joint of CHAIN) {
    const m = bind.get(joint)!;
    const box = boxAround([m[12]!, m[13]!, m[14]!], 0.1);
    const base = positions.length;
    positions.push(...box.p); normals.push(...box.n);
    for (let k = 0; k < box.p.length; k++) { joints.push([JOINTS_LISTED.indexOf(joint), 0, 0, 0]); weights.push([1, 0, 0, 0]); }
    indices.push(...box.tri.map((i) => [i + base]));
  }
  const attributes = {
    POSITION: w.accessor(positions, 'VEC3', 5126, true), NORMAL: w.accessor(normals, 'VEC3'),
    JOINTS_0: w.accessor(joints, 'VEC4', 5121), WEIGHTS_0: w.accessor(weights, 'VEC4'),
  };
  const ibm = w.accessor(JOINTS_LISTED.map((j) => { const m = bind.get(j)!; return [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, -m[12]!, -m[13]!, -m[14]!, 1]; }), 'MAT4');
  w.json.nodes = [
    { name: 'first', translation: NODE_TRANSLATION.first, children: [1] },
    { name: 'second', translation: NODE_TRANSLATION.second, children: [2] },
    { name: 'third', translation: NODE_TRANSLATION.third },
    { name: 'links', mesh: 0, skin: 0 },
  ];
  w.json.scenes = [{ nodes: [0, 3] }];
  w.json.meshes = [{ name: 'links', primitives: [{ attributes, indices: w.accessor(indices, 'SCALAR', 5125), mode: 4 }] }];
  w.json.skins = [{ name: 'links', joints: JOINTS_LISTED.map((j) => CHAIN.indexOf(j)), inverseBindMatrices: ibm }];
  const input = w.accessor(KEY_TIMES.map((t) => [t]), 'SCALAR', 5126, true);
  const output = w.accessor(KEY_DEG.map(turn), 'VEC4');
  w.json.animations = [{ name: BEND, samplers: [{ input, output, interpolation: 'LINEAR' }], channels: [{ sampler: 0, target: { node: CHAIN.indexOf('third'), path: 'rotation' } }] }];
  w.json.asset = { version: '2.0', generator: 'deepbuild acceptance 526 redraft a: the three-joint chain' };
  return w.bytes();
}

function bindWorlds(): Map<Joint, Matrix> {
  const out = new Map<Joint, Matrix>();
  let parent = IDENTITY;
  for (const j of CHAIN) { parent = multiply(parent, translate(NODE_TRANSLATION[j])); out.set(j, parent); }
  return out;
}

function slerpShorter(a: number[], b: number[], f: number): number[] {
  const d = a.reduce((s, x, i) => s + x * b[i]!, 0);
  const to = d < 0 ? b.map((x) => -x) : b;
  const theta = Math.acos(Math.min(1, Math.abs(d)));
  if (theta < 1e-12) return [...a];
  const s = Math.sin(theta);
  return a.map((x, i) => x * (Math.sin((1 - f) * theta) / s) + to[i]! * (Math.sin(f * theta) / s));
}

export function keyedRotation(g: Glb, t: number): number[] {
  const s = g.json.animations[0].samplers[0];
  const times = readAccessor(g, s.input).map((r) => r[0]!);
  const values = readAccessor(g, s.output);
  if (t <= times[0]!) return values[0]!;
  if (t >= times[times.length - 1]!) return values[values.length - 1]!;
  let k = 0;
  while (times[k + 1]! <= t) k++;
  return slerpShorter(values[k]!, values[k + 1]!, (t - times[k]!) / (times[k + 1]! - times[k]!));
}

export type Locals = Record<Joint, Matrix>;

export function referenceLocals(g: Glb, t: number): Locals {
  return { first: translate(NODE_TRANSLATION.first), second: translate(NODE_TRANSLATION.second), third: trs(NODE_TRANSLATION.third, keyedRotation(g, t), [1, 1, 1]) };
}

export function worldsOf(locals: Locals): Record<Joint, Matrix> {
  const first = locals.first; const second = multiply(first, locals.second);
  return { first, second, third: multiply(second, locals.third) };
}

function invertRigid(m: Matrix): Matrix {
  const out = new Array<number>(16).fill(0);
  for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) out[c * 4 + r] = m[r * 4 + c]!;
  for (let r = 0; r < 3; r++) out[12 + r] = -(out[r]! * m[12]! + out[4 + r]! * m[13]! + out[8 + r]! * m[14]!);
  out[15] = 1;
  return out;
}

const gap = (a: Matrix, b: Matrix): number => Math.max(...a.map((x, k) => Math.abs(x - b[k]!)));
const shownMatrix = (m: Matrix): string => JSON.stringify(m.map((x) => +x.toFixed(7)));

export function chainFailures(got: Record<Joint, Matrix | null>, reference: Locals, what: string): string[] {
  const out: string[] = [];
  const want = worldsOf(reference);
  for (const j of CHAIN) {
    const m = got[j];
    if (m === null) { out.push(`${what}: joint ${j}'s world is not 16 finite numbers`); continue; }
    const d = gap(m, want[j]);
    if (!(d <= CHAIN_TOLERANCE)) out.push(`${what}: joint ${j}'s world is ${shownMatrix(m)}, the f64 reference ${shownMatrix(want[j])} (off by ${d})`);
  }
  if (CHAIN.some((j) => got[j] === null)) return out;
  const parentOf: Record<Joint, Matrix> = { first: IDENTITY, second: got.first!, third: got.second! };
  for (const j of CHAIN) {
    const own = multiply(invertRigid(parentOf[j]), got[j]!);
    const d = gap(own, reference[j]);
    const said = j === 'third' ? 'its keyed rotation at its node translation' : `its node translation ${JSON.stringify(NODE_TRANSLATION[j])}`;
    if (!(d <= CHAIN_TOLERANCE)) out.push(`${what}: joint ${j}'s own transform is ${shownMatrix(own)}, not ${said} ${shownMatrix(reference[j])} (off by ${d})`);
  }
  return out;
}

export const chainTime = (n: number): number => n / CHAIN_FPS;
