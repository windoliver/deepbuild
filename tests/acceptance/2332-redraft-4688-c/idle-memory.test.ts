import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { loadavg, tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, expect, it } from 'vitest';

const REPO = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const RUNS = 5;
const MIB = 1024 * 1024;
const HELPERS = ['deep-hook', 'deep-evidence', 'deep-js-list'];
const TEST_MS = 7_200_000; // deadline: two checkouts built and twelve idle hubs of about forty seconds each; a hang fails
const STEP_MS = 3_600_000; // deadline: an npm ci, a workspace build or a cargo build that hangs fails instead
const RUN_MS = 600_000; // deadline: one idle reading takes about forty seconds; a hub that never stops fails

type Idle = number | null;
interface Side { name: string; root: string }
interface Reading { rssBytes: number; idle: Idle; load: { start: number; end: number } }
interface Verdict { status: string; limit?: number; margin?: number; reason?: string }
interface Benchmark {
  fingerprint(): unknown;
  idleMark(): unknown;
  idleSince(mark: unknown): Idle;
  judgeLimit(input: { limit: number; runs: number[]; main: number[]; fingerprint: unknown; loads: { start: number; end: number }[]; idle: Idle[] }): Verdict;
}

const work = mkdtempSync(join(tmpdir(), 'deep-2332-4688c-'));
afterAll(() => rmSync(work, { recursive: true, force: true }));

const plainEnv = (): NodeJS.ProcessEnv =>
  Object.fromEntries(Object.entries(process.env).filter(([key]) => key !== 'NODE_OPTIONS' && key !== 'NODE_ENV' && !key.startsWith('VITEST')));

function git(args: string[]): { ok: boolean; out: string } {
  const run = spawnSync('git', args, { cwd: REPO, encoding: 'utf8', maxBuffer: 64 * MIB });
  return { ok: run.status === 0, out: `${run.stdout ?? ''}${run.stderr ?? ''}`.trim() };
}

function leased(side: Side, command: string, args: string[], env: NodeJS.ProcessEnv = {}): void {
  const run = spawnSync('sh', [join(REPO, 'scripts', 'lease'), command, ...args], {
    cwd: side.root, encoding: 'utf8', env: { ...plainEnv(), ...env }, maxBuffer: 256 * MIB,
    timeout: STEP_MS, // deadline: a build step that hangs fails instead
  });
  if (run.error || run.status !== 0) {
    throw Error(`BLOCKED: ${side.name}: ${command} ${args.join(' ')} in ${side.root} exited ${run.status}: ${run.error?.message ?? ''}${(run.stderr ?? '').slice(-2000)}`);
  }
}

function built(side: Side): Side {
  if (!existsSync(join(side.root, 'node_modules'))) leased(side, 'npm', ['ci', '--no-audit', '--no-fund']);
  leased(side, 'npm', ['run', 'build', '--workspaces', '--if-present']);
  leased(side, 'cargo', ['build', '--locked', ...HELPERS.flatMap((name) => ['-p', name])], { CARGO_TARGET_DIR: join(side.root, 'target') });
  const needed = [join(side.root, 'packages', 'cli', 'dist', 'main.js'), ...HELPERS.map((name) => join(side.root, 'target', 'debug', name))];
  const missing = needed.filter((path) => !existsSync(path));
  if (missing.length) throw Error(`BLOCKED: ${side.name}: not built: ${missing.join(', ')}`);
  return side;
}

function mainSide(): Side {
  const base = git(['merge-base', 'HEAD', 'origin/main']);
  if (!base.ok || !/^[0-9a-f]{40}$/.test(base.out)) throw Error(`BLOCKED: no merge base of HEAD and origin/main: ${base.out}`);
  const root = join(work, 'main');
  const added = git(['worktree', 'add', '--detach', root, base.out]);
  if (!added.ok) throw Error(`BLOCKED: main at ${base.out} can't be checked out: ${added.out}`);
  afterAll(() => {
    git(['worktree', 'remove', '--force', root]);
  });
  return built({ name: `main at ${base.out.slice(0, 12)}`, root });
}

function idleReading(side: Side, bench: Benchmark): Reading {
  const start = loadavg()[0]!;
  const mark = bench.idleMark();
  const options = {
    cwd: side.root, encoding: 'utf8' as const, env: plainEnv(), maxBuffer: 64 * MIB, detached: true, killSignal: 'SIGKILL' as const,
    timeout: RUN_MS, // deadline: a hub that never stops fails instead
  };
  const run = spawnSync(process.execPath, [join(side.root, 'benchmarks', 'hub.mjs'), 'idle'], options);
  const idle = bench.idleSince(mark);
  const end = loadavg()[0]!;
  if (run.error && run.pid) {
    try {
      process.kill(-run.pid, 'SIGKILL');
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ESRCH') throw error;
    }
  }
  if (run.error || run.status !== 0) {
    throw Error(`BLOCKED: ${side.name}: node benchmarks/hub.mjs idle exited ${run.status}: ${run.error?.message ?? ''}${(run.stderr ?? '').slice(-2000)}`);
  }
  const last = (run.stdout ?? '').trim().split('\n').filter((line) => line.trim().startsWith('{')).at(-1);
  const report = last ? (JSON.parse(last) as { mode?: unknown; rssBytes?: unknown }) : null;
  const rssBytes = report?.rssBytes;
  if (report?.mode !== 'idle' || typeof rssBytes !== 'number' || !Number.isFinite(rssBytes) || rssBytes <= 0) {
    throw Error(`BLOCKED: ${side.name}: benchmarks/hub.mjs idle reported no resident memory: ${(last ?? run.stdout ?? '').slice(0, 1500)}`);
  }
  return { rssBytes, idle, load: { start, end } };
}

const mib = (bytes: number): string => (bytes / MIB).toFixed(1);

it('#2332.c3784d34 benchmarks/hub.mjs idle reads no more resident memory than on main, five runs a side alternated with main after a warm-up', async () => {
  const bench = (await import(join(REPO, 'scripts', 'benchmark.mjs'))) as Benchmark;
  const change = built({ name: 'this change', root: REPO });
  const main = mainSide();
  idleReading(change, bench);
  idleReading(main, bench);
  const changeRuns: Reading[] = [];
  const mainRuns: Reading[] = [];
  for (let round = 0; round < RUNS; round++) {
    const order = round % 2 ? [main, change] : [change, main];
    for (const side of order) (side === change ? changeRuns : mainRuns).push(idleReading(side, bench));
  }
  const idle = changeRuns.map((run, k) => {
    const other = mainRuns[k]!.idle;
    return run.idle === null || other === null ? null : Math.min(run.idle, other);
  });
  const verdict = bench.judgeLimit({
    limit: Math.max(...mainRuns.map((run) => run.rssBytes)),
    runs: changeRuns.map((run) => run.rssBytes),
    main: mainRuns.map((run) => run.rssBytes),
    fingerprint: bench.fingerprint(),
    loads: changeRuns.map((run) => run.load),
    idle,
  });
  const cores = idle.map((c) => (c === null ? 'unread' : (c / 1000).toFixed(2))).join(', ');
  const told = `${main.name}: ${mainRuns.map((run) => mib(run.rssBytes)).join(', ')} MiB; this change: ${changeRuns.map((run) => mib(run.rssBytes)).join(', ')} MiB; cores idle over each round ${cores}: ${verdict.status}${verdict.reason ? ` (${verdict.reason})` : ''}`;
  console.log(told);
  expect(verdict.status, told).not.toBe('FAIL');
  if (verdict.status === 'BLOCKED') throw Error(`BLOCKED: ${told}`);
  if (verdict.status !== 'PASS') throw Error(`INCONCLUSIVE: ${told}; this is not a pass`);
}, TEST_MS);
