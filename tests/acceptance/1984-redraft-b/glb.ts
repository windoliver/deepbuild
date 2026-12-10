import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { homedir } from 'node:os';
import { join } from 'node:path';

type Json = { [key: string]: any };
export type Vec3 = [number, number, number];
export interface Bounds { min: Vec3; max: Vec3 }

const VALIDATOR_VERSION = '2.0.0-dev.3.10';
const VALIDATOR_SHA512 = 'sha512-odJ4k0tRkGXiDGn78yDBg+fBbAIvBnXxh3RwAta0emSxGtyagFE8B4xELB1oYe3S5RD8Ci3uZAsZaascH2LAEQ==';
const VALIDATOR_URL = `https://registry.npmjs.org/gltf-validator/-/gltf-validator-${VALIDATOR_VERSION}.tgz`;
const VALIDATOR_DIR = join(homedir(), '.cache', 'deepbuild-acceptance', `gltf-validator-${VALIDATOR_VERSION}`);

const integrity = (bytes: Uint8Array): string => `sha512-${createHash('sha512').update(bytes).digest('base64')}`;

async function fetchPinnedValidator(): Promise<string> {
  const tarball = join(VALIDATOR_DIR, 'validator.tgz');
  const entry = join(VALIDATOR_DIR, 'package', 'index.js');
  mkdirSync(VALIDATOR_DIR, { recursive: true });
  if (!existsSync(tarball) || integrity(readFileSync(tarball)) !== VALIDATOR_SHA512) {
    let bytes: Buffer;
    try { bytes = Buffer.from(await (await fetch(VALIDATOR_URL)).arrayBuffer()); } catch (e) { throw Error(`BLOCKED: the Khronos glTF validator couldn't be fetched from ${VALIDATOR_URL}: ${String(e)}; this is not a pass`); }
    if (integrity(bytes) !== VALIDATOR_SHA512) throw Error(`BLOCKED: ${VALIDATOR_URL} isn't the pinned gltf-validator ${VALIDATOR_VERSION} (${integrity(bytes)}); this is not a pass`);
    const partial = `${tarball}.${process.pid}`;
    writeFileSync(partial, bytes);
    renameSync(partial, tarball);
  }
  if (!existsSync(entry)) {
    const untar = spawnSync('tar', ['-xzf', tarball, '-C', VALIDATOR_DIR], { encoding: 'utf8' });
    if (untar.status !== 0 || !existsSync(entry)) throw Error(`BLOCKED: the pinned gltf-validator didn't unpack: ${untar.stderr}; this is not a pass`);
  }
  return entry;
}

export interface Validation { numErrors: number; errors: string[] }
export async function khronosValidate(glb: Uint8Array): Promise<Validation> {
  const validator = createRequire(import.meta.url)(await fetchPinnedValidator());
  const report = await validator.validateBytes(new Uint8Array(glb), { maxIssues: 0 });
  const messages = ((report.issues?.messages ?? []) as Json[]).filter((m) => m.severity === 0).map((m) => `${m.code} at ${m.pointer ?? ''}: ${m.message}`);
  return { numErrors: Number(report.issues?.numErrors ?? NaN), errors: messages };
}

function readGlb(bytes: Buffer): { json: Json; bin: Buffer } {
  if (bytes.length < 20 || bytes.readUInt32LE(0) !== 0x46546c67) throw Error('the file is not a binary glTF file');
  let json: Json | undefined;
  let bin: Buffer = Buffer.alloc(0);
  for (let at = 12; at + 8 <= bytes.length;) {
    const size = bytes.readUInt32LE(at);
    const type = bytes.readUInt32LE(at + 4);
    const body = bytes.subarray(at + 8, at + 8 + size);
    if (type === 0x4e4f534a && !json) json = JSON.parse(body.toString('utf8')) as Json;
    if (type === 0x004e4942 && !bin.length) bin = body;
    at += 8 + size;
  }
  if (!json) throw Error('the .glb holds no JSON chunk');
  return { json, bin };
}

type Matrix = number[];
const IDENTITY: Matrix = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
function multiply(a: Matrix, b: Matrix): Matrix {
  const out = new Array<number>(16).fill(0);
  for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) for (let k = 0; k < 4; k++) out[c * 4 + r]! += a[k * 4 + r]! * b[c * 4 + k]!;
  return out;
}
function localMatrix(n: Json): Matrix {
  if (Array.isArray(n.matrix)) return n.matrix.map(Number);
  const [tx, ty, tz] = (n.translation ?? [0, 0, 0]).map(Number);
  const [x, y, z, w] = (n.rotation ?? [0, 0, 0, 1]).map(Number);
  const [sx, sy, sz] = (n.scale ?? [1, 1, 1]).map(Number);
  return [
    (1 - 2 * (y * y + z * z)) * sx, 2 * (x * y + z * w) * sx, 2 * (x * z - y * w) * sx, 0,
    2 * (x * y - z * w) * sy, (1 - 2 * (x * x + z * z)) * sy, 2 * (y * z + x * w) * sy, 0,
    2 * (x * z + y * w) * sz, 2 * (y * z - x * w) * sz, (1 - 2 * (x * x + y * y)) * sz, 0,
    tx, ty, tz, 1,
  ];
}

function positionsOf(json: Json, bin: Buffer, accessorIndex: number): Vec3[] {
  const accessor = json.accessors?.[accessorIndex] as Json | undefined;
  if (!accessor || accessor.type !== 'VEC3' || accessor.componentType !== 5126 || accessor.sparse) throw Error(`POSITION accessor ${accessorIndex} is not a plain float VEC3 accessor: ${JSON.stringify(accessor)}`);
  const view = json.bufferViews?.[accessor.bufferView] as Json | undefined;
  if (!view || view.buffer !== 0 || json.buffers?.[0]?.uri !== undefined) throw Error(`POSITION accessor ${accessorIndex} doesn't read from the .glb's binary chunk`);
  const stride = Number(view.byteStride ?? 12);
  const start = Number(view.byteOffset ?? 0) + Number(accessor.byteOffset ?? 0);
  const out: Vec3[] = [];
  for (let i = 0; i < accessor.count; i++) out.push([0, 1, 2].map((k) => bin.readFloatLE(start + i * stride + k * 4)) as Vec3);
  return out;
}

export function glbWorldBounds(bytes: Buffer): Bounds {
  const { json, bin } = readGlb(bytes);
  const min: Vec3 = [Infinity, Infinity, Infinity];
  const max: Vec3 = [-Infinity, -Infinity, -Infinity];
  const visit = (index: number, parent: Matrix) => {
    const n = json.nodes[index] as Json;
    const world = multiply(parent, localMatrix(n));
    if (typeof n.mesh === 'number') for (const p of json.meshes[n.mesh].primitives as Json[]) {
      for (const [x, y, z] of positionsOf(json, bin, p.attributes.POSITION)) {
        const at = [0, 1, 2].map((r) => world[r]! * x + world[4 + r]! * y + world[8 + r]! * z + world[12 + r]!);
        for (let k = 0; k < 3; k++) { min[k] = Math.min(min[k]!, at[k]!); max[k] = Math.max(max[k]!, at[k]!); }
      }
    }
    for (const child of (n.children ?? []) as number[]) visit(child, world);
  };
  const scene = json.scenes?.[json.scene ?? 0] as Json | undefined;
  for (const root of (scene?.nodes ?? []) as number[]) visit(root, IDENTITY);
  return { min, max };
}

export const isGlb = (bytes: Buffer): boolean => bytes.length >= 4 && bytes.readUInt32LE(0) === 0x46546c67;
