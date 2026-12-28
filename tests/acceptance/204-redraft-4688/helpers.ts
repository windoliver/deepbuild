import { spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire, syncBuiltinESMExports } from 'node:module';
import { availableParallelism, tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { afterAll, beforeAll, expect, type TestContext } from 'vitest';

export const REPO = realpathSync(fileURLToPath(new URL('../../../', import.meta.url)));
export const SEC = 705_600_000;
export const RATE = 48_000;

const builtin = createRequire(import.meta.url)('node:os') as { loadavg: () => number[] };
export const PLANTED_LOAD = availableParallelism() * 2 + 1;
builtin.loadavg = () => [PLANTED_LOAD, PLANTED_LOAD, PLANTED_LOAD];
syncBuiltinESMExports();

export type Json = Record<string, any>;
export interface Load { start: number; end: number }
export interface Mark { at: number; ticks: unknown }
export interface Verdict { status: string; reason?: string; margin?: number }
interface Reference { model: string; chip: string; memoryBytes: number }
interface Bench {
  fingerprint(): Json;
  references: Reference[];
  idleMark(): Mark;
  idleSince(mark: Mark): number | null;
  judgeLimit(input: { limit: number; runs: number[]; fingerprint: Json; loads: Load[]; idle: (number | null)[] }): Verdict;
}

let loaded: Bench | undefined;
export async function bench(): Promise<Bench> {
  loaded ??= (await import(pathToFileURL(join(REPO, 'scripts/benchmark.mjs')).href)) as Bench;
  return loaded;
}

const made: string[] = [];
afterAll(() => {
  for (const dir of made.splice(0)) rmSync(dir, { recursive: true, force: true });
});
export function tempDir(): string {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), 'deep-204-4688-')));
  made.push(dir);
  return dir;
}

export function useShow(): () => string {
  let binary = '';
  let error = '';
  beforeAll(() => {
    const built = spawnSync(process.execPath, [join(REPO, 'scripts/throttle.mjs'), 'build', '--', 'cargo', 'build', '--locked', '-q', '-p', 'deep-show', '--bin', 'deep-show'], { cwd: REPO, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, timeout: 900_000 }); // deadline: one deep-show build, queued behind the machine's build slot
    const from = join(process.env.CARGO_TARGET_DIR ?? join(REPO, 'target'), 'debug', 'deep-show');
    if (built.error) error = `cargo could not run: ${built.error.message}`;
    else if (built.status !== 0 || !existsSync(from)) error = `cargo build --locked -p deep-show --bin deep-show failed (exit ${built.status}):\n${(built.stderr ?? '').slice(-4000)}`;
    else {
      binary = join(tempDir(), 'deep-show');
      copyFileSync(from, binary);
    }
  }, 1_000_000); // deadline: the build waits for the machine's build slot, which other sessions may hold for minutes
  return () => {
    expect(error, 'BLOCKED: deep-show builds from this checkout').toBe('');
    return binary;
  };
}

export function writePack(name: string, presets: Json): string {
  const dir = join(tempDir(), name);
  mkdirSync(dir);
  writeFileSync(join(dir, 'pack.json'), JSON.stringify({
    name, version: '1.0.0', license: 'MIT', description: `Synth presets for the #204 budgets (${name}).`,
    requires: { core: '>=0.0.0', modules: { media: '>=0.0.0' } }, presets,
  }));
  return dir;
}

export function installCall(name: string, dir: string): Json {
  return { call: 'install_pack', id: `test/${name}`, dir };
}

export function mediaDoc(name: string, strips: Json, seconds: number): Json {
  return { transport: { sample_rate: RATE, span: seconds * SEC }, packs: [`test/${name}@1.0.0`], strips, buses: { master: { gain: -30 } } };
}

export interface Ran { answer: Json; idle: number | null; load: Load; output: string }

export async function runShow(binary: string, calls: Json[]): Promise<Ran> {
  const b = await bench();
  const evidence = join(tempDir(), 'evidence');
  const input = `${JSON.stringify({ evidence, calls })}\n`;
  const start = builtin.loadavg()[0]!;
  const mark = b.idleMark();
  const run = spawnSync(binary, ['run'], { input, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024, timeout: 600_000 }); // deadline: one deep-show run of the budget's scenario
  const idle = b.idleSince(mark);
  const end = builtin.loadavg()[0]!;
  rmSync(evidence, { recursive: true, force: true });
  const output = `exit ${run.status}${run.signal ? ` (${run.signal})` : ''}${run.error ? ` (${run.error.message})` : ''}\nstdout:\n${(run.stdout ?? '').slice(-4000)}\nstderr:\n${(run.stderr ?? '').slice(-4000)}`;
  let answer: Json = {};
  try {
    answer = JSON.parse((run.stdout ?? '').trim().split('\n').pop() ?? '{}') as Json;
  } catch {
    answer = {};
  }
  return { answer, idle, load: { start, end }, output };
}

function fit(machine: Json, references: Reference[]): boolean {
  const reference = references.some((r) => machine.model === r.model && machine.chip === r.chip && machine.memoryBytes === r.memoryBytes);
  return reference && machine.power === 'ac' && machine.lowPowerMode === false && machine.thermalState === 'nominal' && Boolean(machine.macosBuild);
}

export async function judged(ctx: TestContext, what: string, limit: number, runs: number[], loads: Load[], idle: (number | null)[], shown: string): Promise<void> {
  const { fingerprint, judgeLimit, references } = await bench();
  const machine = fingerprint();
  const verdict = judgeLimit({ limit, runs, fingerprint: machine, loads, idle });
  const said = `${what}: judgeLimit read ${verdict.status}${verdict.reason ? ` (${verdict.reason})` : ''}; runs ${runs.map((run) => run.toFixed(3)).join(', ')} against ${limit}; idle ${JSON.stringify(idle)} thousandths of a core; one-minute load planted at ${PLANTED_LOAD} on ${availableParallelism()} cores; ${shown}`;
  expect(verdict.status, said).not.toBe('FAIL');
  if (verdict.status === 'PASS') return;
  const counted = fit(machine, references) && idle.every((cores) => typeof cores === 'number' && cores >= 1000);
  if (counted) expect(verdict.status, `on a fit reference Mac with a core or more idle over every run, the verdict is PASS or FAIL, never INCONCLUSIVE: ${said}`).toBe('PASS');
  ctx.skip(`INCONCLUSIVE: ${said}`);
}

export function reply(ran: Ran, index: number): Json {
  expect(ran.answer.ok, `deep-show run answers ok:\n${ran.output}`).toBe(true);
  const replies = ran.answer.replies as Json[] | undefined;
  expect(Array.isArray(replies) && replies.length > index, `deep-show run answers call ${index + 1}:\n${ran.output}`).toBe(true);
  return replies![index]!;
}

export function installed(ran: Ran, index: number, name: string): Json {
  const r = reply(ran, index);
  expect(r.outcome, `the pack test/${name} installs, its presets passing the pack check and its sweep: ${JSON.stringify(r).slice(0, 3000)}`).toBe('installed');
  expect(r.issues, `the pack test/${name} has no issues`).toEqual([]);
  return r;
}
