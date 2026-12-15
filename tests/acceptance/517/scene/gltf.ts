import { createRequire } from 'node:module';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Mat4, V3 } from './fixtures.ts';

type Line = { [key: string]: any };
const isObj = (v: unknown): v is Line => typeof v === 'object' && v !== null && !Array.isArray(v);
const show = (v: unknown, most = 900): string => (JSON.stringify(v) ?? 'undefined').slice(0, most);
const REPO = fileURLToPath(new URL('../../../../', import.meta.url));

export interface Glb { json: Line; bin: Buffer }
export function readGlb(bytes: Buffer): Glb | string {
  if (bytes.length < 20 || bytes.readUInt32LE(0) !== 0x46546c67) return `the mesh output isn't a .glb (magic ${bytes.subarray(0, 4).toString('hex')})`;
  if (bytes.readUInt32LE(4) !== 2) return `the .glb is version ${bytes.readUInt32LE(4)}, not 2`;
  let json: Line | undefined;
  let bin = Buffer.alloc(0);
  for (let p = 12; p + 8 <= bytes.length;) {
    const len = bytes.readUInt32LE(p);
    const type = bytes.readUInt32LE(p + 4);
    const data = bytes.subarray(p + 8, p + 8 + len);
    if (type === 0x4e4f534a) { try { const v: unknown = JSON.parse(data.toString('utf8')); if (isObj(v)) json = v; } catch { json = undefined; } }
    if (type === 0x004e4942) bin = Buffer.from(data);
    p += 8 + len;
  }
  return json ? { json, bin } : 'the .glb holds no JSON chunk';
}

const load = createRequire(import.meta.url);
export async function validatorErrors(bytes: Buffer): Promise<string[]> {
  const validator = load(join(REPO, 'node_modules', 'gltf-validator')) as { validateBytes(b: Uint8Array, o: Line): Promise<Line> };
  const report = await validator.validateBytes(new Uint8Array(bytes), { uri: 'mesh.glb', format: 'glb', maxIssues: 0, writeTimestamp: false, externalResourceFunction: (uri: string) => Promise.reject(Error(`outside file ${uri}`)) });
  const messages = (Array.isArray(report['issues']?.['messages']) ? report['issues']['messages'] : []) as Line[];
  return messages.filter((m) => m['severity'] === 0).map((m) => `${String(m['code'])} at ${String(m['pointer'] ?? m['offset'])}: ${String(m['message'])}`);
}

const COMPONENTS: Record<string, number> = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 };
export function accessor(g: Glb, index: number): number[][] {
  const a = (g.json['accessors'] as Line[])[index]!;
  const n = COMPONENTS[String(a['type'])]!;
  const out: number[][] = Array.from({ length: Number(a['count']) }, () => new Array<number>(n).fill(0));
  if (a['bufferView'] === undefined) return out;
  const view = (g.json['bufferViews'] as Line[])[Number(a['bufferView'])]!;
  const type = Number(a['componentType']);
  const size = ({ 5120: 1, 5121: 1, 5122: 2, 5123: 2, 5125: 4, 5126: 4 } as Record<number, number>)[type]!;
  const stride = Number(view['byteStride'] ?? n * size);
  const base = Number(view['byteOffset'] ?? 0) + Number(a['byteOffset'] ?? 0);
  const read = (at: number): number => {
    const raw = type === 5126 ? g.bin.readFloatLE(at) : type === 5125 ? g.bin.readUInt32LE(at) : type === 5123 ? g.bin.readUInt16LE(at) : type === 5122 ? g.bin.readInt16LE(at) : type === 5121 ? g.bin.readUInt8(at) : g.bin.readInt8(at);
    if (!a['normalized']) return raw;
    return type === 5121 ? raw / 255 : type === 5123 ? raw / 65535 : type === 5120 ? Math.max(raw / 127, -1) : Math.max(raw / 32767, -1);
  };
  for (let i = 0; i < out.length; i++) for (let c = 0; c < n; c++) out[i]![c] = read(base + i * stride + c * size);
  return out;
}

export const nodes = (g: Glb): Line[] => (Array.isArray(g.json['nodes']) ? (g.json['nodes'] as Line[]) : []);
export function nodeAt(g: Glb, path: string): number | string {
  const found = nodes(g).flatMap((n, i) => (isObj(n['extras']) && n['extras']['path'] === path ? [i] : []));
  return found.length === 1 ? found[0]! : `the .glb has ${found.length} nodes whose extras.path is ${path}, not one; paths: ${show(nodes(g).map((n) => n['extras']?.['path']), 600)}`;
}
function parentOf(g: Glb): number[] {
  const parent = nodes(g).map(() => -1);
  nodes(g).forEach((n, i) => { for (const c of (Array.isArray(n['children']) ? n['children'] : []) as number[]) parent[c] = i; });
  return parent;
}

export const mul = (a: Mat4, b: Mat4): Mat4 => {
  const out = new Array<number>(16).fill(0);
  for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) for (let k = 0; k < 4; k++) out[c * 4 + r]! += a[k * 4 + r]! * b[c * 4 + k]!;
  return out;
};
export const apply = (m: Mat4, p: readonly number[]): V3 => [0, 1, 2].map((r) => m[r]! * p[0]! + m[4 + r]! * p[1]! + m[8 + r]! * p[2]! + m[12 + r]!) as unknown as V3;
export function compose(t: readonly number[], q: readonly number[], s: readonly number[]): Mat4 {
  const [x, y, z, w] = q as [number, number, number, number];
  const r = [
    1 - 2 * (y * y + z * z), 2 * (x * y + z * w), 2 * (x * z - y * w), 0,
    2 * (x * y - z * w), 1 - 2 * (x * x + z * z), 2 * (y * z + x * w), 0,
    2 * (x * z + y * w), 2 * (y * z - x * w), 1 - 2 * (x * x + y * y), 0,
    t[0]!, t[1]!, t[2]!, 1,
  ];
  for (let c = 0; c < 3; c++) for (let k = 0; k < 3; k++) r[c * 4 + k]! *= s[c]!;
  return r;
}
export function invert(a: Mat4): Mat4 {
  const inv = new Array<number>(16).fill(0);
  inv[0] = a[5]! * a[10]! * a[15]! - a[5]! * a[11]! * a[14]! - a[9]! * a[6]! * a[15]! + a[9]! * a[7]! * a[14]! + a[13]! * a[6]! * a[11]! - a[13]! * a[7]! * a[10]!;
  inv[4] = -a[4]! * a[10]! * a[15]! + a[4]! * a[11]! * a[14]! + a[8]! * a[6]! * a[15]! - a[8]! * a[7]! * a[14]! - a[12]! * a[6]! * a[11]! + a[12]! * a[7]! * a[10]!;
  inv[8] = a[4]! * a[9]! * a[15]! - a[4]! * a[11]! * a[13]! - a[8]! * a[5]! * a[15]! + a[8]! * a[7]! * a[13]! + a[12]! * a[5]! * a[11]! - a[12]! * a[7]! * a[9]!;
  inv[12] = -a[4]! * a[9]! * a[14]! + a[4]! * a[10]! * a[13]! + a[8]! * a[5]! * a[14]! - a[8]! * a[6]! * a[13]! - a[12]! * a[5]! * a[10]! + a[12]! * a[6]! * a[9]!;
  inv[1] = -a[1]! * a[10]! * a[15]! + a[1]! * a[11]! * a[14]! + a[9]! * a[2]! * a[15]! - a[9]! * a[3]! * a[14]! - a[13]! * a[2]! * a[11]! + a[13]! * a[3]! * a[10]!;
  inv[5] = a[0]! * a[10]! * a[15]! - a[0]! * a[11]! * a[14]! - a[8]! * a[2]! * a[15]! + a[8]! * a[3]! * a[14]! + a[12]! * a[2]! * a[11]! - a[12]! * a[3]! * a[10]!;
  inv[9] = -a[0]! * a[9]! * a[15]! + a[0]! * a[11]! * a[13]! + a[8]! * a[1]! * a[15]! - a[8]! * a[3]! * a[13]! - a[12]! * a[1]! * a[11]! + a[12]! * a[3]! * a[9]!;
  inv[13] = a[0]! * a[9]! * a[14]! - a[0]! * a[10]! * a[13]! - a[8]! * a[1]! * a[14]! + a[8]! * a[2]! * a[13]! + a[12]! * a[1]! * a[10]! - a[12]! * a[2]! * a[9]!;
  inv[2] = a[1]! * a[6]! * a[15]! - a[1]! * a[7]! * a[14]! - a[5]! * a[2]! * a[15]! + a[5]! * a[3]! * a[14]! + a[13]! * a[2]! * a[7]! - a[13]! * a[3]! * a[6]!;
  inv[6] = -a[0]! * a[6]! * a[15]! + a[0]! * a[7]! * a[14]! + a[4]! * a[2]! * a[15]! - a[4]! * a[3]! * a[14]! - a[12]! * a[2]! * a[7]! + a[12]! * a[3]! * a[6]!;
  inv[10] = a[0]! * a[5]! * a[15]! - a[0]! * a[7]! * a[13]! - a[4]! * a[1]! * a[15]! + a[4]! * a[3]! * a[13]! + a[12]! * a[1]! * a[7]! - a[12]! * a[3]! * a[5]!;
  inv[14] = -a[0]! * a[5]! * a[14]! + a[0]! * a[6]! * a[13]! + a[4]! * a[1]! * a[14]! - a[4]! * a[2]! * a[13]! - a[12]! * a[1]! * a[6]! + a[12]! * a[2]! * a[5]!;
  inv[3] = -a[1]! * a[6]! * a[11]! + a[1]! * a[7]! * a[10]! + a[5]! * a[2]! * a[11]! - a[5]! * a[3]! * a[10]! - a[9]! * a[2]! * a[7]! + a[9]! * a[3]! * a[6]!;
  inv[7] = a[0]! * a[6]! * a[11]! - a[0]! * a[7]! * a[10]! - a[4]! * a[2]! * a[11]! + a[4]! * a[3]! * a[10]! + a[8]! * a[2]! * a[7]! - a[8]! * a[3]! * a[6]!;
  inv[11] = -a[0]! * a[5]! * a[11]! + a[0]! * a[7]! * a[9]! + a[4]! * a[1]! * a[11]! - a[4]! * a[3]! * a[9]! - a[8]! * a[1]! * a[7]! + a[8]! * a[3]! * a[5]!;
  inv[15] = a[0]! * a[5]! * a[10]! - a[0]! * a[6]! * a[9]! - a[4]! * a[1]! * a[10]! + a[4]! * a[2]! * a[9]! + a[8]! * a[1]! * a[6]! - a[8]! * a[2]! * a[5]!;
  const det = a[0]! * inv[0]! + a[1]! * inv[4]! + a[2]! * inv[8]! + a[3]! * inv[12]!;
  return inv.map((v) => v / det);
}

type Pose = { translation?: number[]; rotation?: number[]; scale?: number[] };
function slerp(a: readonly number[], b: readonly number[], t: number): number[] {
  const dot = a.reduce((s, v, i) => s + v * b[i]!, 0);
  const to = dot < 0 ? b.map((v) => -v) : [...b];
  const d = Math.abs(dot);
  if (d > 0.9995) { const r = a.map((v, i) => v + (to[i]! - v) * t); const n = Math.hypot(...r); return r.map((v) => v / n); }
  const th = Math.acos(d);
  return a.map((v, i) => (Math.sin((1 - t) * th) * v + Math.sin(t * th) * to[i]!) / Math.sin(th));
}
export function poseAt(g: Glb, animation: number, time: number): Map<number, Pose> {
  const anim = (g.json['animations'] as Line[])[animation]!;
  const poses = new Map<number, Pose>();
  for (const ch of anim['channels'] as Line[]) {
    const sampler = (anim['samplers'] as Line[])[Number(ch['sampler'])]!;
    const times = accessor(g, Number(sampler['input'])).map((v) => v[0]!);
    const values = accessor(g, Number(sampler['output']));
    const path = String(ch['target']['path']) as keyof Pose;
    let value: number[];
    if (time <= times[0]!) value = values[0]!;
    else if (time >= times[times.length - 1]!) value = values[times.length - 1]!;
    else {
      const k = times.findIndex((t, i) => time >= t && time < times[i + 1]!);
      const u = (time - times[k]!) / (times[k + 1]! - times[k]!);
      if (sampler['interpolation'] === 'STEP') value = values[k]!;
      else value = path === 'rotation' ? slerp(values[k]!, values[k + 1]!, u) : values[k]!.map((v, i) => v + (values[k + 1]![i]! - v) * u);
    }
    const node = Number(ch['target']['node']);
    poses.set(node, { ...poses.get(node), [path]: value });
  }
  return poses;
}
export function worldMatrix(g: Glb, index: number, poses: Map<number, Pose> = new Map()): Mat4 {
  const parent = parentOf(g);
  let m: Mat4 = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
  for (let i = index; i >= 0; i = parent[i]!) {
    const n = nodes(g)[i]!;
    const p = poses.get(i) ?? {};
    const local = Array.isArray(n['matrix']) && !p.translation && !p.rotation && !p.scale
      ? (n['matrix'] as number[])
      : compose(p.translation ?? n['translation'] ?? [0, 0, 0], p.rotation ?? n['rotation'] ?? [0, 0, 0, 1], p.scale ?? n['scale'] ?? [1, 1, 1]);
    m = mul(local, m);
  }
  return m;
}

export function skinnedHighestAt(g: Glb, seconds: number): { vertex: number[]; at: number[] } | string {
  const skinned = nodes(g).flatMap((n, i) => (n['skin'] !== undefined && n['mesh'] !== undefined ? [i] : []));
  if (skinned.length !== 1) return `${skinned.length} nodes hold a skinned mesh, not one`;
  const node = nodes(g)[skinned[0]!]!;
  const skin = (g.json['skins'] as Line[])[Number(node['skin'])]!;
  const vertices = ((g.json['meshes'] as Line[])[Number(node['mesh'])]!['primitives'] as Line[]).flatMap((p) => {
    const attributes = p['attributes'] as Line;
    if (attributes['JOINTS_0'] === undefined || attributes['WEIGHTS_0'] === undefined) return [];
    const at = accessor(g, Number(attributes['POSITION']));
    const joints = accessor(g, Number(attributes['JOINTS_0']));
    const weights = accessor(g, Number(attributes['WEIGHTS_0']));
    return at.map((pos, i) => ({ pos, joints: joints[i]!, weights: weights[i]! }));
  });
  if (!vertices.length) return 'the skinned mesh has no vertex with JOINTS_0 and WEIGHTS_0';
  const tip = vertices.reduce((a, b) => (b.pos[1]! > a.pos[1]! ? b : a));
  const animations = (Array.isArray(g.json['animations']) ? g.json['animations'] : []) as Line[];
  const poses = animations.length ? poseAt(g, 0, seconds - Number(animations[0]!['extras']?.['start'] ?? 0)) : new Map<number, Pose>();
  const inverseBind = skin['inverseBindMatrices'] === undefined ? [] : accessor(g, Number(skin['inverseBindMatrices']));
  const jointMatrices = (skin['joints'] as number[]).map((j, k) => mul(worldMatrix(g, j, poses), inverseBind[k] ?? [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]));
  const out = [0, 0, 0];
  tip.joints.forEach((j, k) => { if (tip.weights[k]) apply(jointMatrices[j]!, tip.pos).forEach((v, i) => (out[i]! += tip.weights[k]! * v)); });
  return { vertex: tip.pos, at: out };
}

export function meshMaterials(g: Glb, node: number): Line[] {
  const mesh = (g.json['meshes'] as Line[] | undefined)?.[Number(nodes(g)[node]?.['mesh'])];
  const materials = (g.json['materials'] ?? []) as Line[];
  return ((mesh?.['primitives'] ?? []) as Line[]).map((p) => (p['material'] === undefined ? {} : materials[Number(p['material'])] ?? {}));
}
export const baseColor = (m: Line): number[] => (Array.isArray(m['pbrMetallicRoughness']?.['baseColorFactor']) ? m['pbrMetallicRoughness']['baseColorFactor'] as number[] : [1, 1, 1, 1]);
export const near = (a: readonly number[], b: readonly number[], tol: number): boolean => a.length === b.length && a.every((v, i) => Math.abs(v - b[i]!) <= tol);
