import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { writeGlb, type Box, type Json, type Vec3 } from './fixtures.ts';

export interface Glb { json: Json; bin: Buffer }
export function readGlb(bytes: Buffer): Glb {
  if (bytes.length < 20 || bytes.readUInt32LE(0) !== 0x46546c67) throw Error('not a binary glTF file');
  const jsonLength = bytes.readUInt32LE(12);
  const json = JSON.parse(bytes.subarray(20, 20 + jsonLength).toString('utf8')) as Json;
  const binAt = 20 + jsonLength;
  const bin = binAt + 8 <= bytes.length ? bytes.subarray(binAt + 8, binAt + 8 + bytes.readUInt32LE(binAt)) : Buffer.alloc(0);
  return { json, bin };
}

const COMPONENTS: Record<string, number> = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 };
const SIZES: Record<number, number> = { 5120: 1, 5121: 1, 5122: 2, 5123: 2, 5125: 4, 5126: 4 };
function readComponent(view: Buffer, at: number, type: number, normalized: boolean): number {
  switch (type) {
    case 5120: return normalized ? Math.max(view.readInt8(at) / 127, -1) : view.readInt8(at);
    case 5121: return normalized ? view.readUInt8(at) / 255 : view.readUInt8(at);
    case 5122: return normalized ? Math.max(view.readInt16LE(at) / 32767, -1) : view.readInt16LE(at);
    case 5123: return normalized ? view.readUInt16LE(at) / 65535 : view.readUInt16LE(at);
    case 5125: return view.readUInt32LE(at);
    case 5126: return view.readFloatLE(at);
    default: throw Error(`accessor componentType ${type} isn't one glTF names`);
  }
}

export function accessor(g: Glb, index: number): number[] {
  const a = g.json.accessors?.[index];
  if (!a) throw Error(`no accessor ${index}`);
  const components = COMPONENTS[a.type]!;
  const values = new Array<number>(a.count * components).fill(0);
  if (typeof a.bufferView !== 'number') return values;
  const v = g.json.bufferViews[a.bufferView];
  const size = SIZES[a.componentType]!;
  const stride = v.byteStride ?? components * size;
  const base = (v.byteOffset ?? 0) + (a.byteOffset ?? 0);
  for (let e = 0; e < a.count; e++) for (let c = 0; c < components; c++) values[e * components + c] = readComponent(g.bin, base + e * stride + c * size, a.componentType, a.normalized === true);
  return values;
}

type Mat = number[];
const IDENTITY: Mat = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
function multiply(a: Mat, b: Mat): Mat {
  const out = new Array<number>(16).fill(0);
  for (let col = 0; col < 4; col++) for (let row = 0; row < 4; row++) for (let k = 0; k < 4; k++) out[col * 4 + row]! += a[k * 4 + row]! * b[col * 4 + k]!;
  return out;
}
function localMatrix(node: Json): Mat {
  if (Array.isArray(node.matrix)) return node.matrix;
  const [tx, ty, tz] = node.translation ?? [0, 0, 0];
  const [x, y, z, w] = node.rotation ?? [0, 0, 0, 1];
  const [sx, sy, sz] = node.scale ?? [1, 1, 1];
  return [
    (1 - 2 * (y * y + z * z)) * sx, 2 * (x * y + z * w) * sx, 2 * (x * z - y * w) * sx, 0,
    2 * (x * y - z * w) * sy, (1 - 2 * (x * x + z * z)) * sy, 2 * (y * z + x * w) * sy, 0,
    2 * (x * z + y * w) * sz, 2 * (y * z - x * w) * sz, (1 - 2 * (x * x + y * y)) * sz, 0,
    tx, ty, tz, 1,
  ];
}

export function worldPoints(g: Glb, morph?: (mesh: number, primitive: Json) => number[] | undefined): number[] {
  const out: number[] = [];
  const visit = (index: number, parent: Mat) => {
    const node = g.json.nodes[index];
    const m = multiply(parent, localMatrix(node));
    if (typeof node.mesh === 'number') for (const p of g.json.meshes[node.mesh].primitives as Json[]) {
      const position = accessor(g, p.attributes.POSITION);
      const delta = morph?.(node.mesh, p);
      for (let i = 0; i < position.length / 3; i++) {
        const [x, y, z] = [0, 1, 2].map((k) => position[i * 3 + k]! + (delta?.[i * 3 + k] ?? 0)) as Vec3;
        out.push(m[0]! * x + m[4]! * y + m[8]! * z + m[12]!, m[1]! * x + m[5]! * y + m[9]! * z + m[13]!, m[2]! * x + m[6]! * y + m[10]! * z + m[14]!);
      }
    }
    for (const child of node.children ?? []) visit(child, m);
  };
  for (const root of g.json.scenes?.[g.json.scene ?? 0]?.nodes ?? []) visit(root, IDENTITY);
  return out;
}

export function bounds(points: number[]): Box {
  const min: Vec3 = [Infinity, Infinity, Infinity];
  const max: Vec3 = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < points.length; i++) { min[i % 3] = Math.min(min[i % 3]!, points[i]!); max[i % 3] = Math.max(max[i % 3]!, points[i]!); }
  return { min, max };
}

export function boundsOff(got: Box, want: Box): string[] {
  const tolerance = 1e-6 * Math.max(...want.min.map(Math.abs), ...want.max.map(Math.abs));
  const off: string[] = [];
  for (const side of ['min', 'max'] as const) for (let k = 0; k < 3; k++) {
    if (!(Math.abs(got[side][k]! - want[side][k]!) <= tolerance)) off.push(`${side}.${'xyz'[k]} is ${got[side][k]} where ${want[side][k]} is expected`);
  }
  return off;
}

export const baseColors = (g: Glb): number[][] => ((g.json.materials ?? []) as Json[]).map((m) => (m.pbrMetallicRoughness?.baseColorFactor ?? [1, 1, 1, 1]) as number[]);

export function morphTargetPoints(g: Glb, target: number): number[] {
  return worldPoints(g, (_mesh, p) => (Array.isArray(p.targets) && typeof p.targets[target]?.POSITION === 'number' ? accessor(g, p.targets[target].POSITION) : undefined));
}
export const morphTargetCount = (g: Glb): number => Math.max(0, ...((g.json.meshes ?? []) as Json[]).flatMap((m) => (m.primitives as Json[]).map((p) => (Array.isArray(p.targets) ? p.targets.length : 0))));

export function keyTimes(g: Glb, animation: number): number[] {
  const samplers = (g.json.animations?.[animation]?.samplers ?? []) as Json[];
  return [...new Set(samplers.flatMap((s) => accessor(g, s.input)))].sort((a, b) => a - b);
}

export function wrapScene(bytes: Buffer, node: Json): Buffer {
  const g = readGlb(bytes);
  const scene = g.json.scenes[g.json.scene ?? 0];
  g.json.nodes.push({ name: 'planted', ...node, children: scene.nodes });
  scene.nodes = [g.json.nodes.length - 1];
  return writeGlb(g.json, Buffer.from(g.bin));
}

export function recolor(bytes: Buffer, color: (c: number) => number): Buffer {
  const g = readGlb(bytes);
  for (const m of (g.json.materials ?? []) as Json[]) {
    const factor = m.pbrMetallicRoughness?.baseColorFactor;
    if (Array.isArray(factor)) m.pbrMetallicRoughness.baseColorFactor = factor.map((c: number, i: number) => (i < 3 ? color(c) : c));
  }
  return writeGlb(g.json, Buffer.from(g.bin));
}

export const VALIDATOR = { version: '2.0.0-dev.3.10', integrity: 'sha512-odJ4k0tRkGXiDGn78yDBg+fBbAIvBnXxh3RwAta0emSxGtyagFE8B4xELB1oYe3S5RD8Ci3uZAsZaascH2LAEQ==' };
let validator: Promise<any> | undefined;
async function loadValidator(): Promise<any> {
  const dir = join(homedir(), '.cache', 'deepbuild-acceptance', `gltf-validator-${VALIDATOR.version}`);
  const tgz = join(dir, 'validator.tgz');
  const integrity = (b: Buffer) => `sha512-${createHash('sha512').update(b).digest('base64')}`;
  if (!existsSync(tgz) || integrity(readFileSync(tgz)) !== VALIDATOR.integrity) {
    let bytes: Buffer;
    try {
      const res = await fetch(`https://registry.npmjs.org/gltf-validator/-/gltf-validator-${VALIDATOR.version}.tgz`);
      bytes = Buffer.from(await res.arrayBuffer());
    } catch (e) { throw Error(`BLOCKED: the Khronos glTF Validator ${VALIDATOR.version} couldn't be fetched from npm: ${e instanceof Error ? e.message : String(e)}`); }
    if (integrity(bytes) !== VALIDATOR.integrity) throw Error(`BLOCKED: the fetched gltf-validator ${VALIDATOR.version} isn't ${VALIDATOR.integrity}`);
    mkdirSync(dir, { recursive: true });
    writeFileSync(tgz, bytes);
  }
  const entry = join(dir, 'package', 'index.js');
  if (!existsSync(entry)) {
    const tar = spawnSync('tar', ['-xzf', tgz, '-C', dir], { encoding: 'utf8' });
    if (tar.status !== 0) throw Error(`BLOCKED: the validator's package didn't unpack: ${tar.stderr}`);
  }
  return createRequire(import.meta.url)(entry);
}

export async function validate(bytes: Buffer): Promise<{ errors: number; messages: Json[] }> {
  validator ??= loadValidator();
  const v = await validator;
  const report = await v.validateBytes(new Uint8Array(bytes), { maxIssues: 0, writeTimestamp: false, format: 'glb' });
  return { errors: report.issues.numErrors, messages: report.issues.messages };
}
