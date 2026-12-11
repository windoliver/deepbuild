import { spawnSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect } from 'vitest';
import { LICENSES, REPO, useBins, useDir } from '../../1729/helpers.ts';
import { rowOf, run as runShow, scenarioOf, verdict, type Issue, type Row } from '../../1938/helpers.ts';
import { arr, failsNaming, inconclusive, isObject, look, none, num, obj, requireMetal, sha256, shown, type JsonObject, type JsonValue } from '../../423/helpers.ts';
import { FEET, FPS, type Foot } from './fixtures.ts';
import { channelsOf, readGlb, worldsAt, type Glb, type Matrix, type V3 } from './rig.ts';

export { failsNaming, inconclusive, none, num, obj, arr, isObject, requireMetal, rowOf, runShow, scenarioOf, sha256, shown, useBins, useDir, verdict };
export type { Issue, JsonObject, JsonValue, Row };

export const AC = {
  2: 'AC2 #526.a3c9d4f2',
  5: 'AC5 #526.30b33631',
  6: 'AC6 #526.a011c979',
  7: 'AC7 #526.0179ddb4',
  12: 'AC12 #526.d5f99fad',
} as const;
export const TIMEOUT = 3_600_000;
export const FLICKS = 705_600_000;
export const frameFlicks = (n: number, fps = FPS): number => (n * FLICKS) / fps;

export type GpuPlanted = 'unkeyed_joints_identity' | 'channels_by_position';
export function runGpu(bin: string, out: string, calls: JsonObject[], planted?: GpuPlanted): JsonObject[] {
  const args = ['run', ...(planted ? ['--planted', planted] : [])];
  const name = `deep-gpu ${args.join(' ')}`;
  const r = spawnSync(bin, args, { cwd: REPO, input: `${JSON.stringify({ out, calls })}\n`, encoding: 'utf8', maxBuffer: 2 * 1024 * 1024 * 1024, timeout: 1_800_000, killSignal: 'SIGKILL' });
  const timedOut = r.error !== undefined && (r.error as NodeJS.ErrnoException).code === 'ETIMEDOUT';
  if (r.error && !timedOut) throw Error(`${name}: ${r.error.message}`);
  expect(timedOut, `${name} finished within its timeout`).toBe(false);
  const stdout = r.stdout ?? '';
  expect(r.status, `${name} exited 0 (${r.signal ?? 'no signal'}); stdout: ${stdout.slice(0, 1500)}; stderr: ${(r.stderr ?? '').slice(-3000)}`).toBe(0);
  const lines = stdout.split('\n').filter((l) => l !== '');
  expect(lines.length, `${name}: one output line per input line`).toBe(1);
  const answer = obj(JSON.parse(lines[0]!) as JsonValue, `${name}: the answer`);
  expect(answer['ok'], `${name} refused the scenario: ${shown(answer)}`).toBe(true);
  const replies = arr(answer['replies'], `${name}: replies`).map((x, i) => obj(x, `${name}: replies[${i}]`));
  expect(replies.length, `${name}: one reply per call`).toBe(calls.length);
  for (const reply of replies) if (/unsupported_platform|gpu_unavailable|no_device/.test(JSON.stringify(reply).slice(0, 4000))) inconclusive(`${name}: this machine could not draw (${shown(reply).slice(0, 300)})`);
  return replies;
}

export const ASSET = 'rig';
export const LICENSE = LICENSES.made;
export interface Placed { item: string; clip?: string; animation?: string; pos?: V3; travel?: number; plants?: boolean }

export function sceneOf(title: string, sha: string, placed: Placed[], layer: { id: string; writer: string }, extra: JsonObject = {}): JsonObject {
  const items: JsonObject = {
    cam: { kind: 'camera@1', params: { projection: 'perspective', position: [4, 1.5, 5], target: [0, 0.8, 0.6], fov: 40, near: 0.05, far: 200 } },
  };
  const clips: JsonObject = {};
  const placements: JsonObject = {};
  const channels: JsonObject = {};
  for (const p of placed) {
    items[p.item] = { kind: 'mesh.asset@1', params: { sha256: sha, node: { scene: 0 } }, at: { pos: p.pos ?? [0, 0, 0] } };
    if (p.clip && p.animation) {
      clips[p.clip] = { from_asset: { asset: ASSET, animation: p.animation } };
      placements[`${p.item}-${p.clip}`] = {
        clip: p.clip, slots: { item: p.item }, start: '0s', order: 'a0',
        ...(p.plants ? { plants: { bones: ['foot_l', 'foot_r'], height: 0.03, speed: 0.05, min_gap: '0.1s' } } : {}),
      };
    }
    if (p.travel !== undefined) {
      channels[`${p.item}-travel`] = {
        target: `items/${p.item}/at/pos/2`, type: 'f32',
        keys: { k0: { t: '0s', value: p.pos?.[2] ?? 0, interp: 'linear' }, k1: { t: '2.4s', value: (p.pos?.[2] ?? 0) + p.travel * 2.4, interp: 'linear' } },
      };
    }
  }
  let order = 0;
  const ordered: JsonObject = {};
  for (const [id, item] of Object.entries(items)) ordered[id] = { id, name: id, order: `a${String(order++).padStart(3, '0')}`, layer: layer.id, ...(item as JsonObject) };
  return {
    format: 1, profile: 'scene', title, description: `${title}: a #526 acceptance fixture.`, size: [320, 240], camera: 'cam',
    transport: { span: '2.4s', frame_rate: [FPS, 1] }, requires: { modules: { scene3d: '^1' } },
    layers: { [layer.id]: { writer: layer.writer, title: 'Main', order: 'a0' } },
    assets: { [ASSET]: { sha256: sha, kind: 'mesh', license: LICENSE } },
    ...(Object.keys(clips).length ? { clips } : {}), ...(Object.keys(placements).length ? { placements } : {}), ...(Object.keys(channels).length ? { channels } : {}),
    ...extra, items: ordered,
  };
}
export const SESSION_LAYER = { id: 'main', writer: 'agent-a' };
export const STORED_LAYER = { id: 'alpha-main', writer: 'agent:thread-alpha' };

export function writeAsset(dir: string, bytes: Buffer): { sha: string; path: string } {
  const sha = sha256(bytes);
  const path = join(dir, `${sha}.glb`);
  writeFileSync(path, bytes);
  return { sha, path };
}
export function writeDoc(dir: string, name: string, doc: JsonObject): string {
  const path = join(dir, `${name}.json`);
  writeFileSync(path, JSON.stringify({ id: name, ...doc }));
  return path;
}

export interface Look { size: [number, number]; frames: number; fps: number; evaluate: string[] }
export const view3dCall = (doc: string, asset: { sha: string; path: string }, v: Look, extra: JsonObject = {}): JsonObject =>
  ({ call: 'view3d', doc, look: look(), size: v.size, frames: v.frames, fps: v.fps, evaluate: v.evaluate, assets: { [asset.sha]: asset.path }, ...extra });

export interface Frame { frame: number; values: JsonObject }
export function framesOf(reply: JsonObject, what: string): Frame[] {
  expect(reply['code'], `${what} was answered, not refused: ${shown(reply)}`).toBeUndefined();
  return arr(reply['frames'], `${what}: frames`).map((f, i) => {
    const o = obj(f, `${what}: frames[${i}]`);
    return { frame: num(o['frame'], `${what}: frames[${i}].frame`), values: isObject(o['values']) ? o['values'] : {} };
  });
}
export function matrixOf(v: JsonValue | undefined): Matrix | null {
  return Array.isArray(v) && v.length === 16 && v.every((x) => typeof x === 'number' && Number.isFinite(x)) ? (v as number[]) : null;
}
export const maxDiff = (a: readonly number[], b: readonly number[]): number => Math.max(...a.map((x, i) => Math.abs(x - b[i]!)));

export interface FootPath { frames: number; positions: Record<Foot, V3[]> }
export function footPath(glb: Buffer, animation: string, travel: number, frames: number): FootPath {
  const g: Glb = readGlb(glb);
  const clip = channelsOf(g, animation);
  const nodes = (g.json.nodes ?? []) as { name?: string }[];
  const index = (name: string): number => nodes.findIndex((n) => n.name === name);
  const positions = { foot_l: [] as V3[], foot_r: [] as V3[] };
  for (let n = 0; n < frames; n++) {
    const t = n / FPS;
    const worlds = worldsAt(g, clip, t);
    for (const foot of Object.keys(FEET) as Foot[]) {
      const m = worlds.get(index(foot))!;
      positions[foot].push([m[12]!, m[13]!, m[14]! + travel * t]);
    }
  }
  return { frames, positions };
}
export type Diff = 'back' | 'forward';
export function speedAt(p: V3[], n: number, diff: Diff): number {
  const [a, b] = diff === 'back' ? (n === 0 ? [0, 1] : [n - 1, n]) : (n === p.length - 1 ? [n - 1, n] : [n, n + 1]);
  return Math.hypot(p[b]![0] - p[a]![0], p[b]![1] - p[a]![1], p[b]![2] - p[a]![2]) * FPS;
}
export interface Plant { frame: number; bone: Foot; point: V3 }
export function plantsOf(path: FootPath, diff: Diff = 'back'): Plant[] {
  const out: Plant[] = [];
  for (const bone of Object.keys(FEET) as Foot[]) {
    const p = path.positions[bone];
    const under = (n: number): boolean => p[n]![1] < 0.03 && speedAt(p, n, diff) < 0.05;
    let last = -Infinity;
    for (let n = 0; n < path.frames; n++) {
      if (under(n) && (n === 0 || !under(n - 1)) && (n - last) / FPS >= 0.1) { out.push({ frame: n, bone, point: p[n]! }); last = n; }
    }
  }
  return out.sort((a, b) => a.frame - b.frame || a.bone.localeCompare(b.bone));
}
export interface Slide { frame: number; bone: Foot; speed: number; height: number }
export function slidesOf(path: FootPath, diff: Diff = 'back'): Slide[] {
  const out: Slide[] = [];
  for (const bone of Object.keys(FEET) as Foot[]) {
    const p = path.positions[bone];
    const sliding = (n: number): boolean => p[n]![1] < 0.03 && speedAt(p, n, diff) > 0.05;
    for (let n = 0; n < path.frames; n++) if (sliding(n) && (n === 0 || !sliding(n - 1))) out.push({ frame: n, bone, speed: speedAt(p, n, diff), height: p[n]![1] });
  }
  return out.sort((a, b) => a.frame - b.frame || a.bone.localeCompare(b.bone));
}

export function deepFind(v: JsonValue | undefined, hit: (o: JsonObject) => boolean): JsonObject | null {
  if (Array.isArray(v)) { for (const x of v) { const f = deepFind(x, hit); if (f) return f; } return null; }
  if (!isObject(v)) return null;
  if (hit(v)) return v;
  for (const x of Object.values(v)) { const f = deepFind(x, hit); if (f) return f; }
  return null;
}
