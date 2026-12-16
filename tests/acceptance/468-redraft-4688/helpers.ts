import { spawnSync } from 'node:child_process';
import { copyFileSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { syncBuiltinESMExports } from 'node:module';
import os from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { afterAll, afterEach, beforeAll, beforeEach, expect, vi, type TestContext } from 'vitest';

// deadline: one file builds a release deep-gpu and times five runs after a warm-up; the lane caps the suite at 20 minutes
vi.setConfig({ testTimeout: 1_080_000, hookTimeout: 1_080_000 });

export type JsonValue = null | boolean | number | string | JsonValue[] | { [key: string]: JsonValue };
export type JsonObject = { [key: string]: JsonValue };

export const ID = '#468.43d77df2';
export const HERE = dirname(fileURLToPath(import.meta.url));
export const REPO = join(HERE, '..', '..', '..');
export const FIXTURES = join(HERE, 'fixtures');
export const SIZE: [number, number] = [1920, 1080];
export const CORES = os.cpus().length;
export const PLANTED = CORES + 1000.25;

(os as unknown as { loadavg: () => number[] }).loadavg = () => [PLANTED, PLANTED, PLANTED];
syncBuiltinESMExports();

export interface Load { start: number; end: number }
export interface Verdict { status: string; limit: number; runs: number[]; margin?: number; reason?: string }
export interface Fingerprint { model: string | null; chip: string | null; memoryBytes: number | null; power: string | null; lowPowerMode: boolean | null; thermalState: string | null; macosBuild: string | null }
interface Reference { name: string; model: string; chip: string; memoryBytes: number }
interface Mark { at: number; ticks: unknown }
interface Benchmark {
  judgeLimit(input: { limit: number; runs: number[]; fingerprint: Fingerprint | null; loads: Load[]; idle: (number | null)[] }): Verdict;
  fingerprint(): Fingerprint;
  idleMark(): Mark;
  idleSince(mark: Mark): number | null;
  references: Reference[];
}

export async function benchmark(): Promise<Benchmark> {
  return (await import(pathToFileURL(join(REPO, 'scripts', 'benchmark.mjs')).href)) as Benchmark;
}
export async function classLimits(): Promise<Record<string, { gpu_ms: number | null; cpu_ms: number | null }>> {
  const judge = (await import(pathToFileURL(join(REPO, 'benchmarks', 'canvas-judge.mjs')).href)) as { CLASS_LIMITS: Record<string, { gpu_ms: number | null; cpu_ms: number | null }> };
  return judge.CLASS_LIMITS;
}

export const plantedLoad = (): number => os.loadavg()[0]!;
export const isObject = (v: JsonValue | undefined): v is JsonObject => typeof v === 'object' && v !== null && !Array.isArray(v);
export const show = (v: unknown): string => (JSON.stringify(v) ?? String(v)).slice(0, 1500);
export function obj(v: JsonValue | undefined, what: string): JsonObject {
  expect(isObject(v), `${what} is an object: ${show(v)}`).toBe(true);
  return v as JsonObject;
}
export function arr(v: JsonValue | undefined, what: string): JsonValue[] {
  expect(Array.isArray(v), `${what} is a list: ${show(v)}`).toBe(true);
  return v as JsonValue[];
}
export function num(v: JsonValue | undefined, what: string): number {
  expect(typeof v === 'number' && Number.isFinite(v), `${what} is a finite number: ${show(v)}`).toBe(true);
  return v as number;
}
export const median = (xs: number[]): number => { const s = [...xs].sort((a, b) => a - b); return s[Math.floor(s.length / 2)]!; };
export const p95 = (xs: number[]): number => { const s = [...xs].sort((a, b) => a - b); return s[Math.min(s.length - 1, Math.ceil(0.95 * s.length) - 1)]!; };
export function writeJson(dir: string, name: string, value: JsonValue): string {
  const path = join(dir, `${name}.json`);
  writeFileSync(path, JSON.stringify(value));
  return path;
}

export function onMetal(ctx: TestContext): void {
  if (process.platform !== 'darwin') ctx.skip(`INCONCLUSIVE: the GPU layer times these passes on macOS's Metal device; this is ${process.platform}`);
}

const targetDir = (): string => process.env['CARGO_TARGET_DIR'] ?? join(REPO, 'target');
const BUILD = ['build', '--locked', '--release', '-p', 'deep-gpu-layer', '--bin', 'deep-gpu'];
export function useReleaseGpu(): () => string {
  let dir = '';
  let error = '';
  beforeAll(() => {
    if (process.platform !== 'darwin') return;
    dir = mkdtempSync(join(os.tmpdir(), 'deep-468-bin-'));
    // deadline: a release build of deep-gpu, warm in the lane's bay, inside the suite's 20 minutes
    const run = spawnSync('cargo', BUILD, { cwd: REPO, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, timeout: 900_000, killSignal: 'SIGKILL' });
    if (run.error) error = `cargo could not run: ${run.error.message}`;
    else if (run.status !== 0) error = `cargo ${BUILD.join(' ')} failed:\n${(run.stderr ?? '').split('\n').filter((l) => !/Compiling|Finished|Blocking waiting/.test(l)).join('\n').slice(0, 4000)}`;
    else copyFileSync(join(targetDir(), 'release', 'deep-gpu'), join(dir, 'deep-gpu'));
  });
  afterAll(() => { if (dir) rmSync(dir, { recursive: true, force: true }); dir = ''; });
  return () => {
    if (error) throw Error(`BLOCKED: ${error}`);
    return join(dir, 'deep-gpu');
  };
}

export function useOut(): () => string {
  let dir = '';
  beforeEach(() => { dir = mkdtempSync(join(os.tmpdir(), 'deep-468-')); });
  afterEach(() => { if (dir) rmSync(dir, { recursive: true, force: true }); dir = ''; });
  return () => dir;
}

export function runGpu(ctx: TestContext, bin: string, out: string, calls: JsonObject[]): JsonObject[] {
  // deadline: one run of deep-gpu draws a few hundred 1080p frames per call
  const run = spawnSync(bin, ['run'], { cwd: REPO, input: `${JSON.stringify({ out, calls })}\n`, encoding: 'utf8', maxBuffer: 1024 * 1024 * 1024, timeout: 300_000, killSignal: 'SIGKILL' });
  if (run.error) throw Error(`BLOCKED: deep-gpu run: ${run.error.message}`);
  expect(run.status, `deep-gpu run exited 0; stderr: ${(run.stderr ?? '').slice(-3000)}`).toBe(0);
  const lines = (run.stdout ?? '').split('\n').filter((l) => l !== '');
  const answer = obj(JSON.parse(lines.at(-1) ?? 'null') as JsonValue, 'deep-gpu run: the answer');
  if (answer['code'] === 'unsupported_platform') ctx.skip('INCONCLUSIVE: deep-gpu reports unsupported_platform');
  expect(answer['ok'], `deep-gpu run refused the scenario: ${show(answer)}`).toBe(true);
  const replies = arr(answer['replies'], 'deep-gpu run: replies').map((r, i) => obj(r, `replies[${i}]`));
  expect(replies.length, 'deep-gpu run: one reply per call').toBe(calls.length);
  for (const [i, r] of replies.entries()) {
    if (r['code'] === 'unsupported_platform') ctx.skip('INCONCLUSIVE: deep-gpu reports unsupported_platform');
    expect(r['code'], `call ${i} (${String(calls[i]!['call'])}) was answered, not refused: ${show(r)}`).toBeUndefined();
  }
  return replies;
}
export function framesOf(reply: JsonObject, what: string): JsonObject[] {
  return arr(reply['frames'], `${what}: frames`).map((f, i) => obj(f, `${what}: frames[${i}]`));
}

export interface Timed<T> { value: T; load: Load; idle: number | null }
export async function fiveRuns<T>(once: (warm: boolean) => T): Promise<Timed<T>[]> {
  const b = await benchmark();
  once(true);
  return Array.from({ length: 5 }, () => {
    const start = plantedLoad();
    const mark = b.idleMark();
    const value = once(false);
    const idle = b.idleSince(mark);
    return { value, load: { start, end: plantedLoad() }, idle };
  });
}

export function unfit(machine: Fingerprint | null, references: Reference[]): string[] {
  const why: string[] = [];
  if (!references.some((r) => machine?.model === r.model && machine?.chip === r.chip && machine?.memoryBytes === r.memoryBytes)) why.push(`${machine?.model ?? 'an unknown model'} is none of the reference Macs`);
  if (machine?.power !== 'ac') why.push(`power is ${String(machine?.power)}`);
  if (machine?.lowPowerMode !== false) why.push(`Low Power Mode is ${String(machine?.lowPowerMode)}`);
  if (machine?.thermalState !== 'nominal') why.push(`thermal state is ${String(machine?.thermalState)}`);
  if (!machine?.macosBuild) why.push('the macOS build is missing');
  return why;
}

export interface Judged { name: string; verdict: Verdict; idle: (number | null)[]; loads: Load[] }
export async function judge(name: string, limit: number, runs: number[], machine: Fingerprint | null, loads: Load[], idle: (number | null)[]): Promise<Judged> {
  const b = await benchmark();
  for (const load of loads) expect([load.start, load.end], `${name}: the one-minute load beside each run is the planted ${PLANTED}, above the ${CORES} cores`).toEqual([PLANTED, PLANTED]);
  const verdict = b.judgeLimit({ limit, runs, fingerprint: machine, loads, idle });
  console.log(`${ID} ${name}: ${verdict.status} ${runs.map((r) => r.toFixed(4)).join(', ')} against ${limit}; idle ${JSON.stringify(idle)} thousandths of a core; load ${PLANTED} on ${CORES} cores${verdict.reason ? `; ${verdict.reason}` : ''}`);
  return { name, verdict, idle, loads };
}

export async function settle(ctx: TestContext, machine: Fingerprint | null, judged: Judged[]): Promise<void> {
  const { references } = await benchmark();
  for (const { name, verdict } of judged) expect(verdict.reason ?? '', `${name}: the judge decides by the cores left idle, never by the one-minute load of ${PLANTED}`).not.toContain(String(PLANTED));
  const blocked = judged.filter(({ verdict }) => verdict.status === 'BLOCKED');
  if (blocked.length) throw Error(`BLOCKED: ${blocked.map(({ name, verdict }) => `${name}: ${verdict.reason ?? ''}`).join('; ')}`);
  for (const { name, verdict } of judged) expect(verdict.status, `${name}: ${verdict.reason ?? ''} (runs ${verdict.runs.join(', ')} against ${verdict.limit})`).not.toBe('FAIL');
  const why = unfit(machine, references);
  const open = judged.filter(({ verdict }) => verdict.status !== 'PASS');
  for (const { name, verdict, idle } of open) {
    const busy = idle.some((cores) => !(typeof cores === 'number' && cores >= 1000));
    expect(why.length > 0 || busy, `${name}: INCONCLUSIVE on a fit reference Mac with every run a core or more idle (${JSON.stringify(idle)}): ${verdict.reason ?? ''}`).toBe(true);
  }
  if (open.length) ctx.skip(`INCONCLUSIVE: ${open.map(({ name, verdict }) => `${name}: ${verdict.reason ?? verdict.status}`).join(' | ')}`);
  expect(judged.length, 'every budget was judged').toBeGreaterThan(0);
}

export const LOOK: JsonObject = JSON.parse(readFileSync(join(FIXTURES, 'look.json'), 'utf8')) as JsonObject;
export function look3(id: string, body: string): JsonObject {
  return {
    ...LOOK, id, basis: 'physical',
    palette: { ...obj(LOOK['palette'], 'look.palette'), night: '#101114', graphite: '#1b1d22', slate: '#8b8f97', white: '#ffffff', 'c-body': body },
    roles: { ...obj(LOOK['roles'], 'look.roles'), ground: 'night', ink: 'graphite', muted: 'slate', body: 'c-body' },
    tone_map: 'filmic', exposure: 0, finish: [], deband: 'none', bloom: 'none', ao: 'none', ground_3d: { kind: 'none' },
  };
}
