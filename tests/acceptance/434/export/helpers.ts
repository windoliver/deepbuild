import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { expect } from 'vitest';
import { importHolds } from '../../../../packages/jobs/asset-tools/check/outside.mjs';
import { brief, isObject, run, sha256, type JsonObject, type JsonValue } from '../../1938/helpers.ts';

for (const key of Object.keys(process.env)) if (/^GIT_/.test(key)) delete process.env[key];

export const AC = {
  1: 'AC1 #434.f8285f6a',
  2: 'AC2 #434.1e707b93',
  4: 'AC4 #434.e9cb8223',
  5: 'AC5 #434.cfc1af65',
  6: 'AC6 #434.27515aff',
} as const;
export const TIMEOUT = 3_600_000;
export const VALIDATOR_TOOL = 'gltf-validator@2.0.0-dev.3.10';
export type Planted = 'drops_unlisted_item';

export function obj(v: JsonValue | undefined, what: string): JsonObject {
  expect(isObject(v), `${what} is an object, got ${brief(v)}`).toBe(true);
  return v as JsonObject;
}
export function arr(v: JsonValue | undefined, what: string): JsonValue[] {
  expect(Array.isArray(v), `${what} is an array, got ${brief(v)}`).toBe(true);
  return v as JsonValue[];
}
export function num(v: JsonValue | undefined, what: string): number {
  expect(typeof v === 'number' && Number.isFinite(v), `${what} is a number, got ${brief(v)}`).toBe(true);
  return v as number;
}

const DOC = '01JB0434D00000000000000001';
const YOU = { pid: 3002, start: 3_000 };
const PROCESSES: JsonObject[] = [
  { pid: 1, ppid: 0, start: 0 }, { pid: 3000, ppid: 1, start: 100 }, { pid: 3001, ppid: 3000, start: 110 }, { pid: 3002, ppid: 3001, start: 3_000 },
];

export function sceneOf(id: string, items: Record<string, JsonObject>, extra: JsonObject = {}): JsonObject {
  const withIds: JsonObject = {};
  let k = 0;
  for (const [key, item] of Object.entries(items)) withIds[key] = { id: key, name: key, order: `a${String(k++).padStart(4, '0')}`, ...item };
  return {
    id, format: 1, profile: 'scene', title: id, description: `${id}: a #434 acceptance fixture.`, size: [960, 540], camera: 'cam', safe: 24,
    requires: { modules: { scene3d: '^1' } }, ...extra, items: withIds,
  };
}

export interface ExportCall { out: string; gltf?: JsonObject; t?: number }
export function exportScenario(evidence: string, document: JsonObject, calls: ExportCall[], planted?: Planted): JsonObject {
  return {
    evidence, sessions: {}, processes: PROCESSES, panels: { main: { rect: [0, 0, 1920, 1080] } }, docs: { [DOC]: { panel: 'main' } }, ...(planted ? { planted } : {}),
    calls: [
      { call: 'deep show', peer: YOU, doc: DOC, document, include: ['issues'] },
      ...calls.map((c): JsonObject => ({ call: 'export', doc: DOC, out: c.out, video: { codec: 'gltf' }, range: { still: { t: c.t ?? 0 } }, gltf: c.gltf ?? { keep: { ids: 'extras' } } })),
    ],
  };
}
export function exportReplies(bin: string, evidence: string, document: JsonObject, calls: ExportCall[], planted?: Planted): JsonObject[] {
  const replies = run(bin, exportScenario(evidence, document, calls, planted));
  expect(replies[0]!['outcome'], `${String(document['id'])} is presented for its export: ${brief(replies[0])}`).toBe('presented');
  return replies.slice(1);
}
export function receiptOf(reply: JsonObject, what: string): JsonObject {
  expect(reply['outcome'], `${what} is exported: ${brief(reply, 3000)}`).toBe('exported');
  return obj(reply['receipt'], `${what}: receipt`);
}
export function storedBytes(evidence: string, hash: JsonValue | undefined, what: string): Buffer {
  expect(typeof hash === 'string' && /^[0-9a-f]{64}$/.test(hash), `${what} is named by a SHA-256, got ${brief(hash)}`).toBe(true);
  const h = hash as string;
  const path = join(evidence, h.slice(0, 2), h.slice(2));
  expect(existsSync(path), `${what} is in the evidence store at ${h.slice(0, 2)}/${h.slice(2)}`).toBe(true);
  const bytes = readFileSync(path);
  expect(sha256(bytes), `${what} hashes to its name`).toBe(h);
  return bytes;
}
export function writtenFile(path: string, receipt: JsonObject, name: string): Buffer {
  expect(existsSync(path), `the export wrote ${name}`).toBe(true);
  const bytes = readFileSync(path);
  expect(obj(receipt['files'], 'receipt.files')[name], `receipt.files names ${name} by its SHA-256`).toBe(sha256(bytes));
  return bytes;
}

export interface Warning { item: string; what: string }
export const warningsOf = (receipt: JsonObject): Warning[] =>
  arr(receipt['warnings'], 'receipt.warnings').map((w, i) => {
    const o = obj(w, `receipt.warnings[${i}]`);
    return { item: String(o['item']), what: typeof o['what'] === 'string' ? o['what'] : JSON.stringify(o['what'] ?? '') };
  });

export interface Issue { code: string; ids: string[]; raw: JsonObject }
export const issuesOf = (reply: JsonObject): Issue[] =>
  (Array.isArray(reply['issues']) ? reply['issues'] : []).filter(isObject).map((i) => ({
    code: String(i['code']), ids: Array.isArray(i['ids']) ? i['ids'].map(String) : [], raw: i,
  }));

export interface GNode { name?: string; mesh?: number; children?: number[]; matrix?: number[]; translation?: number[]; rotation?: number[]; scale?: number[]; extras?: JsonValue }
export interface GPrimitive { attributes: Record<string, number>; indices?: number; material?: number; mode?: number; targets?: Record<string, number>[] }
export interface GMesh { name?: string; primitives: GPrimitive[]; extras?: JsonValue }
export interface GAccessor { bufferView?: number; byteOffset?: number; componentType: number; normalized?: boolean; count: number; type: string }
export interface GView { buffer?: number; byteOffset?: number; byteLength: number; byteStride?: number }
export interface GMaterial { name?: string; pbrMetallicRoughness?: { baseColorFactor?: number[] }; emissiveFactor?: number[]; extras?: JsonValue }
export interface GltfJson { nodes?: GNode[]; meshes?: GMesh[]; accessors?: GAccessor[]; bufferViews?: GView[]; materials?: GMaterial[]; animations?: JsonObject[] }
export interface Gltf { json: GltfJson; bin: Buffer }

export function readGlb(bytes: Buffer, what: string): Gltf {
  expect(bytes.length >= 20 && bytes.readUInt32LE(0) === 0x46546c67, `${what} is a binary glTF file`).toBe(true);
  let json: GltfJson | undefined;
  let bin: Buffer = Buffer.alloc(0);
  for (let at = 12; at + 8 <= bytes.length;) {
    const size = bytes.readUInt32LE(at);
    const type = bytes.readUInt32LE(at + 4);
    const body = bytes.subarray(at + 8, at + 8 + size);
    if (type === 0x4e4f534a && !json) json = JSON.parse(body.toString('utf8')) as GltfJson;
    else if (type === 0x004e4942) bin = body;
    at += 8 + size;
  }
  expect(json, `${what} holds a JSON chunk`).toBeDefined();
  return { json: json!, bin };
}

const WIDTH: Record<number, number> = { 5120: 1, 5121: 1, 5122: 2, 5123: 2, 5125: 4, 5126: 4 };
const COMPONENTS: Record<string, number> = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT2: 4, MAT3: 9, MAT4: 16 };
function readComponent(bin: Buffer, at: number, type: number, normalized: boolean): number {
  switch (type) {
    case 5120: { const v = bin.readInt8(at); return normalized ? Math.max(v / 127, -1) : v; }
    case 5121: { const v = bin.readUInt8(at); return normalized ? v / 255 : v; }
    case 5122: { const v = bin.readInt16LE(at); return normalized ? Math.max(v / 32767, -1) : v; }
    case 5123: { const v = bin.readUInt16LE(at); return normalized ? v / 65535 : v; }
    case 5125: return bin.readUInt32LE(at);
    default: return bin.readFloatLE(at);
  }
}
export function accessorValues(g: Gltf, index: number): number[] {
  const a = g.json.accessors![index]!;
  const n = COMPONENTS[a.type]!;
  const width = WIDTH[a.componentType]!;
  const out = new Array<number>(a.count * n).fill(0);
  if (a.bufferView === undefined) return out;
  const view = g.json.bufferViews![a.bufferView]!;
  const stride = view.byteStride ?? n * width;
  const base = (view.byteOffset ?? 0) + (a.byteOffset ?? 0);
  for (let i = 0; i < a.count; i++) for (let c = 0; c < n; c++) out[i * n + c] = readComponent(g.bin, base + i * stride + c * width, a.componentType, a.normalized === true);
  return out;
}

const byBytes = (a: string, b: string): number => Buffer.compare(Buffer.from(a, 'utf8'), Buffer.from(b, 'utf8'));
const u32 = (values: number[]): Buffer => Buffer.from(new Uint32Array(values).buffer);
const f32 = (values: number[]): Buffer => Buffer.from(new Float32Array(values).buffer);
export function geometryHash(g: Gltf, mesh: number, primitive: number, names: string[]): string {
  const p = g.json.meshes![mesh]!.primitives[primitive]!;
  const count = g.json.accessors![p.attributes['POSITION']!]!.count;
  const h = createHash('sha256');
  h.update(u32(p.indices === undefined ? Array.from({ length: count }, (_, i) => i) : accessorValues(g, p.indices)));
  for (const name of [...names].sort(byBytes)) {
    h.update(Buffer.from(name, 'utf8'));
    h.update(Buffer.from([0]));
    h.update(f32(accessorValues(g, p.attributes[name]!)));
  }
  (p.targets ?? []).forEach((target, k) => {
    for (const name of Object.keys(target).sort(byBytes)) {
      h.update(Buffer.from(`targets/${k}/${name}`, 'utf8'));
      h.update(Buffer.from([0]));
      h.update(f32(accessorValues(g, target[name]!)));
    }
  });
  return h.digest('hex');
}
export function hashesOverCarriedAttributes(g: Gltf, mesh: number, primitive: number): Set<string> {
  const names = Object.keys(g.json.meshes![mesh]!.primitives[primitive]!.attributes).filter((n) => n !== 'POSITION');
  const hashes = new Set<string>();
  for (let mask = 0; mask < 1 << names.length; mask++) hashes.add(geometryHash(g, mesh, primitive, ['POSITION', ...names.filter((_, i) => mask & (1 << i))]));
  return hashes;
}

export type M4 = number[];
const IDENTITY: M4 = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
export function multiply(a: M4, b: M4): M4 {
  const out: number[] = [];
  for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) {
    let sum = 0;
    for (let k = 0; k < 4; k++) sum += a[k * 4 + r]! * b[c * 4 + k]!;
    out.push(sum);
  }
  return out;
}
export function localMatrix(n: GNode): M4 {
  if (n.matrix) return n.matrix;
  const [x, y, z, w] = n.rotation ?? [0, 0, 0, 1];
  const [sx, sy, sz] = n.scale ?? [1, 1, 1];
  const t = n.translation ?? [0, 0, 0];
  return [
    (1 - 2 * (y! * y! + z! * z!)) * sx!, 2 * (x! * y! + z! * w!) * sx!, 2 * (x! * z! - y! * w!) * sx!, 0,
    2 * (x! * y! - z! * w!) * sy!, (1 - 2 * (x! * x! + z! * z!)) * sy!, 2 * (y! * z! + x! * w!) * sy!, 0,
    2 * (x! * z! + y! * w!) * sz!, 2 * (y! * z! - x! * w!) * sz!, (1 - 2 * (x! * x! + y! * y!)) * sz!, 0,
    t[0]!, t[1]!, t[2]!, 1,
  ];
}
export function worldMatrix(g: Gltf, node: number): M4 {
  const nodes = g.json.nodes ?? [];
  const parent = nodes.findIndex((n) => (n.children ?? []).includes(node));
  return multiply(parent < 0 ? IDENTITY : worldMatrix(g, parent), localMatrix(nodes[node]!));
}
export const transformPoint = (m: M4, p: number[]): number[] => [0, 1, 2].map((r) => m[r]! * p[0]! + m[4 + r]! * p[1]! + m[8 + r]! * p[2]! + m[12 + r]!);

export const nodesOfItem = (g: Gltf, item: string): number[] =>
  (g.json.nodes ?? []).flatMap((n, i) => (n.name === item || (n.name ?? '').startsWith(`${item}#`) ? [i] : []));

export function triangleCount(g: Gltf): number {
  return (g.json.nodes ?? []).filter((n) => n.mesh !== undefined).reduce((sum, n) => sum + g.json.meshes![n.mesh!]!.primitives.reduce((s, p) => {
    const count = p.indices === undefined ? g.json.accessors![p.attributes['POSITION']!]!.count : g.json.accessors![p.indices]!.count;
    return s + ((p.mode ?? 4) === 4 ? Math.floor(count / 3) : 0);
  }, 0), 0);
}

export interface RoundtripRow { item: string; node: number; mesh: number; primitive: number; hash: string }
export function roundtripRows(receipt: JsonObject): RoundtripRow[] {
  const roundtrip = obj(receipt['roundtrip'], 'receipt.roundtrip');
  return arr(roundtrip['primitives'], 'receipt.roundtrip.primitives').map((r, i) => {
    const o = obj(r, `receipt.roundtrip.primitives[${i}]`);
    return {
      item: String(o['item']), node: num(o['node'], `primitives[${i}].node`), mesh: num(o['mesh'], `primitives[${i}].mesh`),
      primitive: num(o['primitive'], `primitives[${i}].primitive`), hash: String(o['hash']),
    };
  });
}

const VALIDATOR = { version: '2.0.0-dev.3.10', integrity: 'sha512-odJ4k0tRkGXiDGn78yDBg+fBbAIvBnXxh3RwAta0emSxGtyagFE8B4xELB1oYe3S5RD8Ci3uZAsZaascH2LAEQ==' };
type Validator = { validateBytes: (b: Uint8Array, o?: JsonObject | Record<string, unknown>) => Promise<JsonObject> };
async function khronosValidator(): Promise<Validator> {
  const dir = join(homedir(), '.cache', 'deepbuild-acceptance', `gltf-validator-${VALIDATOR.version}`);
  if (!existsSync(join(dir, 'package', 'package.json'))) {
    const url = `https://registry.npmjs.org/gltf-validator/-/gltf-validator-${VALIDATOR.version}.tgz`;
    const got = Buffer.from(await (await fetch(url)).arrayBuffer());
    const integrity = `sha512-${createHash('sha512').update(got).digest('base64')}`;
    if (integrity !== VALIDATOR.integrity) throw Error(`BLOCKED: the Khronos glTF Validator ${VALIDATOR.version} fetched from ${url} hashes to ${integrity}, not the pinned ${VALIDATOR.integrity}`);
    const staging = `${dir}.${process.pid}`;
    mkdirSync(staging, { recursive: true });
    writeFileSync(join(staging, 'validator.tgz'), got);
    const tar = spawnSync('tar', ['-xzf', 'validator.tgz'], { cwd: staging, encoding: 'utf8' });
    if (tar.status !== 0) throw Error(`BLOCKED: the validator's tarball didn't unpack: ${tar.stderr}`);
    renameSync(staging, dir);
  }
  return createRequire(join(dir, 'package', 'package.json'))('./') as Validator;
}
export interface ValidatorReading { errors: number; info: JsonObject; version: string; messages: JsonObject[] }
export async function validate(bytes: Buffer, uri: string): Promise<ValidatorReading> {
  const v = await khronosValidator();
  const report = await v.validateBytes(new Uint8Array(bytes), { uri, externalResourceFunction: (u: string) => Promise.reject(Error(`the .glb names the outside file ${u}`)) });
  return readingOf(report);
}
export function readingOf(report: JsonObject): ValidatorReading {
  const issues = obj(report['issues'], 'the validator report\'s issues');
  return {
    errors: num(issues['numErrors'], 'issues.numErrors'),
    info: isObject(report['info']) ? report['info'] : {},
    version: String(report['validatorVersion']),
    messages: (Array.isArray(issues['messages']) ? issues['messages'] : []).filter(isObject),
  };
}
export function validatorFailures(receipt: JsonObject, file: Buffer, evidence: string, own: ValidatorReading): string[] {
  const failures: string[] = [];
  const v = obj(receipt['validator'], 'receipt.validator');
  if (v['tool'] !== VALIDATOR_TOOL) failures.push(`receipt.validator.tool is ${brief(v['tool'])}, not ${VALIDATOR_TOOL}`);
  if (v['errors'] !== 0) failures.push(`receipt.validator.errors is ${brief(v['errors'])}, not 0`);
  if (v['file'] !== sha256(file)) failures.push(`receipt.validator.file is ${brief(v['file'])}, not the written file's ${sha256(file)}`);
  if (own.errors !== 0) failures.push(`the pinned validator reads ${own.errors} errors in the written file: ${brief(own.messages.filter((m) => m['severity'] === 0) as JsonValue, 2000)}`);
  const stored = readingOf(JSON.parse(storedBytes(evidence, v['report'], 'the validator report').toString('utf8')) as JsonObject);
  if (stored.version !== VALIDATOR.version) failures.push(`the stored validator report is from ${stored.version}, not ${VALIDATOR.version}`);
  if (stored.errors !== 0) failures.push(`the stored validator report holds ${stored.errors} errors`);
  return failures;
}

export function probeHolds(file: Buffer, entry: JsonObject, expectKeys: JsonObject): string[] {
  return (importHolds as (f: Buffer, r: Buffer, l: Buffer, e: JsonObject) => string[])(file, Buffer.from(JSON.stringify(entry)), Buffer.alloc(0), expectKeys);
}

export const STATUS_COLORS: Record<string, string> = {
  pass: '#007429', fail: '#bf232b', invalid: '#8645b0', blocked: '#a44700', inconclusive: '#666600', running: '#0063b8', needs_you: '#8a5900', stale: '#326c6f', idle: '#636464',
};
const srgbToLinear = (c: number): number => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
export function statusNamed(rgb: number[]): string | undefined {
  for (const [name, hex] of Object.entries(STATUS_COLORS)) {
    const coded = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
    const asLinear = coded.map(srgbToLinear);
    if ([coded, asLinear].some((want) => want.every((w, k) => Math.abs(w - rgb[k]!) <= 1.5 / 255))) return name;
  }
  return undefined;
}

export const CAMERA: JsonObject = { kind: 'camera@1', params: { projection: 'perspective', position: [8, 6, 10], target: [2, 1, 1], fov: 45 } };
export const material = (params: JsonObject): JsonObject => ({ kind: 'material@1', params });
export const markBox = (size: number[], pos: number[], more: JsonObject = {}): JsonObject => ({ kind: 'mark.box@1', params: { size }, at: { pos }, ...more });

export const CHIMNEY = { size: [0.5, 1.5, 0.5], pos: [3.2, 3.6, 0.6] };
export function houseDoc(): JsonObject {
  const wall = (a: number[], b: number[]): JsonObject => ({ kind: 'arch.wall@1', params: { a, b, thickness: 0.2, height: 2.7, justify: 'center', outside: 'left', cut_height: 1.2 } });
  return sceneOf('house-434', {
    cam: CAMERA,
    brick: material({ base_color: [0.55, 0.22, 0.15, 1], roughness: 0.8 }),
    wa: wall([0, 0], [4, 0]),
    wb: wall([4, 0], [4, 3]),
    door: { kind: 'arch.opening@1', parent: 'wa', params: { wall: 'wa', type: 'door', at_along: 1, width: 0.9, height: 2.1, sill: 0, swing: 'in', hinge: 'left', open: 0 } },
    floor: { kind: 'arch.slab@1', params: { outline: [[-1, -1], [9, -1], [9, 7], [-1, 7]], holes: ['stair'], thickness: 0.2 }, at: { pos: [0, -0.2, 0] } },
    roof: { kind: 'arch.roof@1', params: { type: 'gable', size: [4.4, 3.4], pitch: 30, overhang: 0.2 }, at: { pos: [2, 2.7, 1.5] } },
    stair: { kind: 'arch.stair@1', params: { type: 'straight', rise: 2.6, width: 0.9 }, at: { pos: [5, 0, 1] } },
    chimney: markBox(CHIMNEY.size, CHIMNEY.pos, { material: 'brick' }),
  }, { requires: { modules: { scene3d: '^1', building: '^1' } } });
}

export { brief, isObject, sha256, type JsonObject, type JsonValue };
