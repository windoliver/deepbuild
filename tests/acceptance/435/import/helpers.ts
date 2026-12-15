import { spawnSync } from 'node:child_process';
import { existsSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect } from 'vitest';
import { importHolds } from '../../../../packages/jobs/asset-tools/check/outside.mjs';
import {
  PLAIN_LOOK, REPO, arr, isObject, num, obj, perspective, sceneAsset, sessionDoc, sha256, shown, str, sun, view3dCall, writeJson,
  type JsonObject, type JsonValue, type V3,
} from '../../423/helpers.ts';

for (const key of Object.keys(process.env)) if (/^GIT_/.test(key)) delete process.env[key];

export const AC = {
  2: 'AC2 #435.4f12ccfa',
  4: 'AC4 #435.353694b6',
  6: 'AC6 #435.5f606fd3',
  7: 'AC7 #435.c9b0b6ff',
  8: 'AC8 #435.80a4c3f8',
  9: 'AC9 #435.6ab2701e',
  13: 'AC13 #435.fb1cb9df',
  14: 'AC14 #435.ea06c87c',
  15: 'AC15 #435.e65d94e4',
} as const;

export const TIMEOUT = 3_600_000;

export type Planted =
  | 'admits_required_extension' | 'instancing_ignored' | 'instancing_outside_node' | 'pointers_ignored' | 'pointers_all_dropped'
  | 'matrix_row_major' | 'trusts_count' | 'duplicate_names_joined' | 'renames_segment' | 'quantized_unnormalized';

export interface Run { replies: JsonObject[]; pid: number }
export function runGpu(bin: string, out: string, calls: JsonObject[], planted?: Planted): Run {
  const args = ['run', ...(planted ? ['--planted', planted] : [])];
  const name = `deep-gpu ${args.join(' ')}`;
  const run = spawnSync(bin, args, { cwd: REPO, input: `${JSON.stringify({ out, calls })}\n`, encoding: 'utf8', maxBuffer: 2 * 1024 * 1024 * 1024, timeout: 1_800_000, killSignal: 'SIGKILL' });
  const timedOut = run.error !== undefined && (run.error as NodeJS.ErrnoException).code === 'ETIMEDOUT';
  if (run.error && !timedOut) throw Error(`${name}: ${run.error.message}`);
  const stdout = run.stdout ?? '';
  expect(timedOut, `${name} finished within its timeout`).toBe(false);
  expect(run.status, `${name} exited 0 (${run.signal ?? 'no signal'}); stdout: ${stdout.slice(0, 1500)}; stderr: ${(run.stderr ?? '').slice(-3000)}`).toBe(0);
  const lines = stdout.split('\n').filter((line) => line !== '');
  expect(lines.length, `${name}: one output line per input line`).toBe(1);
  let answer: JsonValue;
  try { answer = JSON.parse(lines[0]!) as JsonValue; } catch { return expect.fail(`${name}: its answer is not JSON: ${lines[0]!.slice(0, 600)}`); }
  const a = obj(answer, `${name}: the answer`);
  expect(a['ok'], `${name} refused the run: ${shown(a)}`).toBe(true);
  const replies = arr(a['replies'], `${name}: replies`).map((r, i) => obj(r, `${name}: replies[${i}]`));
  expect(replies.length, `${name}: one reply per call`).toBe(calls.length);
  return { replies, pid: run.pid ?? -1 };
}

export function putFile(dir: string, bytes: Buffer): { sha: string; path: string } {
  const sha = sha256(bytes);
  const path = join(dir, sha);
  if (!existsSync(path)) writeFileSync(path, bytes);
  return { sha, path };
}

export const probeCall = (files: Record<string, string>): JsonObject => ({ call: 'probe', files });

export interface Probed { entries: JsonObject[]; worker: number }
export function probedOf(reply: JsonObject, files: string[], what: string): Probed {
  expect(reply['code'], `${what}: the probe call was answered, not refused: ${shown(reply)}`).toBeUndefined();
  const entries = arr(reply['probes'], `${what}: probes`).map((e, i) => obj(e, `${what}: probes[${i}]`));
  expect(entries.map((e) => e['sha256']), `${what}: one probe entry per file, in the order of files' keys`).toEqual(files);
  return { entries, worker: num(obj(reply['worker'], `${what}: worker`)['pid'], `${what}: worker.pid`) };
}

export function probeOne(bin: string, dir: string, bytes: Buffer, what: string, planted?: Planted): JsonObject {
  const f = putFile(dir, bytes);
  const { replies } = runGpu(bin, dir, [probeCall({ [f.sha]: f.path })], planted);
  return probedOf(replies[0]!, [f.sha], what).entries[0]!;
}

export function refusalFailures(entry: JsonObject, code: string, path: string, names: string[], file: string): string[] {
  if (entry['code'] === undefined) return [`${file} was admitted, where the probe must refuse it ${code} at ${path}: ${shown(entry)}`];
  const failures: string[] = [];
  if (entry['code'] !== code) failures.push(`${file} was refused ${String(entry['code'])}, not ${code}`);
  if (entry['path'] !== path) failures.push(`${file}'s refusal points at ${String(entry['path'])}, not ${path}`);
  const what = typeof entry['what'] === 'string' ? entry['what'] : '';
  for (const name of names) if (!what.includes(name)) failures.push(`${file}'s refusal doesn't name ${name}: ${JSON.stringify(entry['what'])}`);
  return failures;
}

export function admittedMesh(entry: JsonObject, what: string): JsonObject {
  expect(entry['code'], `${what} is admitted by the probe, not refused: ${shown(entry)}`).toBeUndefined();
  expect(entry['errors'], `${what}: the import reports no errors`).toEqual([]);
  return obj(obj(entry['probe'], `${what}: probe`)['mesh'], `${what}: probe.mesh`);
}

export interface Dropped { material: JsonValue; input: string }
export function droppedOf(entry: JsonObject, what: string): Dropped[] {
  return arr(entry['dropped'] ?? [], `${what}: dropped`).map((d, i) => {
    const o = obj(d, `${what}: dropped[${i}]`);
    return { material: o['material'] ?? null, input: o['input'] === undefined ? '' : String(o['input']) };
  });
}

export interface IdRow { id: string; node: number; world: number[]; mesh: JsonValue }
export function idsOf(mesh: JsonObject, what: string): IdRow[] {
  return arr(mesh['ids'], `${what}: ids`).map((v, i) => {
    const o = obj(v, `${what}: ids[${i}]`);
    return { id: str(o['id'], `${what}: ids[${i}].id`), node: num(o['node'], `${what}: ids[${i}].node`), world: arr(o['world'], `${what}: ids[${i}].world`).map((x, k) => num(x, `${what}: ids[${i}].world[${k}]`)), mesh: o['mesh'] ?? null };
  });
}

export const assetHolds = (file: Buffer, entry: JsonObject, expectKeys: JsonObject = {}): string[] =>
  (importHolds as (file: Buffer, report: Buffer, log: Buffer, expectKeys: JsonObject) => string[])(file, Buffer.from(JSON.stringify(entry)), Buffer.alloc(0), expectKeys);

export const SIZE: [number, number] = [320, 240];
export function viewOf(bin: string, dir: string, id: string, item: string, file: { sha: string; path: string }, camera: { position: V3; target: V3; fov: number }, extra: JsonObject = {}, planted?: Planted): JsonObject {
  const doc = sessionDoc(id, SIZE, { cam: perspective(camera.position, camera.target, camera.fov), sun: sun(3, [-50, 30, 0]), [item]: sceneAsset(file.sha) });
  const call: JsonObject = { ...view3dCall({ doc: writeJson(dir, id, doc), look: PLAIN_LOOK, size: SIZE, targets: ['final'], assets: { [file.sha]: file.path }, imports: true, receipt: true }), ...extra };
  return runGpu(bin, dir, [call], planted).replies[0]!;
}

export interface Warning { item: JsonValue; what: JsonValue; material: JsonValue; animation: JsonValue; pointer: JsonValue }
export function warningsOf(reply: JsonObject, what: string): Warning[] {
  if (reply['code'] === 'unsupported_platform') expect.fail(`INCONCLUSIVE: ${what} reports unsupported_platform; this is not a pass`);
  expect(reply['code'], `${what} was answered, not refused: ${shown(reply)}`).toBeUndefined();
  const receipt = obj(reply['receipt'], `${what}: receipt`);
  return arr(receipt['warnings'], `${what}: receipt.warnings`).map((w, i) => {
    const o = obj(w, `${what}: receipt.warnings[${i}]`);
    return { item: o['item'] ?? null, what: o['what'] ?? null, material: o['material'] ?? null, animation: o['animation'] ?? null, pointer: o['pointer'] ?? null };
  });
}

export { isObject, num, obj, arr, str, shown, sha256 };
export type { JsonObject, JsonValue, V3 };
