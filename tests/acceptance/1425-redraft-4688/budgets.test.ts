import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire, syncBuiltinESMExports } from 'node:module';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, describe, expect, it, type TestContext } from 'vitest';

interface Os { cpus(): unknown[]; loadavg(): number[]; tmpdir(): string }
const os = createRequire(import.meta.url)('node:os') as Os;
const CORES = os.cpus().length;
const PINNED = 4 * CORES + 1;
os.loadavg = () => [PINNED, PINNED, PINNED];
syncBuiltinESMExports();

const REPO = fileURLToPath(new URL('../../../', import.meta.url));
const MARKER = 'crates/deep-app/src/panel_module.rs';
const RUNS = 5;
const RENDERS = 20;
const PASSES = 2;
const REPEATS = 5;
const UPDATE_LIMIT_MS = 4;
const LOAD_LIMIT_MS = 1;
// deadline: a release build of deep-panel-host, cold for the merge base on a machine's first run
const BUILD_TIMEOUT_MS = 15 * 60_000;
// deadline: one panel's load and twenty updates take well under a second; a host stuck for a minute has failed
const HOST_TIMEOUT_MS = 60_000;
// deadline: builds and six timed runs of each budget, inside the lane's 20-minute cap
const TEST_TIMEOUT_MS = 19 * 60_000;

interface Load { start: number; end: number }
interface IdleMark { at: number; ticks: unknown }
interface Verdict { status: string; reason?: string }
interface Benchmark {
  fingerprint(): Record<string, unknown>;
  idleMark(): IdleMark;
  idleSince(mark: IdleMark): number | null;
  judgeLimit(input: { limit: number; runs: number[]; fingerprint: Record<string, unknown>; loads: Load[]; idle: (number | null)[] }): Verdict;
}
interface Timed { runs: number[]; loads: Load[]; idle: (number | null)[] }
interface CargoMessage { reason?: string; executable?: string | null; target?: { name?: string } }

const benchmark = async (): Promise<Benchmark> => (await import(join(REPO, 'scripts', 'benchmark.mjs'))) as Benchmark;

const scratch = mkdtempSync(join(os.tmpdir(), 'deep-1425-4688-'));
afterAll(() => rmSync(scratch, { recursive: true, force: true }));

function releaseHost(cwd: string, env: NodeJS.ProcessEnv): string {
  const built = spawnSync('cargo', ['build', '--locked', '--release', '-p', 'deep-panel-host', '--bin', 'deep-panel-host', '--message-format=json'], {
    cwd,
    env,
    encoding: 'utf8',
    maxBuffer: 1 << 30,
    // deadline: a cold release build of the host
    timeout: BUILD_TIMEOUT_MS,
    killSignal: 'SIGKILL',
  });
  if (built.status !== 0) throw Error(`BLOCKED: the release deep-panel-host doesn't build in ${cwd}: ${(built.stderr ?? '').slice(-2000)}`);
  const executable = (built.stdout ?? '').split('\n').filter((line) => line.startsWith('{'))
    .map((line) => JSON.parse(line) as CargoMessage)
    .find((message) => message.reason === 'compiler-artifact' && message.target?.name === 'deep-panel-host' && message.executable)?.executable;
  if (!executable) throw Error(`BLOCKED: cargo in ${cwd} named no release deep-panel-host binary`);
  return executable;
}

let mine = '';
function myHost(): string {
  if (mine === '') mine = releaseHost(REPO, process.env);
  return mine;
}

const git = (...args: string[]): string => execFileSync('git', args, { cwd: REPO, encoding: 'utf8', maxBuffer: 1 << 26 }).trim();

function mergeBase(): string {
  let added = '';
  try {
    added = git('log', '--first-parent', '--diff-merges=first-parent', '--diff-filter=A', '--format=%H', '--', MARKER).split('\n').filter((line) => line !== '').pop() ?? '';
  } catch (error) {
    throw Error(`BLOCKED: this checkout's history can't be read to find the merge base: ${(error as Error).message}`);
  }
  if (added === '') throw Error(`BLOCKED: no commit on this checkout's first-parent history adds ${MARKER}, so the merge base before the panel module isn't known`);
  return git('rev-parse', `${added}^1`);
}

let theirs = '';
let baseRoot = '';
function baseHost(sha: string): string {
  if (theirs !== '') return theirs;
  const root = join(os.tmpdir(), 'deep-1425-4688-base', sha.slice(0, 12));
  const done = join(root, '.exported');
  if (!existsSync(done)) {
    rmSync(root, { recursive: true, force: true });
    mkdirSync(root, { recursive: true });
    const tar = join(scratch, 'base.tar');
    git('archive', '--format=tar', '-o', tar, sha);
    execFileSync('tar', ['-xf', tar, '-C', root]);
    rmSync(tar, { force: true });
    writeFileSync(done, sha);
  }
  theirs = releaseHost(root, { ...process.env, CARGO_TARGET_DIR: join(root, 'target') });
  baseRoot = root;
  return theirs;
}

const panelsOf = (root: string): string[] => {
  const dir = join(root, 'crates', 'deep-app', 'panels');
  return existsSync(dir) ? readdirSync(dir).filter((name) => existsSync(join(dir, name, 'main.js'))).sort() : [];
};

let serial = 0;
function hostRun(host: string, root: string, panel: string, renders: number): { wallMs: number; renderNs: number[] } {
  const out = join(scratch, `run-${++serial}.json`);
  const started = performance.now();
  const run = spawnSync(host, ['run', '--panel', join(root, 'crates', 'deep-app', 'panels', panel), '--renders', String(renders), '--out', out], {
    cwd: root,
    encoding: 'utf8',
    // deadline: one panel's load and updates
    timeout: HOST_TIMEOUT_MS,
    killSignal: 'SIGKILL',
  });
  const wallMs = performance.now() - started;
  if (run.status !== 0 || !existsSync(out)) throw Error(`${host} run on panel ${panel} exited ${run.status}: ${(run.stderr ?? '').slice(-1000)}`);
  const report = JSON.parse(readFileSync(out, 'utf8')) as { renderNs?: unknown };
  rmSync(out, { force: true });
  const renderNs = report.renderNs;
  if (!Array.isArray(renderNs) || renderNs.length !== renders || renderNs.some((ns) => typeof ns !== 'number' || !Number.isFinite(ns) || ns < 0)) {
    throw Error(`BLOCKED: ${host} reported no time for each of ${renders} updates of panel ${panel}: ${JSON.stringify(renderNs)}`);
  }
  return { wallMs, renderNs: renderNs as number[] };
}

async function fitNow(): Promise<Verdict> {
  const { fingerprint, judgeLimit } = await benchmark();
  return judgeLimit({
    limit: 1,
    runs: Array.from({ length: RUNS }, () => 0),
    fingerprint: fingerprint(),
    loads: Array.from({ length: RUNS }, () => ({ start: 0, end: 0 })),
    idle: Array.from({ length: RUNS }, () => CORES * 1000),
  });
}

async function timed(run: () => number): Promise<Timed> {
  const { idleMark, idleSince } = await benchmark();
  run();
  const out: Timed = { runs: [], loads: [], idle: [] };
  for (let k = 0; k < RUNS; k++) {
    const start = os.loadavg()[0] ?? PINNED;
    const mark = idleMark();
    out.runs.push(run());
    out.idle.push(idleSince(mark));
    out.loads.push({ start, end: os.loadavg()[0] ?? PINNED });
  }
  return out;
}

async function decide(ctx: TestContext, what: string, limit: number, t: Timed): Promise<void> {
  const { fingerprint, judgeLimit } = await benchmark();
  const machine = fingerprint();
  const verdict = judgeLimit({ limit, runs: t.runs, fingerprint: machine, loads: t.loads, idle: t.idle });
  const idle = t.idle.map((cores) => (cores === null ? 'unread' : (cores / 1000).toFixed(2))).join(', ');
  const told = `${what}: five runs ${t.runs.map((ms) => ms.toFixed(3)).join(', ')} against ${limit} ms, cores idle over each ${idle}, one-minute load planted at ${PINNED} on ${CORES} cores, on ${String(machine['model'])} macOS ${String(machine['macosBuild'])}: ${verdict.status}${verdict.reason ? ` (${verdict.reason})` : ''}`;
  console.log(told);
  expect(verdict.status, `FAIL ${told}`).not.toBe('FAIL');
  if (verdict.status === 'PASS') return;
  const fit = (await fitNow()).status === 'PASS';
  const counted = fit && t.idle.every((cores) => cores !== null && cores >= 1000);
  expect(counted ? verdict.status : 'not counted here', `${told}: on a fit reference Mac with a core or more idle over every run the judge read the planted load`).not.toBe('INCONCLUSIVE');
  ctx.skip(`INCONCLUSIVE ${told}`);
}

async function skipUnfit(ctx: TestContext, what: string): Promise<void> {
  const now = await fitNow();
  if (now.status !== 'PASS') ctx.skip(`INCONCLUSIVE: ${what} not timed: ${now.reason ?? now.status}`);
}

describe("#1425 budgets in the release deep-panel-host, judged on each run's idle cores", () => {
  it('#1425.30ab78a9 every update of each panel in crates/deep-app/panels stays within the 4 ms per-update budget', async (ctx) => {
    await skipUnfit(ctx, "the panels' updates");
    const host = myHost();
    const panels = panelsOf(REPO);
    if (panels.length === 0) throw Error('BLOCKED: crates/deep-app/panels holds no panel with a main.js');
    const slowest = new Map<string, number>();
    const t = await timed(() => {
      let worst = 0;
      for (let pass = 0; pass < PASSES; pass++) {
        for (const panel of panels) {
          const ms = Math.max(...hostRun(host, REPO, panel, RENDERS).renderNs) / 1e6;
          slowest.set(panel, Math.max(slowest.get(panel) ?? 0, ms));
          worst = Math.max(worst, ms);
        }
      }
      return worst;
    });
    const each = [...slowest].map(([panel, ms]) => `${panel} ${ms.toFixed(3)}`).join(', ');
    await decide(ctx, `the slowest of ${RENDERS} updates of any of ${panels.length} panels, ${PASSES} loads each a run (slowest seen: ${each})`, UPDATE_LIMIT_MS, t);
  },
  // deadline: the release build and six timed runs
  TEST_TIMEOUT_MS);

  it("#1425.30ab78a9 a panel's load path takes no more than 1 ms over the merge base's load of the same panel", async (ctx) => {
    await skipUnfit(ctx, "the panels' loads");
    const host = myHost();
    const sha = mergeBase();
    const base = baseHost(sha);
    const before = panelsOf(baseRoot);
    const panels = panelsOf(REPO).filter((panel) => before.includes(panel));
    if (panels.length === 0) throw Error(`BLOCKED: no panel in crates/deep-app/panels is in both this checkout and the merge base ${sha}`);
    const loadMs = (bin: string, root: string, panel: string): number => {
      const run = hostRun(bin, root, panel, 1);
      return run.wallMs - run.renderNs.reduce((sum, ns) => sum + ns, 0) / 1e6;
    };
    let pair = 0;
    const t = await timed(() => {
      let extra = 0;
      for (let rep = 0; rep < REPEATS; rep++) {
        for (const panel of panels) {
          if (pair++ % 2 === 0) {
            const now = loadMs(host, REPO, panel);
            extra += now - loadMs(base, baseRoot, panel);
          } else {
            const then = loadMs(base, baseRoot, panel);
            extra += loadMs(host, REPO, panel) - then;
          }
        }
      }
      return Math.max(0, extra / (REPEATS * panels.length));
    });
    await decide(ctx, `this build's load of a panel over the merge base ${sha.slice(0, 9)}'s, ms a load, the mean of ${REPEATS} alternated pairs for each of ${panels.length} panels (${panels.join(', ')})`, LOAD_LIMIT_MS, t);
  },
  // deadline: both release builds and six timed runs
  TEST_TIMEOUT_MS);
});
