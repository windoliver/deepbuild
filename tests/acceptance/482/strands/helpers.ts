import { spawnSync } from 'node:child_process';
import { expect } from 'vitest';
import {
  AO, LICENSE, REPO, arr, cleanEnv, frameAt, framesOf, inconclusive, num, obj, requireMetal, sha256, shown, skinnedOf, str, tilde, useBin, useDir, writeAsset,
  writeJson, type JsonObject, type JsonValue,
} from '../../526/gpu/helpers.ts';
import { look as plainLook } from '../../419/helpers.ts';
import { boundPoint, type Head } from './head.ts';
import type { Vec3 } from '../../1988/glb.ts';

export { LICENSE, REPO, arr, frameAt, framesOf, inconclusive, num, obj, requireMetal, sha256, shown, skinnedOf, str, useBin, useDir, writeAsset, writeJson, type JsonObject, type JsonValue };

export const AC = {
  2: 'AC2 #482.1a5332ca',
  3: 'AC3 #482.c6e35a10',
  5: 'AC5 #482.7ff0df1e',
  8: 'AC8 #482.78ff641a',
} as const;
export const TIMEOUT = 7_200_000;

export type Planted = 'strands_previous_pose' | 'fallback_reported_every_frame' | 'strands_skin_roots_in_vertex_stage';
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

export const HEAD = 'head';
export const PLACEMENT = 'turning';
export const STRANDS: JsonObject = { from: 'hair', root: 'scalp', width: 0.00008 };
const LAYER = 'main';
export const HEAD_CAM: JsonObject = { kind: 'camera@1', params: { projection: 'perspective', position: [0.18, 0.2, 0.5], target: [0, 0.11, 0], fov: 40, near: 0.05, far: 20 } };
export const DARK_SKY: JsonObject = { kind: 'sky@1', params: { top: [0, 0, 0, 1], low: [0, 0, 0, 1], ambient_top: [0, 0, 0], ambient_low: [0, 0, 0] } };
export const plainSun = (rot: [number, number, number], extra: JsonObject = {}): JsonObject => ({ kind: 'light.sun@1', params: { illuminance: Math.PI, color: [1, 1, 1], shadow: false, ...extra }, at: { rot } });
export const PLAIN_LOOK = plainLook();
export const PREPASS_LOOK: JsonObject = { ...PLAIN_LOOK, ao: AO };

export function sceneDoc(id: string, size: [number, number], items: Record<string, JsonObject>, extra: JsonObject = {}): JsonObject {
  const withIds: JsonObject = {};
  Object.entries(items).forEach(([key, item], k) => { withIds[key] = { id: key, name: key, order: `a${String(k).padStart(4, '0')}`, layer: LAYER, ...item }; });
  return {
    format: 1, id, profile: 'scene', title: id, description: `${id}: a #482 acceptance fixture.`, size, camera: 'cam', transport: { span: '1s' },
    requires: { modules: { scene3d: '^1' } }, layers: { [LAYER]: { writer: 'agent:sess-482', title: 'Main', order: 'a0' } }, ...extra, items: withIds,
  };
}

export interface HeadDocOpts { sha: string; size: [number, number]; strands: boolean; items?: Record<string, JsonObject>; materials?: Record<string, string> }
export function headDoc(o: HeadDocOpts): JsonObject {
  const params: JsonObject = { sha256: o.sha, node: { scene: 0 }, ...(o.strands ? { strands: STRANDS } : {}) };
  return sceneDoc(`head-482-${o.strands ? 'strands' : 'cards'}`, o.size, {
    cam: HEAD_CAM, ...(o.items ?? {}),
    [HEAD]: { kind: 'mesh.asset@1', params, at: { pos: [0, 0, 0] }, ...(o.materials ? { materials: o.materials } : {}) },
  }, {
    assets: { [HEAD]: { sha256: o.sha, kind: 'mesh', license: LICENSE } },
    clips: { turn: { from_asset: { asset: HEAD, animation: 'turn' } } },
    placements: { [PLACEMENT]: { clip: 'turn', slots: { item: HEAD }, start: '0s', rate: 1, influence: 1, blend: 'replace' } },
  });
}

export function rootsOf(frame: JsonObject, item: string, what: string): Vec3[] {
  const strands = obj(frame['strands'], `${what}: frame ${String(frame['frame'])} reads back strands`);
  return arr(obj(strands[item], `${what}: strands.${item}`)['roots'], `${what}: strands.${item}.roots`).map((r, k) => {
    const a = arr(r, `${what}: roots[${k}]`);
    expect(a.length, `${what}: roots[${k}] is [x, y, z]`).toBe(3);
    return a.map((x, c) => num(x, `${what}: roots[${k}][${c}]`)) as Vec3;
  });
}

export function offTriangles(h: Head, roots: Vec3[], scalp: Vec3[], tolerance: number, what: string, cap = 8): string[] {
  if (roots.length !== h.bindings.length) return [`${what}: ${roots.length} strand roots read back, ${h.bindings.length} strands in the asset`];
  const out: string[] = []; let worst = 0; let off = 0;
  roots.forEach((root, k) => {
    const want = boundPoint(h.bindings[k]!, scalp);
    const d = Math.hypot(root[0] - want[0], root[1] - want[1], root[2] - want[2]);
    if (!(d <= tolerance)) {
      off++; worst = Math.max(worst, Number.isFinite(d) ? d : Infinity);
      if (out.length < cap) out.push(`${what}: strand ${k}'s root ${JSON.stringify(root)} is ${(d * 1000).toFixed(4)} mm from its place ${JSON.stringify(want.map((x) => +x.toFixed(7)))} on scalp triangle ${JSON.stringify(h.bindings[k]!.triangle)}`);
    }
  });
  if (off > out.length) out.push(`${what}: ${off} roots in all off their places on their triangles by more than ${tolerance * 1000} mm, the worst by ${(worst * 1000).toFixed(4)} mm`);
  return out;
}

export function none(failures: readonly string[], what: string): void {
  expect(failures, `${what}:\n  ${failures.join('\n  ')}`).toEqual([]);
}
export function failsNaming(failures: readonly string[], names: readonly string[], what: string): void {
  expect(failures.length, `${what} fails the check, but the check found nothing wrong`).toBeGreaterThan(0);
  for (const n of names) expect(failures.some((f) => f.includes(n)), `${what}: a failure names ${n}; the failures were:\n  ${failures.join('\n  ')}`).toBe(true);
}
