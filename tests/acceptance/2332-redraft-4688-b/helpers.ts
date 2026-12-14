import { spawn, spawnSync } from 'node:child_process';
import { chmodSync, copyFileSync, mkdirSync, mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { cpus, tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { afterAll } from 'vitest';

export const REPO = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
export const RUNS = 5;

// deadline: one build step, an export, an npm ci, a workspace build or a cargo build of deep-hook, under its lease
const STEP_MS = 1_800_000;
// deadline: one `benchmarks/hub.mjs idle`, about 40 s of hub start, settle and reading, with room for a slow start
const READING_MS = 180_000;

const MIB = 2 ** 20;
const TARGET = process.env['CARGO_TARGET_DIR'] ? resolve(REPO, process.env['CARGO_TARGET_DIR']) : join(REPO, 'target');
const LEASE = join(REPO, 'scripts', 'lease');

const work = mkdtempSync(join(tmpdir(), 'deep-2332-4688b-'));
afterAll(() => rmSync(work, { recursive: true, force: true }));

export interface Verdict { status: string; reason?: string; margin?: number }
export interface Benchmark {
  fingerprint(): unknown;
  judgeMachine(): Verdict;
  idleMark(): unknown;
  idleSince(mark: unknown): number | null;
  judgeLimit(input: { limit: number; runs: number[]; fingerprint: unknown; loads: { start: number; end: number }[]; idle: (number | null)[] }): Verdict;
}

export const benchmark = async (): Promise<Benchmark> => (await import(pathToFileURL(join(REPO, 'scripts', 'benchmark.mjs')).href)) as Benchmark;

const withoutGit = (): NodeJS.ProcessEnv => Object.fromEntries(Object.entries(process.env).filter(([name]) => !name.startsWith('GIT_')));

function step(command: string, args: string[], cwd: string, env: NodeJS.ProcessEnv = process.env): string {
  const ran = spawnSync(command, args, { cwd, env, encoding: 'utf8', maxBuffer: 256 * MIB, timeout: STEP_MS, killSignal: 'SIGKILL' });
  if (ran.error) return `${command} ${args.join(' ')} could not run: ${ran.error.message}`;
  if (ran.status !== 0) return `${command} ${args.join(' ')} in ${cwd} exited ${ran.status ?? ran.signal}: ${`${ran.stderr ?? ''}\n${ran.stdout ?? ''}`.trim().slice(-3000)}`;
  return '';
}

function mustStep(what: string, command: string, args: string[], cwd: string, env?: NodeJS.ProcessEnv): void {
  const error = step(command, args, cwd, env);
  if (error) throw Error(`BLOCKED: ${what}: ${error}`);
}

export function mergeBase(): string {
  const ran = spawnSync('git', ['merge-base', 'HEAD', 'origin/main'], { cwd: REPO, env: withoutGit(), encoding: 'utf8' });
  const sha = (ran.stdout ?? '').trim();
  if (ran.status !== 0 || !/^[0-9a-f]{40}$/.test(sha)) throw Error(`BLOCKED: no merge base of HEAD and origin/main: ${(ran.stderr ?? '').trim()}`);
  return sha;
}

function builtDeepHook(): string {
  mustStep("this checkout's deep-hook doesn't build", 'sh', [LEASE, 'cargo', 'build', '--locked', '-q', '-p', 'deep-hook'], REPO);
  return join(TARGET, 'debug', 'deep-hook');
}

function withDeepHook(tree: string, deepHook: string): string {
  mkdirSync(join(tree, 'target', 'debug'), { recursive: true });
  copyFileSync(deepHook, join(tree, 'target', 'debug', 'deep-hook'));
  chmodSync(join(tree, 'target', 'debug', 'deep-hook'), 0o755);
  return tree;
}

function changeTree(deepHook: string): string {
  const tree = join(work, 'change');
  mkdirSync(tree);
  for (const entry of readdirSync(REPO)) {
    if (entry === '.git' || entry === 'target') continue;
    mustStep("this checkout can't be copied for its side", '/bin/cp', ['-Rc', join(REPO, entry), join(tree, entry)], REPO);
  }
  return withDeepHook(tree, deepHook);
}

function baseTree(sha: string, deepHook: string): string {
  const tree = join(work, 'base');
  mkdirSync(tree);
  const archive = join(work, 'base.tar');
  const why = `the merge base ${sha} can't be built here`;
  mustStep(why, 'git', ['archive', '--format=tar', '-o', archive, sha], REPO, withoutGit());
  mustStep(why, 'tar', ['-xf', archive, '-C', tree], tree);
  mustStep(why, 'sh', [LEASE, 'npm', 'ci', '--prefer-offline', '--no-audit', '--no-fund'], tree);
  if (step('sh', [LEASE, 'npm', 'run', 'build', '--workspaces', '--if-present'], tree)) {
    mustStep(why, 'sh', [LEASE, 'npm', 'run', 'build', '--workspaces', '--if-present'], tree);
  }
  return withDeepHook(tree, deepHook);
}

export interface Sides { sha: string; change: string; base: string }
export function sides(): Sides {
  const sha = mergeBase();
  const deepHook = builtDeepHook();
  return { sha, change: changeTree(deepHook), base: baseTree(sha, deepHook) };
}

function childrenOf(pid: number): number[] {
  const ran = spawnSync('/bin/ps', ['-A', '-o', 'pid=,ppid='], { encoding: 'utf8', maxBuffer: 64 * MIB });
  return (ran.stdout ?? '').split('\n').map((row) => /^\s*(\d+)\s+(\d+)\s*$/.exec(row)).filter((m): m is RegExpExecArray => m !== null)
    .filter((m) => Number(m[2]) === pid).map((m) => Number(m[1]));
}

function stopRun(pid: number): void {
  for (const child of childrenOf(pid)) {
    try { process.kill(child, 'SIGKILL'); } catch { void 0; }
  }
  try { process.kill(pid, 'SIGKILL'); } catch { void 0; }
}

function hubIdle(tree: string): Promise<{ code: number | null; stdout: string; stderr: string; late: boolean }> {
  return new Promise((done, failed) => {
    const bench = spawn(process.execPath, [join(tree, 'benchmarks', 'hub.mjs'), 'idle'], { cwd: tree, stdio: ['ignore', 'pipe', 'pipe'] });
    let stdout = '';
    let stderr = '';
    let late = false;
    bench.stdout.setEncoding('utf8').on('data', (chunk: string) => { stdout += chunk; });
    bench.stderr.setEncoding('utf8').on('data', (chunk: string) => { stderr += chunk; });
    // deadline: a bench past READING_MS is stopped, with the hub it started, so its run reads BLOCKED and not a hang
    const deadline = setTimeout(() => { late = true; if (bench.pid !== undefined) stopRun(bench.pid); }, READING_MS);
    bench.on('error', (error) => { clearTimeout(deadline); failed(error); });
    bench.on('close', (code) => { clearTimeout(deadline); done({ code, stdout, stderr, late }); });
  });
}

export interface Reading { rssBytes: number; idle: number | null }
export async function idleRss(side: string, tree: string, bench: Benchmark): Promise<Reading> {
  const mark = bench.idleMark();
  const ran = await hubIdle(tree);
  const idle = bench.idleSince(mark);
  const said = `${ran.stderr}\n${ran.stdout}`.trim().slice(-2000);
  if (ran.late) throw Error(`BLOCKED: ${side}'s benchmarks/hub.mjs idle ran past ${READING_MS / 1000} s and was stopped: ${said}`);
  if (ran.code !== 0) throw Error(`BLOCKED: ${side}'s benchmarks/hub.mjs idle exited ${ran.code}: ${said}`);
  const last = ran.stdout.split('\n').map((line) => line.trim()).filter((line) => line.startsWith('{')).at(-1);
  let report: { rssBytes?: unknown } = {};
  try { report = JSON.parse(last ?? '') as { rssBytes?: unknown }; } catch { void 0; }
  const rssBytes = report.rssBytes;
  if (typeof rssBytes !== 'number' || !Number.isFinite(rssBytes) || rssBytes <= 0) throw Error(`BLOCKED: ${side}'s benchmarks/hub.mjs idle reported no resident memory (rssBytes ${JSON.stringify(rssBytes ?? null)}): ${said}`);
  return { rssBytes, idle };
}

export interface Judged { verdict: Verdict; told: string }
export function judged(change: Reading[], base: Reading[], bench: Benchmark): Judged {
  const limit = Math.max(...base.map((reading) => reading.rssBytes));
  const idle = change.map((reading, k) => {
    const other = base[k]?.idle;
    return reading.idle === null || other === null || other === undefined ? null : Math.min(reading.idle, other);
  });
  const plantedLoad = cpus().length + 8;
  const loads = change.map(() => ({ start: plantedLoad, end: plantedLoad }));
  const runs = change.map((reading) => reading.rssBytes);
  const verdict = bench.judgeLimit({ limit, runs, fingerprint: bench.fingerprint(), loads, idle });
  const mib = (bytes: number): string => `${(bytes / MIB).toFixed(1)} MiB`;
  const cores = (reading: Reading): string => (reading.idle === null ? 'unread' : (reading.idle / 1000).toFixed(2));
  const told = `the change's five idle hubs read ${runs.map(mib).join(', ')} resident against main's largest of five, ${mib(limit)} (main read ${base.map((reading) => mib(reading.rssBytes)).join(', ')}); cores idle over each run, change ${change.map(cores).join(', ')}, main ${base.map(cores).join(', ')}; a planted one-minute load of ${plantedLoad} decides nothing: ${verdict.status}${verdict.reason ? ` (${verdict.reason})` : ''}`;
  return { verdict, told };
}
