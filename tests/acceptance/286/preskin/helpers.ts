import { spawnSync } from 'node:child_process';
import { expect } from 'vitest';
import {
  ITEM, REPO, arr, cleanEnv, frameAt, framesOf, inconclusive, isObject, none, failsNaming, num, obj, requireMetal, shown, str, tilde, useBin, useDir, valueOf,
  walkDoc, writeAsset, writeJson, type JsonObject, type JsonValue,
} from '../../526/gpu/helpers.ts';

export {
  ITEM, REPO, arr, frameAt, framesOf, inconclusive, isObject, none, failsNaming, num, obj, requireMetal, shown, str, tilde, useBin, useDir, valueOf, walkDoc,
  writeAsset, writeJson, type JsonObject, type JsonValue,
};

export const AC = {
  2: 'AC2 #286.3afa0968',
  5: 'AC5 #286.ed06e857',
  6: 'AC6 #286.5706b22b',
  8: 'AC8 #286.d3648914',
} as const;
export const TIMEOUT = 7_200_000;

export type Planted = 'vertex_steps_per_pass' | 'bone_boxes_ungrown' | 'normal_invalid_written';
export function runGpu(bin: string, out: string, calls: JsonObject[], planted?: Planted): JsonObject[] {
  const args = ['run', ...(planted ? ['--planted', planted] : [])];
  const name = `deep-gpu ${args.join(' ')}`;
  const r = spawnSync(bin, args, { cwd: REPO, input: `${JSON.stringify({ out, calls })}\n`, encoding: 'utf8', maxBuffer: 4 * 1024 * 1024 * 1024, timeout: 3_000_000, killSignal: 'SIGKILL', env: cleanEnv() });
  expect(r.error, `${name} ran: ${r.error?.message}`).toBeUndefined();
  const stdout = r.stdout ?? '';
  expect(r.status, `${name} exited 0 (${r.signal ?? 'no signal'}); stdout: ${tilde(stdout.slice(0, 1500))}; stderr: ${tilde((r.stderr ?? '').slice(-3000))}`).toBe(0);
  const lines = stdout.split('\n').filter((l) => l !== '');
  expect(lines.length, `${name}: one output line per input line`).toBe(1);
  const answer = obj(JSON.parse(lines[0]!) as JsonValue, `${name}: the answer`);
  expect(answer['ok'], `${name} answered the run: ${tilde(shown(answer))}`).toBe(true);
  const replies = arr(answer['replies'], `${name}: replies`).map((x, i) => obj(x, `${name}: replies[${i}]`));
  expect(replies.length, `${name}: one reply per call`).toBe(calls.length);
  return replies;
}

export const step = (op: string, args: JsonObject = {}): JsonObject => ({ op, args });
export const vec3 = (value: number[]): JsonObject => step('const@1', { value, type: 'vec3' });
export const BIND_POSITION: JsonObject = { type: 'vec3', from: { bind: 'position' } };
export const BIND_NORMAL: JsonObject = { type: 'vec3', from: { bind: 'normal' } };

export function bindOperator(about: string, inputs: JsonObject, steps: JsonObject, outputs: JsonObject, offsetMax?: number): JsonObject {
  return {
    kind: 'gpu.material@1',
    params: { kind: 'material', origin: 'composed', about, vertex_space: 'bind', inputs, steps, outputs, cost: { ns_per_px: 50 }, ...(offsetMax === undefined ? {} : { offset_max: offsetMax }) },
  };
}
export const materialWith = (op: string): JsonObject => ({ kind: 'material@1', params: { base_color: [0.72, 0.52, 0.42, 1], roughness: 0.6, op } });

export const pushOperator = (metres: number): JsonObject => bindOperator(
  `Pushes every vertex ${metres} m along its bind normal, before skinning.`,
  { bn: BIND_NORMAL }, { push: step('mul@1', { a: 'bn', b: metres }) }, { vertex_offset: 'push' }, metres,
);

export function withOperators(doc: JsonObject, added: Record<string, JsonObject>, materials: Record<string, string>): JsonObject {
  const items: JsonObject = {};
  for (const [id, item] of Object.entries(obj(doc['items'], 'the document: items'))) items[id] = id in materials ? { ...obj(item, `items.${id}`), material: materials[id]! } : item;
  Object.entries(added).forEach(([id, item], k) => { items[id] = { id, name: id, order: `b${String(k).padStart(4, '0')}`, layer: 'alpha-main', ...item }; });
  return { ...doc, requires: { modules: { scene3d: '^1', effects: '^1' } }, items };
}

export interface Drawn { node: string; primitive: number; positions: number[][]; normals: number[][] }
const rowsOf = (v: JsonValue | undefined, what: string): number[][] =>
  arr(v, what).map((r, j) => arr(r, `${what}[${j}]`).map((x) => (typeof x === 'number' ? x : Number.NaN)));
export function drawnOf(v: JsonValue | undefined, what: string): Drawn[] {
  return arr(v, what).map((e, i) => {
    const o = obj(e, `${what}[${i}]`);
    return {
      node: str(o['node'], `${what}[${i}].node`), primitive: num(o['primitive'], `${what}[${i}].primitive`),
      positions: rowsOf(o['positions'], `${what}[${i}].positions`), normals: rowsOf(o['normals'], `${what}[${i}].normals`),
    };
  });
}
export function preskinOf(frame: JsonObject, item: string, what: string): Drawn {
  const all = obj(frame['preskin'], `${what}: frame ${String(frame['frame'])}: preskin`);
  const drawn = drawnOf(all[item], `${what}: frame ${String(frame['frame'])}: preskin.${item}`);
  expect(drawn.length, `${what}: frame ${String(frame['frame'])}: ${item} reads back one primitive`).toBe(1);
  return drawn[0]!;
}
export function evaluatedOf(frame: JsonObject, item: string, what: string): Drawn {
  const drawn = drawnOf(valueOf(frame, `items/${item}/skinned`, what), `${what}: frame ${String(frame['frame'])}: items/${item}/skinned`);
  expect(drawn.length, `${what}: frame ${String(frame['frame'])}: items/${item}/skinned holds one primitive`).toBe(1);
  return drawn[0]!;
}

export const fmt = (p: readonly number[]): string => `(${p.map((x) => x.toFixed(5)).join(', ')})`;
export const largestGap = (a: readonly number[], b: readonly number[]): number => Math.max(...b.map((x, c) => Math.abs((a[c] ?? Number.NaN) - x)));

export interface VertexSteps { pass: string; item: string; op: string; vertices: number }
export function vertexStepsOf(frame: JsonObject, what: string): VertexSteps[] {
  const counts = obj(frame['counts'], `${what}: counts`);
  return arr(counts['vertex_steps'], `${what}: counts.vertex_steps`).map((r, i) => {
    const o = obj(r, `${what}: counts.vertex_steps[${i}]`);
    return {
      pass: str(o['pass'], `${what}: vertex_steps[${i}].pass`), item: str(o['item'], `${what}: vertex_steps[${i}].item`),
      op: str(o['op'], `${what}: vertex_steps[${i}].op`), vertices: num(o['vertices'], `${what}: vertex_steps[${i}].vertices`),
    };
  });
}
export function onceInPreskin(rows: VertexSteps[], item: string, op: string, want: number, what: string): string[] {
  const mine = rows.filter((r) => r.item === item && r.op === op);
  const total = mine.reduce((s, r) => s + r.vertices, 0);
  const failures = mine.filter((r) => r.pass !== 'preskin').map((r) => `${what}: the ${r.pass} pass runs ${op}'s vertex steps on ${r.vertices} vertices of ${item}`);
  if (total !== want) failures.push(`${what}: ${op}'s vertex steps run on ${total} vertices of ${item} over the frame's dispatches, ${want} wanted, in the passes ${[...new Set(mine.map((r) => r.pass))].join(', ') || 'none'}`);
  return failures;
}

export const LOOK_SIZE: [number, number] = [480, 360];
export function characterCall(out: string, glb: Buffer, name: string, doc: (sha: string) => JsonObject, extra: JsonObject): JsonObject {
  const asset = writeAsset(out, glb);
  return { call: 'view3d', doc: writeJson(out, name, doc(asset.sha)), size: LOOK_SIZE, assets: { [asset.sha]: asset.path }, ...extra };
}
export const placementOf = (item: string): JsonObject => ({ clip: 'walk', slots: { item }, start: '0s', repeat: { count: 10, mode: 'wrap' }, rate: 1, influence: 1, blend: 'replace' });
export const isNotice = (n: JsonValue, code: string): n is JsonObject => isObject(n) && n['code'] === code;
