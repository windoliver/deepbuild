import { spawnSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect } from 'vitest';
import { brief, isObject, putEvidence, run, sha256, type JsonObject, type JsonValue } from '../../1938/helpers.ts';
import { GlbWriter } from '../../435/import/fixtures.ts';

for (const key of Object.keys(process.env)) if (/^GIT_/.test(key)) delete process.env[key];

export const AC17 = 'AC17 #436.3453caac';
export const TIMEOUT = 3_600_000;
export const PLANTED = 'print_in_metres';
export const SIDE_MM = 20;
export const SIDE_TOLERANCE_MM = 0.001;
export const VOLUME_MM3 = 8000;
export const VOLUME_TOLERANCE = 1e-6;
export const TRAY_OPEN_EDGES = 4;

const HERE = dirname(fileURLToPath(import.meta.url));
const READER_SCRIPT = join(HERE, 'read_3mf.py');
export const PRIVATE_RUNNER = process.env['DEEP_PRIVATE_RUNNER'] ?? join(homedir(), '.deepbuild', 'private-runner');
export const LIB3MF = { tool: 'lib3mf@2.4.1', file: 'lib3mf.2.4.1.0.dylib', sha256: 'c9bf84d02635f6e3e13786bf83da6785a2ec0b0f1b812d37b0cb89cdf69719c5' };

const homeless = (path: string): string => path.split(homedir()).join('~');
function blocked(reason: string): never {
  throw Error(`BLOCKED: ${reason}; this is not a pass`);
}

export function obj(v: JsonValue | undefined, what: string): JsonObject {
  expect(isObject(v), `${what} is an object, got ${brief(v)}`).toBe(true);
  return v as JsonObject;
}

export function valuesUnder(v: JsonValue | undefined, key: string): JsonValue[] {
  if (Array.isArray(v)) return v.flatMap((x) => valuesUnder(x, key));
  if (!isObject(v)) return [];
  return Object.entries(v).flatMap(([k, x]) => [...(k === key ? [x] : []), ...valuesUnder(x, key)]);
}
export function stringsIn(v: JsonValue | undefined): string[] {
  if (typeof v === 'string') return [v];
  if (Array.isArray(v)) return v.flatMap(stringsIn);
  if (isObject(v)) return Object.values(v).flatMap(stringsIn);
  return [];
}

const DOC = '01JB0436P00000000000000001';
const YOU = { pid: 3002, start: 3_000 };
const PROCESSES: JsonObject[] = [
  { pid: 1, ppid: 0, start: 0 }, { pid: 3000, ppid: 1, start: 100 }, { pid: 3001, ppid: 3000, start: 110 }, { pid: 3002, ppid: 3001, start: 3_000 },
];
const CAMERA: JsonObject = { kind: 'camera@1', params: { projection: 'perspective', position: [0.08, 0.06, 0.1], target: [0, 0.01, 0], fov: 45 } };

function sceneOf(id: string, items: Record<string, JsonObject>, extra: JsonObject = {}): JsonObject {
  const withIds: JsonObject = {};
  let k = 0;
  for (const [key, item] of Object.entries(items)) withIds[key] = { id: key, name: key, order: `a${String(k++).padStart(4, '0')}`, ...item };
  return {
    id, format: 1, profile: 'scene', title: id, description: `${id}: a #436 print acceptance fixture.`, size: [960, 540], camera: 'cam', safe: 24,
    requires: { modules: { scene3d: '^1' } }, ...extra, items: withIds,
  };
}

export function calibrationCube(): JsonObject {
  return sceneOf('cube-436', {
    cam: CAMERA,
    cube: { kind: 'mark.box@1', params: { size: [SIDE_MM / 1000, SIDE_MM / 1000, SIDE_MM / 1000] }, at: { pos: [0, SIDE_MM / 2000, 0] } },
  });
}

const S = SIDE_MM / 1000;
const TRAY_CORNERS = [0, 1, 2, 3, 4, 5, 6, 7].map((i) => [(i & 1) * S, ((i >> 1) & 1) * S, ((i >> 2) & 1) * S]);
const TRAY_TRIANGLES = [0, 1, 5, 0, 5, 4, 0, 2, 3, 0, 3, 1, 4, 5, 7, 4, 7, 6, 0, 4, 6, 0, 6, 2, 1, 3, 7, 1, 7, 5];
function trayGlb(): Buffer {
  const w = new GlbWriter({ scenes: [{ nodes: [0] }] });
  const normals = TRAY_CORNERS.flatMap((p) => {
    const d = p.map((c) => c - S / 2);
    const n = Math.hypot(...d);
    return d.map((c) => c / n);
  });
  const attributes = { POSITION: w.positions(TRAY_CORNERS.flat()), NORMAL: w.floats(normals, 'VEC3') };
  w.json['meshes'] = [{ name: 'tray', primitives: [{ attributes, indices: w.indices(TRAY_TRIANGLES) }] }];
  w.json['nodes'] = [{ name: 'tray', mesh: 0 }];
  return w.build();
}
export function openTray(evidence: string): JsonObject {
  const sha = putEvidence(evidence, trayGlb());
  return sceneOf('tray-436', {
    cam: CAMERA,
    tray: { kind: 'mesh.asset@1', params: { sha256: sha, node: { scene: 0 } }, at: { pos: [0, 0, 0] } },
  }, { assets: { tray: { sha256: sha, kind: 'mesh', license: { id: 'CC0-1.0', terms: 'https://creativecommons.org/publicdomain/zero/1.0/legalcode', shareable: true, credit: 'Made by this suite' } } } });
}

export const printOutput = (file: string, format: '3mf' | 'stl'): JsonObject => ({ profile: 'print', file, format });

export interface ExportCall { out: string; outputs: JsonObject }
export function exportReplies(bin: string, evidence: string, document: JsonObject, calls: ExportCall[], planted?: string): JsonObject[] {
  const replies = run(bin, {
    evidence, sessions: {}, processes: PROCESSES, panels: { main: { rect: [0, 0, 1920, 1080] } }, docs: { [DOC]: { panel: 'main' } }, ...(planted ? { planted } : {}),
    calls: [
      { call: 'deep show', peer: YOU, doc: DOC, document, include: ['issues'] },
      ...calls.map((c): JsonObject => ({ call: 'export', doc: DOC, out: c.out, video: { codec: 'gltf' }, range: { still: { t: 0 } }, gltf: { outputs: c.outputs } })),
    ],
  });
  expect(replies[0]!['outcome'], `${String(document['id'])} is presented for its export: ${brief(replies[0])}`).toBe('presented');
  return replies.slice(1);
}

export type Triangle = number[][];
export interface Measure { extents: number[]; volume: number }
export function measure(triangles: Triangle[]): Measure {
  const min = [Infinity, Infinity, Infinity];
  const max = [-Infinity, -Infinity, -Infinity];
  let volume = 0;
  for (const [a, b, c] of triangles) {
    for (const p of [a!, b!, c!]) for (let k = 0; k < 3; k++) { min[k] = Math.min(min[k]!, p[k]!); max[k] = Math.max(max[k]!, p[k]!); }
    volume += (a![0]! * (b![1]! * c![2]! - b![2]! * c![1]!) + a![1]! * (b![2]! * c![0]! - b![0]! * c![2]!) + a![2]! * (b![0]! * c![1]! - b![1]! * c![0]!)) / 6;
  }
  return { extents: [0, 1, 2].map((k) => max[k]! - min[k]!), volume };
}
export function cubeSizeFailures(triangles: Triangle[], file: string): string[] {
  if (triangles.length === 0) return [`${file} reads back no triangles`];
  const m = measure(triangles);
  const failures = m.extents.flatMap((e, k) => (Math.abs(e - SIDE_MM) <= SIDE_TOLERANCE_MM ? [] : [`${file} reads back ${e} mm along ${'xyz'[k]}, not ${SIDE_MM}.000 within ${SIDE_TOLERANCE_MM} mm`]));
  if (!(Math.abs(m.volume - VOLUME_MM3) <= VOLUME_MM3 * VOLUME_TOLERANCE)) failures.push(`${file} reads back a volume of ${m.volume} mm³, not ${VOLUME_MM3} within ${VOLUME_TOLERANCE} relative`);
  return failures;
}

export function binaryStlTriangles(bytes: Buffer, file: string): { triangles: Triangle[]; failures: string[] } {
  const count = bytes.length >= 84 ? bytes.readUInt32LE(80) : -1;
  if (bytes.length !== 84 + 50 * count) return { triangles: [], failures: [`${file} isn't a binary STL: ${bytes.length} bytes, where an 80-byte header and a count of ${count} make ${84 + 50 * count}`] };
  const triangles: Triangle[] = [];
  for (let t = 0; t < count; t++) {
    const at = 84 + 50 * t + 12;
    triangles.push([0, 1, 2].map((v) => [0, 1, 2].map((k) => bytes.readFloatLE(at + 12 * v + 4 * k))));
  }
  return { triangles, failures: [] };
}

function pinned3mfReader(): { python: string; library: string } {
  const venv = join(PRIVATE_RUNNER, 'boolean', 'venv');
  const python = join(venv, 'bin', 'python');
  if (!existsSync(python)) blocked(`no Python at ${homeless(python)} to run the pinned 3MF reader ${LIB3MF.tool}: install the private runner's boolean venv (its README, boolean/requirements.txt)`);
  const lib = join(venv, 'lib');
  const library = (existsSync(lib) ? readdirSync(lib) : []).map((v) => join(lib, v, 'site-packages', 'pymeshlab', 'Frameworks', LIB3MF.file)).find((p) => existsSync(p));
  if (!library) blocked(`no ${LIB3MF.file} under ${homeless(lib)}/*/site-packages/pymeshlab/Frameworks: the pinned 3MF reader ${LIB3MF.tool} comes with the private runner's boolean venv (its README, boolean/requirements.txt)`);
  const hash = sha256(readFileSync(library));
  if (hash !== LIB3MF.sha256) blocked(`${homeless(library)} hashes to ${hash}, not the pinned ${LIB3MF.tool}'s ${LIB3MF.sha256}`);
  return { python, library };
}

export interface ThreeMfReading { reader: string; error: string | null; warnings: { code: number; message: string }[]; unit: string | number | null; items: { triangles: Triangle[] }[] }
export function readWithPinned3mfReader(path: string): ThreeMfReading {
  const { python, library } = pinned3mfReader();
  const r = spawnSync(python, ['-I', READER_SCRIPT, library, path], { encoding: 'utf8', maxBuffer: 256 * 1024 * 1024 });
  if (r.error || r.status !== 0) throw Error(`the pinned 3MF reader ${LIB3MF.tool} didn't finish on ${path}: ${r.error?.message ?? `exit ${r.status}`} ${(r.stderr ?? '').slice(-2000)}`);
  return JSON.parse(r.stdout) as ThreeMfReading;
}

export { brief, isObject, sha256, type JsonObject, type JsonValue };
