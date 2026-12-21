import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect } from 'vitest';
import { arr, blocked, isObject, num, obj, perspective, sessionDoc, sha256, str, sun, writeJson, type JsonObject, type JsonValue } from '../../423/helpers.ts';
import { KHRONOS_CACHE } from '../../428/helpers.ts';
import { probeCall, probedOf } from '../../435/import/helpers.ts';
import { runGpu } from '../../526-redraft-b/helpers.ts';
import { CC0, evaluationCall, type Issue } from '../../526/import/helpers.ts';

export const AC = {
  1: 'AC1 #528.d2b7b2af',
  4: 'AC4 #528.40953725',
  5: 'AC5 #528.3a40e1b1',
} as const;

export const TIMEOUT = 7_200_000;
export const ITEM = 'model';
export const FLICKS = 705_600_000;
const HERE = dirname(fileURLToPath(import.meta.url));

export type Planted = 'morph_weights_kept_between_frames' | 'targets_count_strict' | 'untargeted_primitive_morphed';

export interface Laid { sha: string; path: string }
export function probeEach(bin: string, out: string, files: Laid[], planted?: Planted): JsonObject[] {
  const replies = runGpu(bin, out, files.map((f) => probeCall({ [f.sha]: f.path })), planted);
  return replies.map((reply, i) => probedOf(reply, [files[i]!.sha], `the probe of ${files[i]!.path}`).entries[0]!);
}

interface Evaluation { doc: string; fps: number; from: number; frames: number; evaluate: string[]; assets: Record<string, string> }
export const view3d = (e: Evaluation, extra: JsonObject = {}): JsonObject => ({ ...evaluationCall(e), ...extra });

export function layoutDoc(dir: string, id: string, sha: string, weights: Record<string, number> | null): string {
  const params: JsonObject = { sha256: sha, node: { scene: 0 }, ...(weights ? { weights } : {}) };
  const base = sessionDoc(id, [64, 48], {
    cam: perspective([0, 0.5, 8], [0, 0.5, 0], 45),
    sun: sun(3, [-50, 30, 0]),
    [ITEM]: { kind: 'mesh.asset@1', params, at: { pos: [0, 0, 0] } },
  });
  return writeJson(dir, id, { ...base, requires: { modules: { scene3d: '^1', motion: '^1' } }, assets: { layouts: { sha256: sha, kind: 'mesh', license: CC0 } } });
}

export interface Evaluated { primitive: number; positions: number[][]; normals: number[][] | null }
export function evaluatedOf(v: JsonValue, what: string): Evaluated[] {
  return arr(v, what).map((p, i) => {
    const o = obj(p, `${what}[${i}]`);
    const rows = (key: string): number[][] =>
      arr(o[key], `${what}[${i}].${key}`).map((q, k) => arr(q, `${what}[${i}].${key}[${k}]`).map((x, j) => num(x, `${what}[${i}].${key}[${k}][${j}]`)));
    return { primitive: num(o['primitive'], `${what}[${i}].primitive`), positions: rows('positions'), normals: Array.isArray(o['normals']) && o['normals'].length > 0 ? rows('normals') : null };
  });
}

export const largestGap = (a: readonly number[], b: readonly number[]): number =>
  a.length !== b.length ? Infinity : Math.max(0, ...a.map((x, k) => Math.abs(x - b[k]!)));
export const sameF32 = (a: readonly number[], b: readonly number[]): boolean =>
  a.length === b.length && a.every((x, k) => Object.is(Math.fround(x), Math.fround(b[k]!)));
export const shownRow = (v: readonly number[]): string => JSON.stringify(v.map((x) => +x.toPrecision(9)));

const UNEQUAL = 'MESH_PRIMITIVES_UNEQUAL_TARGETS_COUNT';
interface Primitive { targets?: JsonValue }
function countsTargetlessAgainstOthers(gltf: JsonObject, pointer: string): boolean {
  const at = /^\/meshes\/(\d+)\/primitives\/(\d+)(\/targets)?$/.exec(pointer);
  if (!at) return false;
  const primitives = obj(arr(gltf['meshes'], 'meshes')[Number(at[1])], `mesh ${at[1]}`)['primitives'] as Primitive[];
  const first = primitives.find((p) => Array.isArray(p.targets));
  const own = primitives[Number(at[2])]!.targets;
  return !Array.isArray(own) || !first || own.length === (first.targets as JsonValue[]).length;
}

interface Message { code: string; severity: number; pointer: string }
export interface Report { issues: { messages: Message[] } }
export interface Judged { errors: Issue[]; warnings: Issue[] }
export function judgedByGltfText(gltf: JsonObject, report: Report): Judged {
  const errors = report.issues.messages.filter((m) => m.severity === 0);
  const allowed = (m: Message): boolean => m.code === UNEQUAL && countsTargetlessAgainstOthers(gltf, m.pointer);
  const issue = (m: Message): Issue => ({ code: m.code, path: m.pointer });
  return { errors: errors.filter((m) => !allowed(m)).map(issue), warnings: errors.filter(allowed).map(issue) };
}

export function warningsOf(entry: JsonObject, what: string): Issue[] {
  expect(entry['code'], `${what} is admitted by the probe, not refused: ${JSON.stringify(entry).slice(0, 800)}`).toBeUndefined();
  return arr(entry['warnings'], `${what}: the probe entry's warnings`).map((v, i) => {
    const o = obj(v, `${what}: warnings[${i}]`);
    return { code: str(o['code'], `${what}: warnings[${i}].code`), path: str(o['path'], `${what}: warnings[${i}].path`) };
  });
}

interface Pin { path: string; sha256: string; size: number }
export const VALIDATOR_FILES = JSON.parse(readFileSync(join(HERE, 'validator-files.json'), 'utf8')) as { repository: string; commit: string; files: Pin[] };
async function pinnedBytes(pin: Pin): Promise<Buffer> {
  const file = join(KHRONOS_CACHE, pin.sha256);
  if (existsSync(file)) { const bytes = readFileSync(file); if (sha256(bytes) === pin.sha256) return bytes; }
  const url = `https://raw.githubusercontent.com/${VALIDATOR_FILES.repository}/${VALIDATOR_FILES.commit}/${encodeURI(pin.path)}`;
  let bytes: Buffer;
  try {
    const response = await fetch(url);
    if (!response.ok) return blocked(`fetching ${pin.path} at ${VALIDATOR_FILES.commit.slice(0, 10)} answered HTTP ${response.status}`, `reach ${url}`);
    bytes = Buffer.from(await response.arrayBuffer());
  } catch (e) {
    return blocked(`${pin.path} isn't cached and the network is unreachable (${(e as Error).message})`, `run once with the network, or place the file at ${file}`);
  }
  expect(sha256(bytes), `${pin.path} at ${VALIDATOR_FILES.commit.slice(0, 10)} has its pinned SHA-256`).toBe(pin.sha256);
  mkdirSync(KHRONOS_CACHE, { recursive: true });
  const temp = `${file}.${process.pid}.tmp`;
  writeFileSync(temp, bytes);
  renameSync(temp, file);
  return bytes;
}

export interface MorphFile { name: string; path: string; sha: string; gltf: JsonObject; report: Report }
export async function morphFiles(into: string): Promise<MorphFile[]> {
  mkdirSync(into, { recursive: true });
  const bytes = new Map<string, Buffer>();
  for (const pin of VALIDATOR_FILES.files) bytes.set(pin.path, await pinnedBytes(pin));
  return VALIDATOR_FILES.files.filter((p) => p.path.endsWith('.gltf')).map((pin) => {
    const name = pin.path.split('/').at(-1)!;
    const path = join(into, name);
    writeFileSync(path, bytes.get(pin.path)!);
    const gltf = JSON.parse(bytes.get(pin.path)!.toString('utf8')) as JsonValue;
    const report = JSON.parse(bytes.get(`${pin.path}.report.json`)!.toString('utf8')) as Report;
    expect(isObject(gltf), `${name} is a glTF JSON object`).toBe(true);
    return { name, path, sha: pin.sha256, gltf: gltf as JsonObject, report };
  });
}
