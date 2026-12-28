import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, expect } from 'vitest';
import { DAY_SKY, FILMIC, PLAIN, camera, material, sessionDoc, sun } from '../2017/helpers.ts';
import { REPO, arr, inconclusive, isObject, obj, sha256, shown, writeJson, type JsonObject, type JsonValue } from '../2757/helpers.ts';
import { FOV, HD, type Size, type V3 } from './formula.ts';

export { REPO, arr, inconclusive, isObject, obj, sha256, shown, writeJson, type JsonObject, type JsonValue };
export { failsNaming, none, requireMetal, useBin } from '../2757/helpers.ts';
export { decodePng, encodeApng, encodePng, type Image } from '../2017/helpers.ts';

export const TIMEOUT = 1_150_000;
export const SLOW = 3_500_000;
export type GpuPlant = 'chunks_keep_previous_selection' | 'chunks_settled_draws_ancestor' | 'chunks_export_draws_parent' | 'chunks_probe_trusts_declared' | 'chunks_loader_never_cancels';

export function useFolder(): () => string {
  let dir = '';
  beforeAll(() => { dir = mkdtempSync(join(tmpdir(), 'deep-199-')); });
  afterAll(() => { if (dir) rmSync(dir, { recursive: true, force: true }); dir = ''; });
  return () => dir;
}

export function runGpu(bin: string, out: string, calls: readonly JsonObject[], planted?: GpuPlant): JsonObject[] {
  const args = ['run', ...(planted ? ['--planted', planted] : [])];
  const name = `deep-gpu ${args.join(' ')}`;
  const r = spawnSync(bin, args, { cwd: REPO, input: `${JSON.stringify({ out, calls })}\n`, encoding: 'utf8', maxBuffer: 2 ** 31, timeout: SLOW - 200_000, killSignal: 'SIGKILL' });
  expect((r.error as NodeJS.ErrnoException | undefined)?.code === 'ETIMEDOUT' ? 'timed out' : '', `${name} finished in time`).toBe('');
  expect(r.status, `${name} exits 0; stdout: ${(r.stdout ?? '').slice(0, 1500)}; stderr: ${(r.stderr ?? '').slice(-3000)}`).toBe(0);
  const lines = (r.stdout ?? '').split('\n').filter((l) => l !== '');
  expect(lines.length, `${name} answers one line`).toBe(1);
  const answer = obj(JSON.parse(lines[0]!) as JsonValue, `${name}: the answer`);
  expect(answer['ok'], `${name} answered the run: ${shown(answer, 3000)}`).toBe(true);
  const replies = arr(answer['replies'], `${name}: replies`).map((x, i) => obj(x, `${name}: replies[${i}]`));
  expect(replies.length, `${name}: one reply per call`).toBe(calls.length);
  return replies;
}

export function framesOf(reply: JsonObject, what: string): JsonObject[] {
  if (reply['code'] === 'unsupported_platform') inconclusive(`${what}: view3d answered unsupported_platform on ${process.platform}`);
  expect(reply['code'], `${what} is drawn, not refused: ${shown(reply)}`).toBeUndefined();
  return arr(reply['frames'], `${what}: frames`).map((f, i) => obj(f, `${what}: frames[${i}]`));
}
export function frameAt(frames: readonly JsonObject[], n: number, what: string): JsonObject {
  const found = frames.find((f) => f['frame'] === n);
  if (!found) return expect.fail(`${what}: the reply holds no frame ${n}; it holds ${shown(frames.map((f) => f['frame'] ?? null))}`);
  return found;
}
export function namedFile(out: string, hash: JsonValue | undefined, ext: string, what: string): Buffer {
  expect(hash, `${what} is written, named by a SHA-256`).toMatch(/^[0-9a-f]{64}$/);
  const file = readFileSync(join(out, `${String(hash)}.${ext}`));
  expect(sha256(file), `${what}'s file hashes to its name`).toBe(hash);
  return file;
}
export function hashOf(frame: JsonObject, what: string): string {
  expect(frame['pixel_hash'], `${what} carries a pixel hash`).toMatch(/^[0-9a-f]{64}$/);
  return String(frame['pixel_hash']);
}

export interface ChunkRow { item: string; selected: number[]; drawn: number[]; points: number | null; raw: JsonObject }
const ids = (v: JsonValue | undefined, what: string): number[] => arr(v, what).map((x) => Number(x)).sort((a, b) => a - b);
export function chunkRow(frame: JsonObject, item: string, what: string): ChunkRow {
  const rows = arr(frame['chunks'], `${what}: the frame's chunks rows`).map((r, i) => obj(r, `${what}: chunks[${i}]`));
  const row = rows.find((r) => r['item'] === item);
  if (!row) return expect.fail(`${what}: no chunks row for the item ${item}: ${shown(rows)}`);
  return { item, selected: ids(row['selected'], `${what}: selected`), drawn: ids(row['drawn'], `${what}: drawn`), points: typeof row['points'] === 'number' ? row['points'] : null, raw: row };
}
export function reading(holder: JsonObject, name: string, what: string): number {
  const v = holder[name];
  if (typeof v !== 'number' || !Number.isFinite(v)) return expect.fail(`${what} carries no number ${name}: ${shown(holder)}`);
  return v;
}

export interface Refusal { code: string; chunk: number | null; declared: number | null; measured: number | null; said: string }
const numberOr = (v: JsonValue | undefined): number | null => (typeof v === 'number' ? v : null);
export function refusalOf(entry: JsonObject): Refusal | null {
  const listed = Array.isArray(entry['errors']) ? entry['errors'].filter(isObject) : [];
  const issues = Array.isArray(entry['issues']) ? entry['issues'].filter(isObject) : [];
  const found = [entry, ...listed, ...issues].find((e) => typeof e['code'] === 'string' && 'chunk' in e) ?? [entry, ...listed, ...issues].find((e) => typeof e['code'] === 'string');
  if (!found) return null;
  const actual = isObject(found['actual']) ? found['actual'] : {};
  return {
    code: String(found['code']), chunk: numberOr(found['chunk'] ?? actual['chunk']), declared: numberOr(found['declared'] ?? actual['declared']),
    measured: numberOr(found['measured'] ?? actual['measured']), said: shown(entry),
  };
}
export function probed(bin: string, out: string, store: string, tree: { sha: string; path: string }, planted?: GpuPlant): Refusal | null {
  const [reply] = runGpu(bin, out, [{ call: 'probe', files: { [tree.sha]: tree.path }, store }], planted);
  const probes = arr(reply!['probes'], 'the probe reply\'s probes').map((p, i) => obj(p, `probes[${i}]`));
  expect(probes.length, `the probe answers the one tree: ${shown(reply)}`).toBe(1);
  expect(probes[0]!['sha256'], 'the probe names the tree it read').toBe(tree.sha);
  return refusalOf(probes[0]!);
}
export function refusedWith(found: Refusal | null, code: string, chunk: number, what: string): Refusal {
  if (!found) return expect.fail(`${what} is refused at probe with ${code}, but the probe accepted it`);
  expect({ code: found.code, chunk: found.chunk }, `${what}: ${found.said}`).toEqual({ code, chunk });
  return found;
}

export type Look = 'plain' | 'filmic';
export const lookOf = (look: Look): JsonObject => (look === 'filmic' ? FILMIC : PLAIN);
export const ITEM = 'chunked';
export interface Scene { items: Record<string, JsonObject>; eye: V3; target: V3; far: number; near?: number; size?: Size; extra?: JsonObject }
export function sceneDoc(id: string, scene: Scene): JsonObject {
  return sessionDoc(id, scene.size ?? HD, {
    cam: camera(scene.eye, scene.target, FOV, scene.near ?? 1, scene.far), sky: DAY_SKY, sun: sun(3, [-40, 30, 0]), ground_paint: material([0.42, 0.45, 0.3], 0.9), ...scene.items,
  }, { description: `${id}: a #199 acceptance fixture.`, seed: 199, ...scene.extra });
}
export const meshItem = (tree: string): JsonObject => ({ kind: 'mesh.asset@1', params: { chunks: tree } });
export const plateItem = (tree: string): JsonObject => ({ kind: 'plate@1', params: { terrain: { heights: tree } }, material: 'ground_paint' });
export const pointItem = (tree: string): JsonObject => ({ kind: 'mark.point@1', params: { chunks: tree, size: 2 } });
export const showpiece = (bytes: number): JsonObject => ({ budget: { class: 'showpiece' }, residency: { bytes } });

export interface Key { t: string; value: number }
export function channels(axes: { path: string; keys: Key[]; interp: 'hold' | 'linear' }[]): JsonObject {
  const out: JsonObject = {};
  axes.forEach((axis, i) => {
    const keys: JsonObject = {};
    axis.keys.forEach((key, k) => { keys[`k${String(k).padStart(4, '0')}`] = { t: key.t, value: key.value, interp: axis.interp }; });
    out[`c${String(i).padStart(2, '0')}`] = { target: axis.path, type: 'f32', keys };
  });
  return { channels: out };
}
export function stepped(fps: number, poses: readonly V3[], field: 'position' | 'target' = 'position'): { path: string; keys: Key[]; interp: 'hold' }[] {
  const at = (n: number): string => (n === 0 ? '0s' : `${(n / fps - 0.5 / fps).toFixed(3)}s`);
  return [0, 1, 2].map((axis) => ({ path: `items/cam/params/${field}/${axis}`, interp: 'hold' as const, keys: poses.map((pose, n) => ({ t: at(n), value: pose[axis]! })) }));
}

export interface View { doc: JsonObject; store: string; frames: number; from?: number; fps?: number; look?: Look; cls?: 'live' | 'export'; capture?: 'every' | number[]; targets?: string[]; more?: JsonObject }
export function viewCall(out: string, v: View): JsonObject {
  return {
    call: 'view3d', doc: writeJson(out, `${String(v.doc['id'])}-${v.cls ?? 'export'}-${v.from ?? 0}`, v.doc), look: lookOf(v.look ?? 'plain'), size: v.doc['size']!, class: v.cls ?? 'export', store: v.store,
    fps: v.fps ?? 30, from: v.from ?? 0, frames: v.frames, capture: v.capture ?? [], targets: v.targets ?? ['final'], chunks: true, ...v.more,
  };
}
