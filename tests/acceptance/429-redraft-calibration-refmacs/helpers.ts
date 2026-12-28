import { spawn, spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, expect } from 'vitest';

export type Json = { [key: string]: any };

export const REPO = fileURLToPath(new URL('../../../', import.meta.url));
export const BUILD_TIMEOUT_MS = 90 * 60_000;
export const RUN_TIMEOUT_MS = 45 * 60_000;
export const BOUND = 0.25;

const HOME = homedir();
export const tilde = (text: string): string => text.split(HOME).join('~');
export const show = (value: unknown, most = 2000): string => tilde(JSON.stringify(value) ?? 'undefined').slice(0, most);
export function blocked(why: string): never {
  throw Error(`BLOCKED: ${tilde(why)}; this is not a pass`);
}
export function inconclusive(why: string): never {
  throw Error(`INCONCLUSIVE: ${tilde(why)}; this is a reading, not a pass`);
}

const made: string[] = [];
afterAll(() => {
  for (const dir of made.splice(0)) rmSync(dir, { recursive: true, force: true });
});

export function requireMetalMac(): void {
  if (process.platform !== 'darwin' || process.arch !== 'arm64') blocked(`the calibration run times passes on an Apple GPU through Metal, and this machine is ${process.platform} ${process.arch}`);
}

function pinnedToolchainBin(): string {
  const channel = /channel\s*=\s*"([^"]+)"/.exec(readFileSync(join(REPO, 'rust-toolchain.toml'), 'utf8'))?.[1] ?? '';
  return join(HOME, '.rustup', 'toolchains', `${channel}-aarch64-apple-darwin`, 'bin');
}

function buildEnv(): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = {};
  for (const [key, value] of Object.entries(process.env)) if (!key.startsWith('GIT_') && key !== 'CARGO_TARGET_DIR') env[key] = value;
  const pinned = pinnedToolchainBin();
  return { ...env, NO_COLOR: '1', CARGO_INCREMENTAL: '0', CARGO_PROFILE_DEV_DEBUG: '0', PATH: `${existsSync(pinned) ? `${pinned}:` : ''}${process.env.PATH ?? '/usr/bin:/bin'}` };
}

function runToEnd(cmd: string, args: string[], timeoutMs: number): Promise<{ code: number | null; stderr: string }> {
  return new Promise((resolve) => {
    const child = spawn(cmd, args, { cwd: REPO, env: buildEnv(), stdio: ['ignore', 'ignore', 'pipe'] });
    let stderr = '';
    child.stderr!.setEncoding('utf8').on('data', (d: string) => (stderr = (stderr + d).slice(-100_000)));
    // deadline: a build that outlives BUILD_TIMEOUT_MS is stopped and reads BLOCKED
    const timer = setTimeout(() => child.kill('SIGKILL'), timeoutMs);
    child.on('error', (error) => { clearTimeout(timer); resolve({ code: null, stderr: `${stderr}${error.message}` }); });
    child.on('close', (code) => { clearTimeout(timer); resolve({ code, stderr }); });
  });
}

let built: Promise<string> | undefined;
export function deepGpu(): Promise<string> {
  built ??= (async () => {
    const cargoArgs = ['cargo', 'build', '--locked', '--bin', 'deep-gpu'];
    const r = await runToEnd(process.execPath, [join(REPO, 'scripts/throttle.mjs'), 'build', '--wait', '60', '--', ...cargoArgs], BUILD_TIMEOUT_MS);
    if (r.code !== 0) blocked(`${cargoArgs.join(' ')} under scripts/throttle.mjs build exits ${String(r.code)}: ${r.stderr.split('\n').filter((l) => !/Blocking waiting|Compiling|Finished|Download/.test(l)).join('\n').slice(-3000)}`);
    const dir = mkdtempSync(join(tmpdir(), 'deep-429-calib-'));
    made.push(dir);
    const bin = join(dir, 'deep-gpu');
    copyFileSync(join(REPO, 'target', 'debug', 'deep-gpu'), bin);
    return bin;
  })();
  return built;
}

export function runCalls(bin: string, args: string[], calls: Json[]): Json[] {
  const out = mkdtempSync(join(tmpdir(), 'deep-429-out-'));
  made.push(out);
  const r = spawnSync(bin, ['run', ...args], { cwd: REPO, input: `${JSON.stringify({ out, calls })}\n`, encoding: 'utf8', maxBuffer: 1 << 30, timeout: RUN_TIMEOUT_MS, killSignal: 'SIGKILL' });
  if (r.error) blocked(`deep-gpu run ${args.join(' ')} could not run: ${r.error.message}`);
  expect(r.status, `deep-gpu run ${args.join(' ')} exits 0 (signal ${r.signal ?? 'none'}); stderr: ${tilde((r.stderr ?? '').slice(-3000))}`).toBe(0);
  const lines = r.stdout.split('\n').filter((l) => l.trim() !== '');
  expect(lines.length, `deep-gpu run answers one line: ${tilde(r.stdout.slice(0, 1500))}`).toBe(1);
  const answer = JSON.parse(lines[0]!) as Json;
  expect(answer.ok, `deep-gpu run accepts the scenario: ${show(answer)}`).toBe(true);
  expect(Array.isArray(answer.replies) && answer.replies.length === calls.length, `one reply per call: ${show(answer)}`).toBe(true);
  return answer.replies as Json[];
}

export function blockedWithoutTimestamps(reply: Json): void {
  if (reply.code === 'no_timestamps') blocked(`the device writes no pass timestamps, so nothing is timed: ${show(reply)}`);
  expect(reply.code, `the calibration run answers with a verdict: ${show(reply)}`).toBeUndefined();
}

export const referenceModels = (): string[] => JSON.parse(readFileSync(join(REPO, 'crates/deep-show/reference-macs.json'), 'utf8')) as string[];

interface Bench {
  fingerprint(): { model: string | null; power: string | null; lowPowerMode: boolean | null; thermalState: string | null };
  idleMark(): unknown;
  idleSince(mark: unknown): number | null;
  GPU_OTHERS_LINE: number;
}
interface Throttle {
  gpuMark(): unknown;
  gpuOthersSince(mark: unknown): { share?: number; unread?: string; top?: { command: string } };
}

export interface Machine { model: string; offReasons: string[] }

export async function underReading(work: () => Json[]): Promise<{ replies: Json[]; machine: Machine }> {
  const bench = (await import(join(REPO, 'scripts/benchmark.mjs'))) as Bench;
  const throttle = (await import(join(REPO, 'scripts/throttle.mjs'))) as Throttle;
  const before = bench.fingerprint();
  const idle = bench.idleMark();
  const gpu = throttle.gpuMark();
  const replies = work();
  const idleCores = bench.idleSince(idle);
  const others = throttle.gpuOthersSince(gpu);
  const after = bench.fingerprint();
  const models = referenceModels();
  const offReasons: string[] = [];
  if (!before.model || !models.includes(before.model)) offReasons.push(`the model ${String(before.model)} is none of the reference Macs ${models.join(', ')}`);
  for (const f of [before, after]) {
    if (f.power !== 'ac') offReasons.push(`power is ${String(f.power)}, not mains`);
    if (f.lowPowerMode !== false) offReasons.push(`Low Power Mode is ${String(f.lowPowerMode)}`);
    if (f.thermalState !== 'nominal') offReasons.push(`the thermal state is ${String(f.thermalState)}, not nominal`);
  }
  if (idleCores === null) offReasons.push('the idle cores over the run were not read');
  else if (idleCores < 1000) offReasons.push(`the run left ${(idleCores / 1000).toFixed(2)} cores idle, under one core: loaded`);
  if (others.unread) offReasons.push(`other processes' GPU use was not read (${others.unread})`);
  else if ((others.share ?? Infinity) > bench.GPU_OTHERS_LINE) offReasons.push(`other processes used ${(others.share ?? NaN).toFixed(3)} of the GPU${others.top ? `, most ${others.top.command}` : ''}, over ${bench.GPU_OTHERS_LINE}`);
  return { replies, machine: { model: before.model ?? 'unread', offReasons: [...new Set(offReasons)] } };
}

export interface Row { name: string; origin: string; costed_by: string; estimate_ns: number; measured_ns: number; p95_ns: number[]; own_pass?: boolean; warmup?: boolean; uses_noise?: boolean }
export const rowsOf = (reply: Json): Row[] => (Array.isArray(reply.graphs) ? (reply.graphs as Row[]) : []);
export const outsideNames = (reply: Json): string[] => (Array.isArray(reply.outside) ? (reply.outside as Json[]).map((o) => String(o.name)) : []);
export const withinBound = (row: Row): boolean => Math.abs(row.estimate_ns - row.measured_ns) <= BOUND * row.measured_ns;
export const shippedOperators = (reply: Json): Json[] => (Array.isArray(reply.operators) ? (reply.operators as Json[]).filter((o) => o.origin === 'shipped') : []);
