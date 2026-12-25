import { spawnSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect } from 'vitest';
import { REPO, arr, blocked, inconclusive, look, num, obj, requireMetal, shown, str, useDir, useGpu, writeJson, type JsonObject, type JsonValue } from '../476/helpers.ts';
import { cleanEnv, tilde } from '../526/gpu/helpers.ts';
import { envelopeLook, everyPassScene } from './scene.ts';

export { REPO, arr, blocked, inconclusive, look, num, obj, requireMetal, shown, str, tilde, useDir, useGpu, type JsonObject, type JsonValue };
export type V3Item = [number, number, number];

export const ID = 'AC1 #477.81ef88eb';
export const TIMEOUT = 7_200_000;
export const RUNS = 5;
export const FPS = 60;
export const SHOWPIECE_GPU_MS = 10;
export const SHOWPIECE_BYTES = 512_000_000;
export const TOP_LEVEL = 'scene3d.rays_top_level';
const RAY_PASSES = ['scene3d.rays', 'scene3d.ray_light', 'scene3d.probe_trace', TOP_LEVEL];
const OTHER_PASSES = ['preskin', 'scene3d.geometry', 'scene3d.subsurface_share', 'scene3d.subsurface_spread'];
const RAYS_ON_HARDWARE = { hardware: 'yes', emulated: 'no' };

export type Planted = 'frame_time_leaves_out_top_level';
export interface EnvelopeRun { size: [number, number]; seconds: number; warmup: number; frames: boolean; volume: boolean; planted?: Planted }
export interface Command { args: string[]; input: string }

export function envelopeCommand(out: string, o: EnvelopeRun): Command {
  const scene = everyPassScene(o.size, o.volume);
  const asset = join(out, scene.assets.sha);
  writeFileSync(asset, scene.assets.bytes);
  const call: JsonObject = {
    call: 'envelope', look: envelopeLook(), writer: 'agent:thread-alpha', store: join(out, 'store'), scene: writeJson(out, 'scene', scene.doc),
    assets: { [scene.assets.sha]: asset }, render: { seconds: o.seconds, pixels: o.size }, warmup: o.warmup, ...(o.frames ? { report: ['frames'] } : {}),
  };
  return {
    args: ['run', '--ray-verdicts', writeJson(out, 'verdicts', RAYS_ON_HARDWARE), ...(o.planted ? ['--planted', o.planted] : [])],
    input: `${JSON.stringify({ out, calls: [{ call: 'adapter' }, call] })}\n`,
  };
}

export function envelopeReply(stdout: string, what: string): JsonObject {
  const line = stdout.split('\n').find((l) => l.startsWith('{'));
  expect(line, `${what}: deep-gpu answers one line of JSON: ${tilde(stdout.slice(0, 1500))}`).toBeDefined();
  const answer = obj(JSON.parse(line!) as JsonValue, `${what}: the answer`);
  expect(answer['ok'], `${what}: deep-gpu takes the run: ${tilde(shown(answer))}`).toBe(true);
  const [adapter, reply] = arr(answer['replies'], `${what}: replies`).map((r, i) => obj(r, `${what}: replies[${i}]`));
  const granted = adapter!['granted'];
  if (!Array.isArray(granted) || !granted.includes('ray_query')) blocked(`this Mac's adapter grants no ray queries (granted ${shown(granted)})`);
  expect(reply!['code'], `${what} is played, not refused: ${tilde(shown(reply))}`).toBeUndefined();
  return reply!;
}

export function playEnvelope(bin: string, out: string, o: EnvelopeRun): JsonObject {
  const c = envelopeCommand(out, o);
  const r = spawnSync(bin, c.args, { cwd: REPO, input: c.input, encoding: 'utf8', maxBuffer: 1 << 30, timeout: 3_000_000, killSignal: 'SIGKILL', env: cleanEnv() });
  const what = `the envelope${o.planted ? ` planted ${o.planted}` : ''}`;
  expect(r.status, `${what}: deep-gpu exits 0: ${r.error?.message ?? ''} ${tilde((r.stdout ?? '').slice(0, 1500))} ${tilde((r.stderr ?? '').slice(-3000))}`).toBe(0);
  return envelopeReply(r.stdout, what);
}

export function sceneRow(reply: JsonObject): JsonObject {
  const row = arr(reply['fixtures'], 'fixtures').map((f, i) => obj(f, `fixtures[${i}]`)).find((f) => f['fixture'] === 'scene');
  expect(row, `the envelope reports its scene: ${tilde(shown(reply))}`).toBeDefined();
  return row!;
}

export function frameTimeOf(row: JsonObject): JsonObject {
  const time = obj(row['frame_time'], 'the scene: frame_time');
  if (time['missing'] === 'timestamps') blocked('this Mac\'s adapter has no pass timestamps, so no frame has a GPU time');
  return time;
}

export function passesNotRun(row: JsonObject): string[] {
  const names = arr(frameTimeOf(row)['passes'], 'frame_time.passes').map((p, i) => str(obj(p, `passes[${i}]`)['name'], `passes[${i}].name`));
  const missing = [...RAY_PASSES, ...OTHER_PASSES].filter((n) => !names.includes(n));
  if (!names.some((n) => n.startsWith('scene3d.strands'))) missing.push('scene3d.strands');
  return missing.map((n) => `${n} isn't among the scene's timed passes: ${names.join(', ') || 'none'}`);
}

type Interval = [number, number];
function lengthCovered(intervals: Interval[]): number {
  let total = 0; let reached = -Infinity;
  for (const [begin, end] of [...intervals].sort((a, b) => a[0] - b[0])) {
    total += Math.max(0, end - Math.max(begin, reached));
    reached = Math.max(reached, end);
  }
  return total;
}
function nearestRank95(values: number[]): number {
  return [...values].sort((a, b) => a - b)[Math.ceil(0.95 * values.length) - 1]!;
}

const READING_STEP_MS = 1e-3;
const INVALID = Infinity;
export function rebuildsNotCounted(reply: JsonObject, framesPerRun: number): string[] {
  const problems: string[] = [];
  const rows = arr(reply['frames'], 'frames').map((f, i) => obj(f, `frames[${i}]`)).filter((f) => f['fixture'] === 'scene' && f['run'] !== 0);
  if (rows.length !== RUNS * framesPerRun) problems.push(`the timed runs log ${rows.length} frames, not ${RUNS} × ${framesPerRun}`);
  const times: number[][] = Array.from({ length: RUNS }, () => []);
  for (const f of rows) {
    const at = `run ${String(f['run'])}, frame ${String(f['frame'])}`;
    if (f['gpu_ms'] === undefined || !Array.isArray(f['passes'])) { problems.push(`${at} logs no GPU time over its passes: ${shown(f)}`); continue; }
    const gpu = f['gpu_ms'] === null ? INVALID : num(f['gpu_ms'], `${at}: gpu_ms`);
    times[num(f['run'], `${at}: run`) - 1]?.push(gpu);
    const passes = f['passes'].map((p) => obj(p, `${at}: a pass`));
    const rebuild = passes.findIndex((p) => p['name'] === TOP_LEVEL);
    if (rebuild < 0) { problems.push(`${at} moves its boxes and times no ${TOP_LEVEL}`); continue; }
    if (gpu === INVALID) continue;
    const intervals = passes.map((p): Interval => [num(p['begin_ms'], `${at}: begin_ms`), num(p['end_ms'], `${at}: end_ms`)]);
    if (!(intervals[rebuild]![1] > intervals[rebuild]![0])) problems.push(`${at} reads no time for ${TOP_LEVEL}`);
    const covered = lengthCovered(intervals);
    if (Math.abs(covered - gpu) > READING_STEP_MS) {
      const without = lengthCovered(intervals.filter((_, k) => k !== rebuild));
      problems.push(`${at} reads ${gpu} ms where its passes cover ${covered} ms${Math.abs(without - gpu) <= READING_STEP_MS ? `: it leaves out ${TOP_LEVEL}` : ''}`);
    }
  }
  const runs = arr(frameTimeOf(sceneRow(reply))['runs'], 'frame_time.runs').map((r, i) => obj(r, `runs[${i}]`)['p95_ms']);
  times.forEach((t, k) => {
    const p95 = runs[k];
    if (t.length > 0 && (typeof p95 !== 'number' || Math.abs(p95 - nearestRank95(t)) > READING_STEP_MS)) problems.push(`run ${k + 1} is judged on a p95 of ${String(p95)} ms, not its frames' ${nearestRank95(t)} ms`);
  });
  return problems;
}

export type Status = 'PASS' | 'FAIL' | 'BLOCKED' | 'INCONCLUSIVE';
export interface Quiet { machine: { status: string; reason?: string }; idle: number | null; others: { share?: number; unread?: string } }
const GPU_OTHERS_LINE = 0.05;
const ONE_CORE = 1000;
export function judgeTotals(row: JsonObject, quiet: Quiet): { status: Status; said: string } {
  const time = frameTimeOf(row); const memory = obj(row['gpu_memory'], 'the scene: gpu_memory');
  const doubts: string[] = [];
  if (quiet.machine.status !== 'PASS') doubts.push(quiet.machine.reason ?? 'not a reference Mac in its conditions');
  if (quiet.idle === null || quiet.idle < ONE_CORE) doubts.push(`${String(quiet.idle)} thousandths of a core were idle, under one core`);
  if (quiet.others.share === undefined || quiet.others.share > GPU_OTHERS_LINE) doubts.push(`other processes' share of the GPU was ${quiet.others.share ?? quiet.others.unread ?? 'unread'}, over ${GPU_OTHERS_LINE} or unread`);
  const byPass = arr(time['passes'], 'frame_time.passes').map((p) => obj(p, 'a pass')).map((p) => `${String(p['name'])} ${String(p['p95_ms'])}`).join(', ');
  const said = `frame time ${String(time['verdict'])} ${shown(time['runs'])} (p95 by pass, ms: ${byPass}); GPU memory ${String(memory['verdict'])} at ${shown(memory['peak_bytes'])} B; ${doubts.join('; ') || 'a quiet reference Mac'}`;
  const verdicts = [time['verdict'], memory['verdict']];
  if (typeof memory['peak_bytes'] === 'number' && memory['peak_bytes'] > SHOWPIECE_BYTES) return { status: 'FAIL', said };
  if (verdicts.includes('BLOCKED')) return { status: 'BLOCKED', said };
  if (doubts.length > 0) return { status: 'INCONCLUSIVE', said };
  if (verdicts.includes('FAIL')) return { status: 'FAIL', said };
  return { status: verdicts.every((v) => v === 'PASS') ? 'PASS' : 'INCONCLUSIVE', said };
}

export function readingProblems(reading: JsonObject, at: string): string[] {
  const problems: string[] = [];
  if (reading['verdict'] !== undefined) problems.push(`${at} carries a verdict, and a reading never passes or fails`);
  const runs = Array.isArray(reading['runs']) ? reading['runs'] : [];
  const p95s = runs.map((r) => obj(r, `${at}: a run`)['p95_ms']);
  if (p95s.length !== RUNS || p95s.some((v) => typeof v !== 'number')) problems.push(`${at} has no five runs' p95: ${shown(reading['runs'])}`);
  if (typeof reading['peak_bytes'] !== 'number') problems.push(`${at} has no GPU memory: ${shown(reading['peak_bytes'])}`);
  const passes = Array.isArray(reading['passes']) ? reading['passes'] : [];
  problems.push(...RAY_PASSES.filter((n) => !passes.includes(n)).map((n) => `${at} was taken without ${n}`));
  return problems;
}
