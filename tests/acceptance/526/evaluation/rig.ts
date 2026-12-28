import { GlbWriter, IDENTITY, multiply, readAccessor, readGlb, trs, type Channel, type Glb, type Matrix } from '../../1988/glb.ts';

export type V3 = [number, number, number];
export type Q = [number, number, number, number];
export type { Glb, Matrix };

export interface NodeSpec { name: string; parent?: string; t?: V3; r?: Q; s?: V3 }
export interface Vert { p: V3; n: V3; w: [string, number][] }
export type Interpolation = 'STEP' | 'LINEAR' | 'CUBICSPLINE';
export interface Track { node: string; path: 'translation' | 'rotation' | 'scale'; times: number[]; values: number[][]; interpolation?: Interpolation }
export interface RigSpec { nodes: NodeSpec[]; joints: string[]; verts: Vert[]; tris: number[]; binds?: Record<string, V3>; animations: Record<string, Track[]> }

export const quat = (axis: V3, deg: number): Q => {
  const h = (deg * Math.PI) / 360;
  const n = Math.hypot(...axis);
  const s = Math.sin(h) / n;
  return [axis[0] * s, axis[1] * s, axis[2] * s, Math.cos(h)];
};
export const negQ = (q: Q): Q => [-q[0], -q[1], -q[2], -q[3]];
export const dotQ = (a: readonly number[], b: readonly number[]): number => a[0]! * b[0]! + a[1]! * b[1]! + a[2]! * b[2]! + a[3]! * b[3]!;
export function angleDeg(a: readonly number[], b: readonly number[]): number {
  const c = Math.abs(dotQ(a, b)) / (Math.hypot(...a) * Math.hypot(...b));
  return (2 * Math.acos(Math.min(1, c)) * 180) / Math.PI;
}

export function invertAffine(m: Matrix): Matrix {
  const a = m[0]!, b = m[4]!, c = m[8]!, d = m[1]!, e = m[5]!, f = m[9]!, g = m[2]!, h = m[6]!, i = m[10]!;
  const A = e * i - f * h, B = -(d * i - f * g), C = d * h - e * g;
  const det = a * A + b * B + c * C;
  const r = [
    [A / det, -(b * i - c * h) / det, (b * f - c * e) / det],
    [B / det, (a * i - c * g) / det, -(a * f - c * d) / det],
    [C / det, -(a * h - b * g) / det, (a * e - b * d) / det],
  ];
  const t = [m[12]!, m[13]!, m[14]!];
  const out = new Array<number>(16).fill(0);
  for (let row = 0; row < 3; row++) {
    for (let col = 0; col < 3; col++) out[col * 4 + row] = r[row]![col]!;
    out[12 + row] = -(r[row]![0]! * t[0]! + r[row]![1]! * t[1]! + r[row]![2]! * t[2]!);
  }
  out[15] = 1;
  return out;
}
export const translate = (v: V3): Matrix => trs(v, [0, 0, 0, 1], [1, 1, 1]);
export const applyPoint = (m: Matrix, p: readonly number[]): V3 =>
  [0, 1, 2].map((r) => m[r]! * p[0]! + m[4 + r]! * p[1]! + m[8 + r]! * p[2]! + m[12 + r]!) as V3;
export const sub = (a: readonly number[], b: readonly number[]): V3 => [a[0]! - b[0]!, a[1]! - b[1]!, a[2]! - b[2]!];
export const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const dot3 = (a: readonly number[], b: readonly number[]): number => a[0]! * b[0]! + a[1]! * b[1]! + a[2]! * b[2]!;
export const unit = (a: V3): V3 => { const l = Math.hypot(...a); return [a[0] / l, a[1] / l, a[2] / l]; };

export function arvo(m: Matrix, min: readonly number[], max: readonly number[]): [V3, V3] {
  const lo: V3 = [m[12]!, m[13]!, m[14]!];
  const hi: V3 = [m[12]!, m[13]!, m[14]!];
  for (let r = 0; r < 3; r++) {
    for (let c = 0; c < 3; c++) {
      const e = m[c * 4 + r]!;
      lo[r] = lo[r]! + Math.min(e * min[c]!, e * max[c]!);
      hi[r] = hi[r]! + Math.max(e * min[c]!, e * max[c]!);
    }
  }
  return [lo, hi];
}

export function boxVerts(lo: V3, hi: V3, weigh: (corner: V3) => [string, number][]): { verts: Vert[]; tris: number[] } {
  const faces: [V3, number, number, number][] = [[[1, 0, 0], 0, 1, 2], [[-1, 0, 0], 0, 1, 2], [[0, 1, 0], 1, 2, 0], [[0, -1, 0], 1, 2, 0], [[0, 0, 1], 2, 0, 1], [[0, 0, -1], 2, 0, 1]];
  const verts: Vert[] = [];
  const tris: number[] = [];
  for (const [n, a, u, v] of faces) {
    const side = n[a]! > 0 ? hi[a] : lo[a];
    const base = verts.length;
    for (const [su, sv] of [[0, 0], [1, 0], [1, 1], [0, 1]] as const) {
      const p: V3 = [0, 0, 0];
      p[a] = side!;
      p[u] = su ? hi[u]! : lo[u]!;
      p[v] = sv ? hi[v]! : lo[v]!;
      verts.push({ p, n, w: weigh(p) });
    }
    const out = dot3(cross(sub(verts[base + 1]!.p, verts[base]!.p), sub(verts[base + 2]!.p, verts[base]!.p)), n) > 0;
    tris.push(...(out ? [base, base + 1, base + 2, base, base + 2, base + 3] : [base, base + 2, base + 1, base, base + 3, base + 2]));
  }
  return { verts, tris };
}

export function octahedronVerts(center: V3, r: number, joint: string): { verts: Vert[]; tris: number[] } {
  const verts: Vert[] = [];
  const tris: number[] = [];
  for (const sx of [1, -1]) for (const sy of [1, -1]) for (const sz of [1, -1]) {
    const a: V3 = [center[0] + sx * r, center[1], center[2]];
    const b: V3 = [center[0], center[1] + sy * r, center[2]];
    const c: V3 = [center[0], center[1], center[2] + sz * r];
    const n = unit([sx, sy, sz]);
    const base = verts.length;
    for (const p of sx * sy * sz > 0 ? [a, b, c] : [a, c, b]) verts.push({ p, n, w: [[joint, 1]] });
    tris.push(base, base + 1, base + 2);
  }
  return { verts, tris };
}

export function merge(...parts: { verts: Vert[]; tris: number[] }[]): { verts: Vert[]; tris: number[] } {
  const verts: Vert[] = [];
  const tris: number[] = [];
  for (const p of parts) {
    const base = verts.length;
    verts.push(...p.verts);
    tris.push(...p.tris.map((i) => i + base));
  }
  return { verts, tris };
}

function staticWorlds(nodes: NodeSpec[]): Map<string, Matrix> {
  const out = new Map<string, Matrix>();
  const of = (n: NodeSpec): Matrix => {
    const known = out.get(n.name);
    if (known) return known;
    const local = trs(n.t ?? [0, 0, 0], n.r ?? [0, 0, 0, 1], n.s ?? [1, 1, 1]);
    const parent = n.parent ? nodes.find((x) => x.name === n.parent)! : null;
    const m = parent ? multiply(of(parent), local) : local;
    out.set(n.name, m);
    return m;
  };
  nodes.forEach(of);
  return out;
}

export function buildGlb(spec: RigSpec): Buffer {
  const w = new GlbWriter();
  const index = new Map(spec.nodes.map((n, i) => [n.name, i]));
  const nodes: Record<string, unknown>[] = spec.nodes.map((n) => {
    const children = spec.nodes.flatMap((c, i) => (c.parent === n.name ? [i] : []));
    return {
      name: n.name, ...(n.t ? { translation: n.t } : {}), ...(n.r ? { rotation: n.r } : {}), ...(n.s ? { scale: n.s } : {}),
      ...(children.length ? { children } : {}),
    };
  });
  const position = w.accessor(spec.verts.map((v) => v.p), 'VEC3', 5126, true);
  const normal = w.accessor(spec.verts.map((v) => v.n), 'VEC3');
  const slot = new Map(spec.joints.map((j, i) => [j, i]));
  const joints = w.accessor(spec.verts.map((v) => [0, 1, 2, 3].map((k) => (v.w[k] ? slot.get(v.w[k]![0])! : 0))), 'VEC4', 5121);
  const weights = w.accessor(spec.verts.map((v) => [0, 1, 2, 3].map((k) => v.w[k]?.[1] ?? 0)), 'VEC4');
  const indices = w.accessor(spec.tris.map((i) => [i]), 'SCALAR', 5125);
  const worlds = staticWorlds(spec.nodes);
  const ibm = w.accessor(spec.joints.map((j) => invertAffine(spec.binds?.[j] ? translate(spec.binds[j]!) : worlds.get(j)!)), 'MAT4');
  const animations = Object.entries(spec.animations).map(([name, tracks]) => {
    const samplers = tracks.map((tr) => ({
      input: w.accessor(tr.times.map((t) => [t]), 'SCALAR', 5126, true),
      output: w.accessor(tr.values, tr.path === 'rotation' ? 'VEC4' : 'VEC3'),
      interpolation: tr.interpolation ?? 'LINEAR',
    }));
    const channels = tracks.map((tr, i) => ({ sampler: i, target: { node: index.get(tr.node)!, path: tr.path } }));
    return { name, samplers, channels };
  });
  const body = spec.nodes.length;
  nodes.push({ name: 'body', mesh: 0, skin: 0 });
  w.json.nodes = nodes;
  w.json.scenes = [{ nodes: [...spec.nodes.flatMap((n, i) => (n.parent ? [] : [i])), body] }];
  w.json.meshes = [{ name: 'body', primitives: [{ attributes: { POSITION: position, NORMAL: normal, JOINTS_0: joints, WEIGHTS_0: weights }, indices, mode: 4 }] }];
  w.json.skins = [{ name: 'body', joints: spec.joints.map((j) => index.get(j)!), inverseBindMatrices: ibm }];
  if (animations.length) w.json.animations = animations;
  w.json.asset.generator = 'deepbuild acceptance 526 evaluation';
  return w.bytes();
}

export function channelsOf(g: Glb, name: string): Channel[] {
  const anim = ((g.json.animations ?? []) as { name: string; channels: { sampler: number; target: { node: number; path: string } }[]; samplers: { input: number; output: number; interpolation?: string }[] }[]).find((a) => a.name === name);
  if (!anim) throw Error(`the asset holds no animation named ${name}`);
  return anim.channels.map((c) => {
    const s = anim.samplers[c.sampler]!;
    return { node: c.target.node, path: c.target.path, times: readAccessor(g, s.input).map((r) => r[0]!), values: readAccessor(g, s.output), interpolation: s.interpolation ?? 'LINEAR' };
  });
}

function slerpShort(a: readonly number[], b: readonly number[], f: number): number[] {
  const to = dotQ(a, b) < 0 ? b.map((v) => -v) : [...b];
  const c = Math.min(1, Math.abs(dotQ(a, b)));
  const theta = Math.acos(c);
  if (theta < 1e-12) return [...a];
  const s = Math.sin(theta);
  const wa = Math.sin((1 - f) * theta) / s;
  const wb = Math.sin(f * theta) / s;
  return a.map((v, i) => v * wa + to[i]! * wb);
}
const normQ = (q: number[]): number[] => { const l = Math.hypot(...q); return q.map((v) => v / l); };

export interface SamplerRules { shortArc: boolean; scaleTangents: boolean; normalizeCubic: boolean; step: 'hold' | 'lerp' }
export const GLTF_RULES: SamplerRules = { shortArc: true, scaleTangents: true, normalizeCubic: true, step: 'hold' };

export function sampleChannel(c: Channel, t: number, rules: SamplerRules = GLTF_RULES): number[] {
  const { times } = c;
  const cubic = c.interpolation === 'CUBICSPLINE';
  const value = (k: number): number[] => (cubic ? c.values[3 * k + 1]! : c.values[k]!);
  const last = times.length - 1;
  if (t <= times[0]!) return value(0);
  if (t >= times[last]!) return value(last);
  let k = 0;
  while (times[k + 1]! <= t) k++;
  const td = times[k + 1]! - times[k]!;
  const f = (t - times[k]!) / td;
  const rot = c.path === 'rotation';
  if (c.interpolation === 'STEP' && rules.step === 'hold') return value(k);
  if (cubic) {
    const s2 = f * f, s3 = s2 * f;
    const scale = rules.scaleTangents ? td : 1;
    const v0 = value(k), b0 = c.values[3 * k + 2]!, v1 = value(k + 1), a1 = c.values[3 * (k + 1)]!;
    const out = v0.map((_, i) => (2 * s3 - 3 * s2 + 1) * v0[i]! + scale * (s3 - 2 * s2 + f) * b0[i]! + (-2 * s3 + 3 * s2) * v1[i]! + scale * (s3 - s2) * a1[i]!);
    return rot && rules.normalizeCubic ? normQ(out) : out;
  }
  if (rot) {
    if (rules.shortArc) return slerpShort(value(k), value(k + 1), f);
    const a = value(k), b = value(k + 1);
    const theta = Math.acos(Math.max(-1, Math.min(1, dotQ(a, b))));
    const s = Math.sin(theta);
    return a.map((v, i) => v * (Math.sin((1 - f) * theta) / s) + b[i]! * (Math.sin(f * theta) / s));
  }
  return value(k).map((v, i) => v + (value(k + 1)[i]! - v) * f);
}

export function worldsAt(g: Glb, clip: Channel[], t: number, rules: SamplerRules = GLTF_RULES): Map<number, Matrix> {
  const nodes = (g.json.nodes ?? []) as { translation?: number[]; rotation?: number[]; scale?: number[]; children?: number[] }[];
  const posed = new Map<string, number[]>();
  for (const c of clip) posed.set(`${c.node}/${c.path}`, sampleChannel(c, t, rules));
  const local = (i: number): Matrix => {
    const n = nodes[i]!;
    return trs(posed.get(`${i}/translation`) ?? n.translation ?? [0, 0, 0], posed.get(`${i}/rotation`) ?? n.rotation ?? [0, 0, 0, 1], posed.get(`${i}/scale`) ?? n.scale ?? [1, 1, 1]);
  };
  const world = new Map<number, Matrix>();
  const visit = (i: number, parent: Matrix): void => {
    const m = multiply(parent, local(i));
    world.set(i, m);
    for (const child of nodes[i]!.children ?? []) visit(child, m);
  };
  for (const root of ((g.json.scenes?.[g.json.scene ?? 0]?.nodes ?? []) as number[])) visit(root, IDENTITY);
  return world;
}

export interface Skin { joints: number[]; ibm: Matrix[]; positions: number[][]; normals: number[][]; jointsOf: number[][]; weightsOf: number[][] }
export function skinOf(g: Glb): Skin {
  const skin = g.json.skins[0] as { joints: number[]; inverseBindMatrices: number };
  const prim = g.json.meshes[0].primitives[0] as { attributes: Record<string, number> };
  const weightsOf = readAccessor(g, prim.attributes['WEIGHTS_0']!).map((w) => { const s = w.reduce((a, b) => a + b, 0); return w.map((x) => x / s); });
  return {
    joints: skin.joints, ibm: readAccessor(g, skin.inverseBindMatrices),
    positions: readAccessor(g, prim.attributes['POSITION']!), normals: readAccessor(g, prim.attributes['NORMAL']!),
    jointsOf: readAccessor(g, prim.attributes['JOINTS_0']!), weightsOf,
  };
}
export const nodeIndex = (g: Glb, name: string): number => ((g.json.nodes ?? []) as { name?: string }[]).findIndex((n) => n.name === name);

export function palettes(skin: Skin, worlds: Map<number, Matrix>, item: Matrix): Matrix[] {
  return skin.joints.map((node, j) => multiply(item, multiply(worlds.get(node)!, skin.ibm[j]!)));
}
export function skinned(skin: Skin, pal: Matrix[]): V3[] {
  return skin.positions.map((p, v) => {
    const out: V3 = [0, 0, 0];
    skin.jointsOf[v]!.forEach((j, k) => {
      const w = skin.weightsOf[v]![k]!;
      if (w === 0) return;
      const q = applyPoint(pal[j]!, p);
      for (let i = 0; i < 3; i++) out[i] = out[i]! + w * q[i]!;
    });
    return out;
  });
}
export function boneBoxes(skin: Skin): Map<number, [V3, V3]> {
  const boxes = new Map<number, [V3, V3]>();
  skin.positions.forEach((p, v) => skin.jointsOf[v]!.forEach((j, k) => {
    if (skin.weightsOf[v]![k]! <= 0) return;
    const b = boxes.get(j) ?? [[Infinity, Infinity, Infinity], [-Infinity, -Infinity, -Infinity]];
    for (let i = 0; i < 3; i++) { b[0][i] = Math.min(b[0][i]!, p[i]!); b[1][i] = Math.max(b[1][i]!, p[i]!); }
    boxes.set(j, b);
  }));
  return boxes;
}
export function boundsFrom(boxes: Map<number, [V3, V3]>, pal: Matrix[]): [V3, V3] {
  const lo: V3 = [Infinity, Infinity, Infinity];
  const hi: V3 = [-Infinity, -Infinity, -Infinity];
  for (const [j, [min, max]] of boxes) {
    const [a, b] = arvo(pal[j]!, min, max);
    for (let i = 0; i < 3; i++) { lo[i] = Math.min(lo[i]!, a[i]!); hi[i] = Math.max(hi[i]!, b[i]!); }
  }
  return [lo, hi];
}

export { readGlb, multiply, trs, IDENTITY, type Channel };
