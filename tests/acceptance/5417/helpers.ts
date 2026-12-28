import { spawnSync } from 'node:child_process';
import { expect } from 'vitest';
import { REPO, arr, inconclusive, obj, shown, type JsonObject, type JsonValue } from '../423/helpers.ts';
import { SESSION_LAYER, framesOf, sceneOf, view3dCall, writeAsset, writeDoc, type Frame } from '../526/evaluation/helpers.ts';
import { ITEM, LIGHT, NODE } from './fixtures.ts';

export const TIMEOUT = 3_600_000;
export const SAMPLE_FPS = 10;
export const TIMES = Array.from({ length: 20 }, (_, n) => n / SAMPLE_FPS);
export const WORLD_PATH = `items/${ITEM}#${NODE}/world`;
export const COLOR_PATH = `items/${ITEM}/materials/0/params/base_color`;
export const LIGHT_PATH = `items/${LIGHT}/params/illuminance`;

export type Planted = 'pointer_light_applied';
export function runGpu(bin: string, out: string, calls: JsonObject[], planted?: Planted): JsonObject[] {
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
  expect(answer['ok'], `${name} refused the run: ${shown(answer)}`).toBe(true);
  const replies = arr(answer['replies'], `${name}: replies`).map((x, i) => obj(x, `${name}: replies[${i}]`));
  expect(replies.length, `${name}: one reply per call`).toBe(calls.length);
  for (const reply of replies) if (/unsupported_platform|gpu_unavailable|no_device/.test(JSON.stringify(reply).slice(0, 4000))) inconclusive(`${name}: this machine could not draw (${shown(reply).slice(0, 300)})`);
  return replies;
}

export function played(bin: string, out: string, glb: Buffer, animation: string, evaluate: string[], planted?: Planted): Frame[] {
  const asset = writeAsset(out, glb);
  const doc = writeDoc(out, animation, sceneOf(`A lid playing ${animation} by KHR_animation_pointer`, asset.sha, [{ item: ITEM, clip: animation, animation }], SESSION_LAYER));
  const [reply] = runGpu(bin, out, [view3dCall(doc, asset, { size: [320, 240], frames: TIMES.length, fps: SAMPLE_FPS, evaluate })], planted);
  const what = `${animation} played${planted ? ` under ${planted}` : ''}`;
  const frames = framesOf(reply!, what);
  expect(frames.map((f) => f.frame), `${what}: the run draws frames 0 to 19`).toEqual(TIMES.map((_, n) => n));
  return frames;
}

export function numbers(v: JsonValue | undefined, length: number): number[] | null {
  return Array.isArray(v) && v.length === length && v.every((x) => typeof x === 'number' && Number.isFinite(x)) ? (v as number[]) : null;
}
export const at = (t: number): string => `t = ${t.toFixed(2)} s`;
