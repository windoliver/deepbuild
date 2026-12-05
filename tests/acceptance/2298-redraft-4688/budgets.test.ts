import { mkdtempSync, rmSync } from 'node:fs';
import { createRequire, syncBuiltinESMExports } from 'node:module';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { expect, test, type TestContext } from 'vitest';

const ID = '#2298.bab2e4ed';
const here = fileURLToPath(new URL('.', import.meta.url));
const root = resolve(here, '../../..');
const RUNS = 5;
const LICENSE_LIMIT_MS = 2_000;
const ADVISORY_LIMIT_MS = 30_000;
const LICENSE_REPEATS = 3;
const SNAPSHOTS = ['rustsec/advisory-db', 'github/advisory-database'];

const kernel = createRequire(import.meta.url)('node:os') as { loadavg: () => number[]; cpus: () => unknown[] };
const cores = kernel.cpus().length;
const plantedLoad = cores * 4 + 1;
kernel.loadavg = () => [plantedLoad, plantedLoad, plantedLoad];
syncBuiltinESMExports();

interface Load { start: number; end: number }
interface Machine { model: string | null; chip: string | null; memoryBytes: number | null; power: string | null; lowPowerMode: boolean | null; thermalState: string | null; macosBuild: string | null }
interface Verdict { status: string; reason?: string }
interface Measured { elapsedMs: number; loadStart: number; loadEnd: number; idle: number | null; status: number | null; output: string; stdout: string }
interface Benchmark {
  fingerprint: () => Machine;
  references: Array<{ name: string; model: string; chip: string; memoryBytes: number }>;
  measureOnce: (command: string[], cwd: string, stream: boolean, timeoutMs: number, follow: boolean) => Measured;
  judgeLimit: (input: { limit: number; runs: number[]; fingerprint: Machine; loads: Load[]; idle: Array<number | null> }) => Verdict;
}
interface Run { ms: number; load: Load; idle: number | null }

const bench = (await import(pathToFileURL(join(root, 'scripts', 'benchmark.mjs')).href)) as Benchmark;

function unfit(machine: Machine, runs: Run[]): string | null {
  const reasons: string[] = [];
  if (!bench.references.some((reference) => reference.model === machine.model && reference.chip === machine.chip && reference.memoryBytes === machine.memoryBytes))
    reasons.push(`this machine (${machine.model} ${machine.chip}, ${machine.memoryBytes} bytes) is none of ${bench.references.map(({ name }) => name).join(', ')}`);
  if (machine.power !== 'ac') reasons.push(`power is ${machine.power}, not mains`);
  if (machine.lowPowerMode !== false) reasons.push(`Low Power Mode is ${machine.lowPowerMode}`);
  if (machine.thermalState !== 'nominal') reasons.push(`thermal state is ${machine.thermalState}`);
  if (!machine.macosBuild) reasons.push('the macOS build is missing');
  runs.forEach(({ idle }, k) => {
    if (idle === null || !(idle >= 1000)) reasons.push(`run ${k + 1} left ${idle === null ? 'unread' : `${idle} thousandths of a`} cores idle, under one core`);
  });
  return reasons.length ? reasons.join('; ') : null;
}

function decide(ctx: TestContext, what: string, limit: number, runs: Run[], machine: Machine): void {
  const verdict = bench.judgeLimit({ limit, runs: runs.map(({ ms }) => ms), fingerprint: machine, loads: runs.map(({ load }) => load), idle: runs.map(({ idle }) => idle) });
  const shown = `${what}: runs ${runs.map(({ ms }) => ms.toFixed(1)).join(', ')} ms against a limit of ${limit} ms; idle ${runs.map(({ idle }) => idle).join(', ')} thousandths of a core; one-minute load planted at ${plantedLoad} on ${cores} cores; verdict ${verdict.status}${verdict.reason ? ` (${verdict.reason})` : ''}`;
  console.log(`${ID} ${shown}`);
  expect(verdict.status, `${what} is over its budget: ${shown}`).not.toBe('FAIL');
  if (verdict.status === 'INCONCLUSIVE') {
    const why = unfit(machine, runs);
    if (why) ctx.skip(`INCONCLUSIVE: ${why}; ${shown}`);
    expect(verdict.status, `on a fit reference Mac with a core or more idle over every run, the judge reads the cores left idle, never the one-minute load: ${shown}`).toBe('PASS');
  }
  expect(verdict.status, shown).toBe('PASS');
}

function measured(command: string[], timeoutMs: number): Measured {
  try {
    return bench.measureOnce(command, root, false, timeoutMs, false);
  } catch (error) {
    return expect.fail(`${command.join(' ')} did not finish within ${timeoutMs} ms: ${(error as Error).message}`);
  }
}

function licenseRun(ctx: TestContext): Run {
  // deadline: three license readings of the whole tree, far over the 2 s budget each
  const run = measured([process.execPath, join(here, 'license-reading.mjs'), root, String(LICENSE_REPEATS)], 45_000);
  const last = run.stdout.trim().split('\n').at(-1) ?? '';
  let read: { ms?: number; findings?: Array<[string, string]>; error?: string } = {};
  try {
    read = JSON.parse(last);
  } catch {
    read = {};
  }
  expect(typeof read.ms === 'number' && Array.isArray(read.findings), `the license reading (licenseFindings in scripts/licenses.mjs, as scripts/repo-rules.mjs calls it) ran and reported: exit ${run.status}\n${run.output}`).toBe(true);
  const findings = read.findings ?? [];
  const blocked = findings.filter(([state]) => state === 'BLOCKED');
  if (blocked.length) ctx.skip(`INCONCLUSIVE: the license reading could not be made here, so it can't be timed: ${blocked.map(([, message]) => message).join('; ')}`);
  console.log(`${ID} license reading: ${findings.map(([state, message]) => `${state} ${message}`).join(' | ')}`);
  return { ms: read.ms ?? Number.NaN, load: { start: run.loadStart, end: run.loadEnd }, idle: run.idle };
}

function advisoryRun(ctx: TestContext): Run {
  // deadline: one advisory step over both snapshots, four times its 30 s budget
  const run = measured([process.execPath, join('scripts', 'advisories.mjs')], 120_000);
  const read = SNAPSHOTS.filter((repository) => new RegExp(`^NOTE advisories: \\S+ is ${repository} as committed \\d{4}-\\d{2}-\\d{2}`, 'm').test(run.stdout));
  if (read.length !== SNAPSHOTS.length) ctx.skip(`INCONCLUSIVE: the advisory step did not read both snapshots fresh (a missing or stale snapshot reads BLOCKED), so its full run can't be timed here: exit ${run.status}\n${run.output}`);
  console.log(`${ID} advisory step: exit ${run.status}, ${run.stdout.split('\n').filter(Boolean).length} lines; ${run.stdout.split('\n').filter((line) => line.startsWith('NOTE advisories:') && line.includes('as committed')).join(' | ')}`);
  return { ms: run.elapsedMs, load: { start: run.loadStart, end: run.loadEnd }, idle: run.idle };
}

test(`${ID} on the reference Mac the license reading adds under 2 s to the lint lane, judged by judgeLimit on five runs after a warm-up`, (ctx) => {
  const machine = bench.fingerprint();
  licenseRun(ctx);
  const runs = Array.from({ length: RUNS }, () => licenseRun(ctx));
  decide(ctx, 'the license reading', LICENSE_LIMIT_MS, runs, machine);
  // deadline: six license children, each bounded at 45 s
}, 330_000);

test(`${ID} on the reference Mac the advisory step of the release preflight takes under 30 s, judged by judgeLimit on five runs after a warm-up`, (ctx) => {
  const folder = mkdtempSync(join(tmpdir(), 'deep-2298-open-issues-'));
  const before = process.env.DEEP_OPEN_ISSUES;
  process.env.DEEP_OPEN_ISSUES = join(folder, 'open-issues.json');
  try {
    const machine = bench.fingerprint();
    advisoryRun(ctx);
    const runs = Array.from({ length: RUNS }, () => advisoryRun(ctx));
    decide(ctx, 'the advisory step', ADVISORY_LIMIT_MS, runs, machine);
  } finally {
    if (before === undefined) delete process.env.DEEP_OPEN_ISSUES;
    else process.env.DEEP_OPEN_ISSUES = before;
    rmSync(folder, { recursive: true, force: true });
  }
  // deadline: six advisory steps, each bounded at 120 s
}, 780_000);
