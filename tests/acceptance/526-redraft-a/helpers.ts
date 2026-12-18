import { spawnSync } from 'node:child_process';
import { expect } from 'vitest';
import { LICENSE, REPO, arr, blurLook, cleanEnv, inconclusive, isObject, num, obj, requireMetal, shown, str, tilde, useBin, useDir, writeAsset, writeJson, type JsonObject, type JsonValue } from '../526/gpu/helpers.ts';
import { claimId, claimOf, docId, gpuGate, putEvidence, reqId, rowOf, scenarioOf, verdict, type Row } from '../1938/helpers.ts';
import { look } from '../423/helpers.ts';
import { BEND, CHAIN, CHAIN_ASSET, CHAIN_FPS, CHAIN_ITEM, type Joint } from './chain.ts';
import { CAMERA, FIGURE_ASSET, FIGURE_ITEM, FPS, SPOTS, SPOT_OUTER_DEG, SUN, WALK, type Entry, type SkinRow } from './figure.ts';

export { blurLook, claimId, claimOf, docId, gpuGate, look, scenarioOf, inconclusive, putEvidence, reqId, requireMetal, rowOf, shown, tilde, useBin, useDir, verdict, writeAsset, writeJson };
export type { JsonObject, JsonValue, Row };

export const AC11 = 'AC11 #526.338d5225';
export const AC12 = 'AC12 #526.d5f99fad';
export const TIMEOUT = 7_200_000;

export function runGpu(bin: string, out: string, calls: JsonObject[], planted?: string): JsonObject[] {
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

export function runShow(bin: string, scenario: JsonObject): JsonObject[] {
  const r = spawnSync(bin, ['run'], { cwd: REPO, input: `${JSON.stringify(scenario)}\n`, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024, timeout: 1_800_000, killSignal: 'SIGKILL', env: cleanEnv() });
  expect(r.error, `deep-show run ran: ${r.error?.message}`).toBeUndefined();
  expect(r.status, `deep-show run exited 0 (${r.signal ?? 'no signal'}); stdout: ${tilde((r.stdout ?? '').slice(0, 1500))}; stderr: ${tilde((r.stderr ?? '').slice(-3000))}`).toBe(0);
  const lines = (r.stdout ?? '').split('\n').filter((l) => l !== '');
  expect(lines.length, 'deep-show run: one output line per input line').toBe(1);
  const answer = obj(JSON.parse(lines[0]!) as JsonValue, 'deep-show run: the answer');
  expect(answer['ok'], `deep-show run answered the scenario: ${tilde(shown(answer))}`).toBe(true);
  return arr(answer['replies'], 'deep-show run: replies').map((x, i) => obj(x, `deep-show run: replies[${i}]`));
}

const LAYER = 'alpha-main';
function stored(title: string, items: Record<string, JsonObject>, extra: JsonObject): JsonObject {
  const ordered: JsonObject = {};
  Object.entries(items).forEach(([id, item], k) => { ordered[id] = { id, name: id, order: `a${String(k).padStart(4, '0')}`, layer: LAYER, ...item }; });
  return {
    format: 1, profile: 'scene', title, description: `${title}: a #526 acceptance fixture (redraft a).`, camera: 'cam', requires: { modules: { scene3d: '^1' } },
    layers: { [LAYER]: { writer: 'agent:thread-alpha', title: 'Claude Code: the loop', order: 'a0' } }, ...extra, items: ordered,
  };
}
const SKY: JsonObject = { kind: 'sky@1', params: { top: [0.25, 0.4, 0.8, 1], low: [0.8, 0.8, 0.78, 1], ambient_top: [0.3, 0.3, 0.3], ambient_low: [0.15, 0.15, 0.15] } };
const spot = (pos: JsonValue): JsonObject => ({ kind: 'light.spot@1', params: { power: 40, color: [1, 1, 1], shadow: true, outer: SPOT_OUTER_DEG, inner: SPOT_OUTER_DEG - 5 }, at: { pos, rot: [-90, 0, 0] } });

export function figureDoc(sha: string, session: boolean): JsonObject {
  return {
    ...(session ? { id: 'redraft-526-a-walk' } : {}),
    ...stored('#526 the walking figure', {
      cam: { kind: 'camera@1', params: { projection: 'perspective', position: CAMERA.position, target: CAMERA.target, fov: CAMERA.fov, near: CAMERA.near, far: 50 } },
      sky: SKY,
      floor_mat: { kind: 'material@1', params: { base_color: [0.4, 0.4, 0.42, 1], roughness: 0.7 } },
      floor: { kind: 'mark.box@1', params: { size: [12, 0.1, 12] }, at: { pos: [0, -0.05, 0] }, material: 'floor_mat' },
      sun: { kind: 'light.sun@1', params: { illuminance: 3, color: [1, 1, 1], shadow: true, ...SUN }, at: { rot: [-50, 30, 0] } },
      spot_a: spot(SPOTS['spot_a']!), spot_b: spot(SPOTS['spot_b']!),
      [FIGURE_ITEM]: { kind: 'mesh.asset@1', params: { sha256: sha, node: { scene: 0 } }, at: { pos: [0, 0, 0] } },
    }, {
      size: [320, 240], transport: { span: '1s', frame_rate: [FPS, 1] }, light_policy: { shadowed: { spots: 2 } },
      assets: { [FIGURE_ASSET]: { sha256: sha, kind: 'mesh', license: LICENSE } },
      clips: { [WALK]: { from_asset: { asset: FIGURE_ASSET, animation: WALK } } },
      placements: { walking: { clip: WALK, slots: { item: FIGURE_ITEM }, start: '0s', rate: 1, influence: 1, blend: 'replace' } },
    }),
  };
}

export function chainDoc(sha: string): JsonObject {
  return {
    id: 'redraft-526-a-chain',
    ...stored('#526 the three-joint chain', {
      cam: { kind: 'camera@1', params: { projection: 'perspective', position: [4, 2, 6], target: [1, 1, 0.5], fov: 40, near: 0.1, far: 50 } },
      sky: SKY,
      [CHAIN_ITEM]: { kind: 'mesh.asset@1', params: { sha256: sha, node: { scene: 0 } }, at: { pos: [0, 0, 0] } },
    }, {
      size: [240, 180], transport: { span: '2s', frame_rate: [CHAIN_FPS, 1] },
      assets: { [CHAIN_ASSET]: { sha256: sha, kind: 'mesh', license: LICENSE } },
      clips: { [BEND]: { from_asset: { asset: CHAIN_ASSET, animation: BEND } } },
      placements: { bending: { clip: BEND, slots: { item: CHAIN_ITEM }, start: '0s', rate: 1, influence: 1, blend: 'replace' } },
    }),
  };
}

export const boneWorldPath = (j: Joint): string => `items/${CHAIN_ITEM}#${j}/world`;
export const CHAIN_PATHS = CHAIN.map(boneWorldPath);
export const SKINNED_PATH = `items/${FIGURE_ITEM}/skinned`;
export const BOUNDS_PATH = `items/${FIGURE_ITEM}/bounds`;

export function framesOf(reply: JsonObject, what: string): Map<number, JsonObject> {
  if (/unsupported_platform|gpu_unavailable|no_device/.test(String(reply['code'] ?? ''))) inconclusive(`${what}: this machine could not draw (${shown(reply).slice(0, 300)})`);
  expect(reply['code'], `${what} was drawn, not refused: ${tilde(shown(reply))}`).toBeUndefined();
  const rows = arr(reply['frames'], `${what}: frames`).map((f, i) => obj(f, `${what}: frames[${i}]`));
  return new Map(rows.map((f, i) => [num(f['frame'], `${what}: frames[${i}].frame`), f]));
}
export function frameOf(frames: Map<number, JsonObject>, n: number, what: string): JsonObject {
  const f = frames.get(n);
  expect(f, `${what}: frame ${n} is in the reply`).toBeDefined();
  return f!;
}
export function valueOf(frame: JsonObject, path: string, what: string): JsonValue {
  const values = isObject(frame['values']) ? frame['values'] : {};
  expect(path in values, `${what} reads ${path}: ${tilde(shown(frame['values'] ?? null).slice(0, 400))}`).toBe(true);
  return values[path]!;
}

export function entriesOf(v: JsonValue | undefined, what: string): Entry[] {
  return arr(v, what).map((e, i) => {
    const o = obj(e, `${what}[${i}]`);
    const positions = arr(o['positions'], `${what}[${i}].positions`).map((p, k) => arr(p, `${what}[${i}].positions[${k}]`).map((x, c) => num(x, `${what}[${i}].positions[${k}][${c}]`)));
    return { node: str(o['node'], `${what}[${i}].node`), primitive: num(o['primitive'], `${what}[${i}].primitive`), positions };
  });
}
export function preskinOf(frame: JsonObject, what: string): Entry[] {
  const p = obj(frame['preskin'] ?? null, `${what}: preskin`);
  return entriesOf(p[FIGURE_ITEM], `${what}: preskin.${FIGURE_ITEM}`);
}
export function skinningRowsOf(frame: JsonObject, what: string): SkinRow[] {
  const counts = frame['counts'];
  const v = isObject(counts) && 'skinning' in counts ? counts['skinning'] : Array.isArray(frame['skinning']) ? frame['skinning'] : undefined;
  return arr(v, `${what}: counts.skinning`).map((r, i) => {
    const o = obj(r, `${what}: counts.skinning[${i}]`);
    return { pass: str(o['pass'], `${what}: counts.skinning[${i}].pass`), item: str(o['item'], `${what}: counts.skinning[${i}].item`), vertices: num(o['vertices'], `${what}: counts.skinning[${i}].vertices`) };
  });
}
export function matrixOf(v: JsonValue | undefined): number[] | null {
  return Array.isArray(v) && v.length === 16 && v.every((x) => typeof x === 'number' && Number.isFinite(x)) ? (v as number[]) : null;
}

export function none(failures: readonly string[], what: string): void {
  expect(failures, `${what}:\n  ${failures.slice(0, 40).join('\n  ')}`).toEqual([]);
}
export function failsNaming(failures: readonly string[], names: readonly (string | RegExp)[], what: string): void {
  expect(failures.length, `${what} fails the check, but the check found nothing wrong`).toBeGreaterThan(0);
  for (const n of names) expect(failures.some((f) => (typeof n === 'string' ? f.includes(n) : n.test(f))), `${what}: a failure names ${String(n)}; the failures were:\n  ${failures.slice(0, 40).join('\n  ')}`).toBe(true);
}
