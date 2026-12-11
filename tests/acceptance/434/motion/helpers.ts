import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect } from 'vitest';
import { putEvidence, run as runShow, type JsonObject, type JsonValue } from '../../1938/helpers.ts';
import { isObject, shown } from '../../435/import/helpers.ts';

for (const key of Object.keys(process.env)) if (/^GIT_/.test(key)) delete process.env[key];

export const AC = {
  10: 'AC10 #434.81f19798',
  11: 'AC11 #434.8a6af780',
  12: 'AC12 #434.f8e0a0c7',
} as const;

export type Planted = 'quaternion_wxyz' | 'alternates_sign' | 'instances_as_meshes' | 'samples_at_30' | 'closing_key_on_loop' | 'matrix_on_animated';

export type M4 = number[];
export type V3 = [number, number, number];
export const FLICKS = 705_600_000;

export const DOC = '01JB0434C00000000000000001';
const YOU = { pid: 3002, start: 3_000 };
const PROCESSES: JsonObject[] = [
  { pid: 1, ppid: 0, start: 0 }, { pid: 3000, ppid: 1, start: 100 }, { pid: 3001, ppid: 3000, start: 110 }, { pid: 3002, ppid: 3001, start: 3_000 },
];
export const CAM: JsonObject = { kind: 'camera@1', params: { projection: 'perspective', position: [0, 3, 14], target: [0, 1, 0], fov: 50, near: 0.1, far: 500 } };
export const PAINT: JsonObject = { kind: 'material@1', params: { base_color: [0.6, 0.45, 0.3, 1], roughness: 0.8 } };
export const box = (size: V3, pos: V3, more: JsonObject = {}): JsonObject => ({ kind: 'mark.box@1', params: { size }, at: { pos }, material: 'paint', ...more });
export const CC0: JsonObject = { id: 'CC0-1.0', terms: 'https://creativecommons.org/publicdomain/zero/1.0/legalcode', shareable: true, credit: 'Made by the #434 acceptance suite' };

export interface Scene { name: string; items: Record<string, JsonObject>; assets?: JsonObject; channels?: JsonObject; constraints?: JsonObject }
export function sceneDocument(s: Scene): JsonObject {
  const items: JsonObject = {};
  Object.entries({ cam: CAM, paint: PAINT, ...s.items }).forEach(([id, item], k) => { items[id] = { id, name: id, order: `a${String(k).padStart(4, '0')}`, ...item }; });
  const moves = s.channels !== undefined || s.constraints !== undefined;
  return {
    id: s.name, format: 1, profile: 'scene', title: s.name, description: `${s.name}: a #434 acceptance fixture.`, size: [320, 240], camera: 'cam', transport: { span: '2s' },
    requires: { modules: { scene3d: '^1', ...(moves ? { motion: '^1' } : {}) } },
    ...(s.assets ? { assets: s.assets } : {}), ...(s.channels ? { channels: s.channels } : {}), ...(s.constraints ? { constraints: s.constraints } : {}),
    items,
  };
}

export const keepAsset = (store: string, bytes: Buffer): string => putEvidence(store, bytes);

export interface Exported { reply: JsonObject; out: string; more: JsonObject[] }
export function exportScene(bin: string, store: string, scene: Scene, gltf: JsonObject, planted?: Planted, more: JsonObject[] = []): Exported {
  const out = join(store, `${scene.name}.glb`);
  const replies = runShow(bin, {
    evidence: store, sessions: {}, processes: PROCESSES, panels: { main: { rect: [0, 0, 1920, 1080] } }, docs: { [DOC]: { panel: 'main' } }, ...(planted ? { planted } : {}),
    calls: [
      { call: 'deep show', peer: YOU, doc: DOC, document: sceneDocument(scene), include: ['issues'] },
      { call: 'export', doc: DOC, out, video: { codec: 'gltf' }, range: { still: { t: 0 } }, gltf },
      ...more,
    ],
  });
  expect(replies[0]!['outcome'], `${scene.name} is presented for its export: ${shown(replies[0])}`).toBe('presented');
  return { reply: replies[1]!, out, more: replies.slice(2) };
}

export function exportedBytes(e: Exported, what: string): Buffer {
  expect(e.reply['outcome'], `${what} is exported: ${shown(e.reply)}`).toBe('exported');
  expect(existsSync(e.out), `${what}: the export wrote ${e.out}`).toBe(true);
  return readFileSync(e.out);
}

export interface Issue { check: string; code: string; raw: JsonObject; text: string }
export function failedIssues(e: Exported, what: string): Issue[] {
  expect(e.reply['outcome'], `${what} fails its export, where the planted exporter is wrong: ${shown(e.reply)}`).toBe('failed');
  const issues = Array.isArray(e.reply['issues']) ? e.reply['issues'].filter(isObject) : [];
  return issues.map((raw) => ({ check: String(raw['check'] ?? e.reply['code'] ?? ''), code: String(raw['code'] ?? ''), raw, text: JSON.stringify(raw) }));
}
export function plantedFailsNaming(e: Exported, what: string, code: string | RegExp, names: readonly (string | RegExp)[]): void {
  const issues = failedIssues(e, what);
  const coded = issues.filter((i) => (typeof code === 'string' ? i.code === code : code.test(i.code) || code.test(i.text)));
  expect(coded.length, `${what}: an issue ${String(code)} among ${shown(e.reply['issues'] ?? null)}`).toBeGreaterThan(0);
  const naming = coded.filter((i) => names.every((n) => (typeof n === 'string' ? i.text.includes(n) : n.test(i.text))));
  expect(naming.length, `${what}: an issue ${String(code)} naming ${names.map(String).join(' and ')}: ${coded.map((i) => i.text).join(' | ')}`).toBeGreaterThan(0);
}

export interface Glb { json: JsonObject; bin: Buffer }
export function readGlb(bytes: Buffer): Glb {
  expect(bytes.readUInt32LE(0), 'the export is a binary glTF (magic glTF)').toBe(0x46546c67);
  let at = 12;
  let json: JsonObject | undefined;
  let bin = Buffer.alloc(0);
  while (at + 8 <= bytes.length) {
    const length = bytes.readUInt32LE(at);
    const type = bytes.readUInt32LE(at + 4);
    const chunk = bytes.subarray(at + 8, at + 8 + length);
    if (type === 0x4e4f534a) json = JSON.parse(chunk.toString('utf8')) as JsonObject;
    if (type === 0x004e4942) bin = Buffer.from(chunk);
    at += 8 + length;
  }
  expect(json, 'the .glb holds a JSON chunk').toBeDefined();
  return { json: json!, bin };
}
const list = (g: Glb, key: string): JsonObject[] => (Array.isArray(g.json[key]) ? (g.json[key] as JsonValue[]).filter(isObject) : []);
export const nodesOf = (g: Glb): JsonObject[] => list(g, 'nodes');
export const animationsOf = (g: Glb): JsonObject[] => list(g, 'animations');

const WIDTH: Record<string, number> = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 };
const BYTES: Record<number, number> = { 5120: 1, 5121: 1, 5122: 2, 5123: 2, 5125: 4, 5126: 4 };
function component(view: DataView, at: number, type: number, normalized: boolean): number {
  switch (type) {
    case 5126: return view.getFloat32(at, true);
    case 5120: { const c = view.getInt8(at); return normalized ? Math.max(c / 127, -1) : c; }
    case 5121: { const c = view.getUint8(at); return normalized ? c / 255 : c; }
    case 5122: { const c = view.getInt16(at, true); return normalized ? Math.max(c / 32767, -1) : c; }
    case 5123: { const c = view.getUint16(at, true); return normalized ? c / 65535 : c; }
    default: return view.getUint32(at, true);
  }
}
export function accessorRows(g: Glb, index: number): number[][] {
  const a = list(g, 'accessors')[index];
  expect(a, `accessor ${index} exists`).toBeDefined();
  const width = WIDTH[String(a!['type'])]!;
  const count = Number(a!['count']);
  if (a!['bufferView'] === undefined) return Array.from({ length: count }, () => new Array<number>(width).fill(0));
  const v = list(g, 'bufferViews')[Number(a!['bufferView'])]!;
  const type = Number(a!['componentType']);
  const size = BYTES[type]!;
  const stride = Number(v['byteStride'] ?? width * size);
  const base = Number(v['byteOffset'] ?? 0) + Number(a!['byteOffset'] ?? 0);
  const view = new DataView(g.bin.buffer, g.bin.byteOffset, g.bin.byteLength);
  const normalized = a!['normalized'] === true;
  return Array.from({ length: count }, (_, i) => Array.from({ length: width }, (_, k) => component(view, base + i * stride + k * size, type, normalized)));
}

export function multiply(a: M4, b: M4): M4 {
  const out = new Array<number>(16).fill(0);
  for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) for (let k = 0; k < 4; k++) out[c * 4 + r]! += a[k * 4 + r]! * b[c * 4 + k]!;
  return out;
}
export function trs(t: readonly number[], q: readonly number[], s: readonly number[]): M4 {
  const [x, y, z, w] = q as [number, number, number, number];
  return [
    (1 - 2 * (y * y + z * z)) * s[0]!, 2 * (x * y + z * w) * s[0]!, 2 * (x * z - y * w) * s[0]!, 0,
    2 * (x * y - z * w) * s[1]!, (1 - 2 * (x * x + z * z)) * s[1]!, 2 * (y * z + x * w) * s[1]!, 0,
    2 * (x * z + y * w) * s[2]!, 2 * (y * z - x * w) * s[2]!, (1 - 2 * (x * x + y * y)) * s[2]!, 0,
    t[0]!, t[1]!, t[2]!, 1,
  ];
}
export const transformPoint = (m: M4, p: readonly number[]): V3 =>
  [0, 1, 2].map((r) => m[r]! * p[0]! + m[4 + r]! * p[1]! + m[8 + r]! * p[2]! + m[12 + r]!) as V3;
export const worstDifference = (a: M4, b: M4): number => Math.max(...a.map((v, i) => Math.abs(v - b[i]!)));

export interface Track { input: number[]; output: number[][]; interpolation: string }
export function tracksOf(g: Glb, animation: JsonObject, node: number): Record<string, Track> {
  const samplers = Array.isArray(animation['samplers']) ? animation['samplers'].filter(isObject) : [];
  const out: Record<string, Track> = {};
  for (const c of (Array.isArray(animation['channels']) ? animation['channels'].filter(isObject) : [])) {
    const target = isObject(c['target']) ? c['target'] : {};
    if (target['node'] !== node) continue;
    const s = samplers[Number(c['sampler'])]!;
    out[String(target['path'])] = { input: accessorRows(g, Number(s['input'])).map((r) => r[0]!), output: accessorRows(g, Number(s['output'])), interpolation: String(s['interpolation'] ?? 'LINEAR') };
  }
  return out;
}
function slerp(a: number[], b: number[], u: number): number[] {
  let d = a.reduce((sum, v, i) => sum + v * b[i]!, 0);
  const bb = d < 0 ? b.map((v) => -v) : b;
  d = Math.abs(d);
  if (d > 0.9999995) return a.map((v, i) => v + (bb[i]! - v) * u);
  const th = Math.acos(Math.min(1, d));
  const sa = Math.sin((1 - u) * th) / Math.sin(th), sb = Math.sin(u * th) / Math.sin(th);
  return a.map((v, i) => sa * v + sb * bb[i]!);
}
export function sampleTrack(track: Track, tau: number, rotation: boolean): number[] {
  const { input, output } = track;
  if (tau <= input[0]!) return output[0]!;
  if (tau >= input[input.length - 1]!) return output[input.length - 1]!;
  let i = 0;
  while (i + 1 < input.length && input[i + 1]! <= tau) i++;
  const u = (tau - input[i]!) / (input[i + 1]! - input[i]!);
  if (track.interpolation === 'STEP') return output[i]!;
  return rotation ? slerp(output[i]!, output[i + 1]!, u) : output[i]!.map((v, k) => v + (output[i + 1]![k]! - v) * u);
}
function localAt(g: Glb, node: number, animation: JsonObject | undefined, tau: number): M4 {
  const n = nodesOf(g)[node]!;
  const tracks = animation ? tracksOf(g, animation, node) : {};
  if (Array.isArray(n['matrix']) && Object.keys(tracks).length === 0) return n['matrix'].map(Number);
  const t = tracks['translation'] ? sampleTrack(tracks['translation'], tau, false) : (n['translation'] as number[] | undefined) ?? [0, 0, 0];
  const r = tracks['rotation'] ? sampleTrack(tracks['rotation'], tau, true) : (n['rotation'] as number[] | undefined) ?? [0, 0, 0, 1];
  const s = tracks['scale'] ? sampleTrack(tracks['scale'], tau, false) : (n['scale'] as number[] | undefined) ?? [1, 1, 1];
  const len = Math.hypot(...r);
  return trs(t, r.map((v) => v / len), s);
}
export function worldAt(g: Glb, node: number, animation?: JsonObject, tau = 0): M4 {
  const parents = new Map<number, number>();
  nodesOf(g).forEach((n, p) => { for (const c of (Array.isArray(n['children']) ? n['children'] : [])) parents.set(Number(c), p); });
  let m = localAt(g, node, animation, tau);
  for (let p = parents.get(node), hops = 0; p !== undefined && hops < 64; p = parents.get(p), hops++) m = multiply(localAt(g, p, animation, tau), m);
  return m;
}

export function nodeNamed(g: Glb, name: string): number {
  const at = nodesOf(g).findIndex((n) => n['name'] === name);
  expect(at, `the export names a node ${name}, the item's ID: ${shown(nodesOf(g).map((n) => n['name'] ?? null))}`).toBeGreaterThanOrEqual(0);
  return at;
}
export function animationNamed(g: Glb, name: string): JsonObject {
  const a = animationsOf(g).find((x) => x['name'] === name);
  expect(a, `the export holds an animation named ${name}, its clip: ${shown(animationsOf(g).map((x) => x['name'] ?? null))}`).toBeDefined();
  return a!;
}

export const nearF32 = (value: number, exact: number): boolean => Math.abs(value - exact) <= Math.max(Math.abs(exact) * 2 ** -23, 1e-9);
