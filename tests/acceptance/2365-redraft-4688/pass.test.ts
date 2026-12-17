import { spawnSync } from 'node:child_process';
import { constants, cpSync, existsSync, mkdirSync, mkdtempSync, realpathSync, rmSync, statSync, utimesSync } from 'node:fs';
import { createRequire, syncBuiltinESMExports } from 'node:module';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { afterAll, beforeAll, expect, it, type TestContext } from 'vitest';

const ID = '#2365.76739980';

const os = createRequire(import.meta.url)('node:os') as typeof import('node:os');
const CORES = os.cpus().length;
const PLANTED_LOAD = 2 * CORES + 1;
Object.defineProperty(os, 'loadavg', { value: () => [PLANTED_LOAD, PLANTED_LOAD, PLANTED_LOAD], configurable: true, writable: true });
syncBuiltinESMExports();

interface Machine { model: string | null; chip: string | null; memoryBytes: number | null; power: string | null; lowPowerMode: boolean | null; thermalState: string | null; macosBuild: string | null }
interface Load { start: number; end: number }
interface Verdict { status: 'PASS' | 'FAIL' | 'INCONCLUSIVE' | 'BLOCKED'; reason?: string }
interface Bench {
  judgeLimit(input: { limit: number; runs: number[]; fingerprint: Machine; loads: Load[]; idle: (number | null)[] }): Verdict;
  idleMark(): unknown;
  idleSince(mark: unknown): number | null;
  fingerprint(): Machine;
  references: { model: string; chip: string; memoryBytes: number }[];
}

const REPO = fileURLToPath(new URL('../../../', import.meta.url));
const HERE = fileURLToPath(new URL('./', import.meta.url));
const bench = (await import(pathToFileURL(join(REPO, 'scripts/benchmark.mjs')).href)) as Bench;

const MB = 1_000_000;
const SOURCE = 100 * MB;
const GAIN = 1 * MB;
const LONG = 2 * MB;
const LIMITS = { ms: 1000, maxGapMs: 50, rise: 64 * MB, added: 2 * MB } as const;
const SESSION = '23650000-0000-4000-8000-000000004688';
const LETTERS = SESSION.replace(/[^0-9A-Za-z]/g, '');
const T_SEED = Date.UTC(2026, 10, 1, 9, 0, 0);
const T_PASS = T_SEED + 3_600_000;
const PACKAGES = ['contracts', 'evidence', 'record', 'adapters', 'asks', 'github', 'archive'];

interface Fixture { bytes: number; toolShare: number; longest: number; overMegabyte: number }
interface Result { ms: number; maxGapMs: number; rise: number; peak: number; rssStart: number; added: number; size: number; newCopies: number; archivedSize: number; matches: boolean | null; helper: string; error?: string }
interface Sample extends Result { idle: number | null; load: Load }

const childEnv = (home: string): NodeJS.ProcessEnv => {
  const env: NodeJS.ProcessEnv = {};
  for (const [name, value] of Object.entries(process.env)) {
    if (name.startsWith('CLAUDE') || name.startsWith('CODEX') || name.startsWith('DEEP_') || name === 'NODE_OPTIONS' || name === 'AI_AGENT') continue;
    env[name] = value;
  }
  env.HOME = home;
  return env;
};

function step(command: string, args: string[], cwd: string, env: NodeJS.ProcessEnv = process.env): void {
  // deadline: one package's build or the release helper's build; a hung build fails the setup instead of the lane's cap
  const done = spawnSync(command, args, { cwd, env, encoding: 'utf8', timeout: 480_000, maxBuffer: 64 * 1024 * 1024 });
  if (done.status !== 0) throw Error(`${command} ${args.join(' ')} in ${cwd} exited ${done.status ?? done.signal}: ${`${done.stdout ?? ''}${done.stderr ?? ''}`.slice(-4000)}`);
}

function lastJson<T>(output: string, at: string): T {
  const line = output.split('\n').reverse().find((l) => l.includes(`"at":"${at}"`));
  if (!line) throw Error(`no ${at} line in: ${output.slice(-4000)}`);
  return JSON.parse(line) as T;
}

function fixture(mode: 'write' | 'append', path: string, bytes: number, seed: number, home: string): Fixture {
  // deadline: writing the 100 MB transcript takes seconds; a stuck writer fails the setup
  const done = spawnSync(process.execPath, [join(HERE, 'fixture.mjs'), mode, path, String(bytes), String(seed)], { env: childEnv(home), encoding: 'utf8', timeout: 300_000 });
  if (done.status !== 0) throw Error(`fixture.mjs ${mode} exited ${done.status ?? done.signal}: ${done.stderr}`);
  return lastJson<Fixture>(done.stdout, 'fixture');
}

const transcriptIn = (home: string): string => join(home, '.claude', 'projects', '-tmp-dh2365-work-long-session', `${SESSION}.jsonl`);

function pass(home: string, now: number): Result {
  // deadline: one archive pass in its own process; the merge base's whole copy takes seconds, so ten minutes only bounds a hang
  const done = spawnSync(process.execPath, ['--expose-gc', join(HERE, 'pass.mjs'), home, String(now), transcriptIn(home), LETTERS], { env: childEnv(home), encoding: 'utf8', timeout: 600_000, maxBuffer: 64 * 1024 * 1024 });
  if (done.status !== 0) throw Error(`pass.mjs exited ${done.status ?? done.signal}: ${done.stderr.slice(-4000)}`);
  return lastJson<Result>(done.stdout, 'result');
}

let dir = '';
let source: Fixture;
let gained: Fixture;
let seed: Result;
const samples: Sample[] = [];

function setup(): void {
  step('cargo', ['build', '--locked', '--release', '-p', 'deep-evidence'], REPO, { ...process.env, RUSTC_WRAPPER: '' });
  const release = join(REPO, 'target', 'release', 'deep-evidence');
  const debug = join(REPO, 'target', 'debug', 'deep-evidence');
  if (!existsSync(release)) throw Error(`BLOCKED: cargo built no ${release}; the archive's scrub runs the helper from the checkout's target folder`);
  if (existsSync(debug) && statSync(debug).mtimeMs >= statSync(release).mtimeMs) {
    const now = new Date();
    utimesSync(release, now, now);
  }
  for (const name of PACKAGES) step('npm', ['run', 'build'], join(REPO, 'packages', name));

  dir = realpathSync(mkdtempSync(join(os.tmpdir(), 'deep-2365-redraft-')));
  const seedHome = join(dir, 'seed');
  mkdirSync(join(seedHome, '.claude', 'projects', '-tmp-dh2365-work-long-session'), { recursive: true });
  source = fixture('write', transcriptIn(seedHome), SOURCE, 2365, seedHome);
  seed = pass(seedHome, T_SEED);
  gained = fixture('append', transcriptIn(seedHome), GAIN, 4688, seedHome);
  for (let n = 0; n < 6; n++) {
    const home = join(dir, `sample-${n}`);
    const start = os.loadavg()[0]!;
    const mark = bench.idleMark();
    cpSync(seedHome, home, { recursive: true, mode: constants.COPYFILE_FICLONE });
    const result = pass(home, T_PASS);
    const idle = bench.idleSince(mark);
    const end = os.loadavg()[0]!;
    rmSync(home, { recursive: true, force: true });
    samples.push({ ...result, idle, load: { start, end } });
  }
}

// deadline: the release helper and seven package builds, the 100 MB fixture, its first copy and six measured passes
beforeAll(setup, 900_000);

afterAll(() => {
  if (dir) rmSync(dir, { recursive: true, force: true });
});

const megabytes = (bytes: number): string => `${(bytes / MB).toFixed(1)} MB`;

it(`${ID} a 100 MB Claude Code transcript, 94% tool results with one 2 MB line, already archived, gains 1 MB: the pass that follows copies the gained megabyte and adds under 2 MB to the evidence store`, () => {
  expect(source.bytes, 'the transcript is 100 MB').toBeGreaterThanOrEqual(SOURCE);
  expect(source.bytes, 'the transcript is 100 MB').toBeLessThan(SOURCE + 100_000);
  expect(source.toolShare, 'tool results are 94% of the transcript').toBeGreaterThanOrEqual(0.935);
  expect(source.toolShare, 'tool results are 94% of the transcript').toBeLessThan(0.945);
  expect(source.overMegabyte, 'one line is of megabytes').toBe(1);
  expect(source.longest, 'that line is 2 MB').toBeGreaterThanOrEqual(LONG);
  expect(source.longest, 'that line is 2 MB').toBeLessThan(LONG * 1.1);
  expect(gained.bytes, 'the transcript gains 1 MB').toBeGreaterThanOrEqual(GAIN);
  expect(gained.bytes, 'the transcript gains 1 MB').toBeLessThan(GAIN + 100_000);

  expect(seed.error, 'the first pass archives the 100 MB transcript').toBeUndefined();
  expect(seed.archivedSize, 'the first pass archives the whole 100 MB transcript').toBe(source.bytes);
  expect(seed.matches, 'the first copy reads back as the transcript, which holds nothing the scrub masks').toBe(true);

  const shown = samples.map((s, k) => `${k ? `run ${k}` : 'warm-up'}: added ${s.added} bytes (${megabytes(s.added)}), ${s.newCopies} new copy, archived ${s.archivedSize} of ${s.size} bytes`).join('; ');
  console.log(`${ID} evidence added per pass: ${shown}`);
  expect(samples, 'one warm-up and five measured passes').toHaveLength(6);
  for (const [k, s] of samples.entries()) {
    const which = k ? `run ${k}` : 'the warm-up';
    expect(s.error, `${which}: the pass left nothing undone`).toBeUndefined();
    expect(s.helper, `${which}: the scrub ran the release helper, never a debug build`).not.toContain(join('target', 'debug'));
    expect(s.newCopies, `${which}: the pass recorded the grown transcript once`).toBe(1);
    expect(s.archivedSize, `${which}: the pass copied up to the transcript's end`).toBe(source.bytes + gained.bytes);
    expect(s.size, `${which}: the transcript is the 100 MB and the gained 1 MB`).toBe(source.bytes + gained.bytes);
    expect(s.matches, `${which}: the session's parts read back in order as the grown transcript`).toBe(true);
    expect(s.added, `${which} added ${s.added} bytes to the evidence store, not under ${LIMITS.added}: ${shown}`).toBeLessThan(LIMITS.added);
  }
});

it(`${ID} the pass after the gained megabyte ends within 1 s, serves a 5 ms timer at least every 50 ms and raises resident memory by under 64 MB, five runs after a warm-up judged by judgeLimit`, (ctx: TestContext) => {
  expect(samples, 'one warm-up and five measured passes').toHaveLength(6);
  expect(samples.every((s) => s.error === undefined), `every pass finished: ${samples.map((s) => s.error ?? 'ok').join('; ')}`).toBe(true);
  const runs = samples.slice(1);
  const loads = runs.map((s) => s.load);
  const idle = runs.map((s) => s.idle);
  const machine = bench.fingerprint();
  const judged = {
    ms: bench.judgeLimit({ limit: LIMITS.ms, runs: runs.map((s) => s.ms), fingerprint: machine, loads, idle }),
    maxGapMs: bench.judgeLimit({ limit: LIMITS.maxGapMs, runs: runs.map((s) => s.maxGapMs), fingerprint: machine, loads, idle }),
    rise: bench.judgeLimit({ limit: LIMITS.rise, runs: runs.map((s) => s.rise), fingerprint: machine, loads, idle }),
  };
  const readings = [
    `pass ${runs.map((s) => `${s.ms.toFixed(0)} ms`).join(', ')} against ${LIMITS.ms} ms: ${judged.ms.status}`,
    `longest stretch with no 5 ms timer served ${runs.map((s) => `${s.maxGapMs.toFixed(1)} ms`).join(', ')} against ${LIMITS.maxGapMs} ms: ${judged.maxGapMs.status}`,
    `resident memory rise ${runs.map((s) => megabytes(s.rise)).join(', ')} against ${megabytes(LIMITS.rise)}, peak ${runs.map((s) => megabytes(s.peak)).join(', ')} from ${runs.map((s) => megabytes(s.rssStart)).join(', ')}: ${judged.rise.status}`,
    `cores idle over each run ${idle.map((c) => (c === null ? 'unread' : (c / 1000).toFixed(2))).join(', ')}, one-minute loads ${loads.map((l) => `${l.start}-${l.end}`).join(', ')} on ${CORES} cores (planted)`,
  ].join('; ');
  console.log(`${ID} ${readings}`);
  const reasons = Object.entries(judged).filter(([, v]) => v.status !== 'PASS').map(([name, v]) => `${name}: ${v.status} (${v.reason ?? ''})`).join('; ');
  expect(Object.entries(judged).filter(([, v]) => v.status === 'FAIL' || v.status === 'BLOCKED').map(([name]) => name), `FAIL: ${reasons}; ${readings}`).toEqual([]);
  const inconclusive = Object.entries(judged).filter(([, v]) => v.status === 'INCONCLUSIVE').map(([name]) => name);
  if (!inconclusive.length) return;
  const fit = bench.references.some((r) => r.model === machine.model && r.chip === machine.chip && r.memoryBytes === machine.memoryBytes)
    && machine.power === 'ac' && machine.lowPowerMode === false && machine.thermalState === 'nominal' && Boolean(machine.macosBuild);
  const idleRead = idle.every((c) => c !== null && c >= 1000);
  expect(fit && idleRead ? inconclusive : [], `on a fit reference Mac with every run's idle at or above one core the judge read INCONCLUSIVE: ${reasons}; ${readings}`).toEqual([]);
  ctx.skip(`INCONCLUSIVE ${reasons}; ${readings}`);
});
