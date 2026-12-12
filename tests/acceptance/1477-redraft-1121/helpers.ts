import { spawn, spawnSync } from 'node:child_process';
import { loadavg } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, type TestContext } from 'vitest';

export const REPO = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');

export type Json = null | boolean | number | string | Json[] | { [key: string]: Json };
export type Obj = { [key: string]: Json };

interface Load { start: number; end: number }
interface IdleMark { at: number; ticks: unknown }
interface Judged { status: string; reason?: string }
interface Benchmark {
  fingerprint(): unknown;
  idleMark(): IdleMark;
  idleSince(mark: IdleMark): number | null;
  judgeLimit(input: { limit: number; runs: number[]; fingerprint: unknown; loads: Load[]; idle: (number | null)[] }): Judged;
  judgeCount(input: { limit: number; runs: number[] }): Judged;
}

export const benchmark = (await import(join(REPO, 'scripts', 'benchmark.mjs'))) as Benchmark;

const BUILD = ['cargo', 'test', '--release', '--locked', '-p', 'deep-app', '--test', 'lists_1477', '--no-run', '--message-format=json'];

let bench: string | undefined;

export function skipOffMac(ctx: TestContext): void {
  if (process.platform !== 'darwin') ctx.skip('INCONCLUSIVE: #1477 runs on the reference Mac, and its arms open real macOS windows');
}

export function buildBench(): string {
  if (bench !== undefined) return bench;
  const r = spawnSync('sh', [join(REPO, 'scripts', 'lease'), ...BUILD], {
    cwd: REPO,
    encoding: 'utf8',
    maxBuffer: 256 << 20,
    killSignal: 'SIGKILL',
    // deadline: a cold release build of deep-app's lists_1477 bench; a hung cargo fails the test instead of holding the lane
    timeout: 1_800_000,
  });
  if (r.error || r.status !== 0) expect.fail(`BLOCKED: ${BUILD.join(' ')} failed: ${r.error?.message ?? (r.stderr ?? '').slice(-4000)}`);
  for (const line of r.stdout.split('\n')) {
    if (!line.startsWith('{')) continue;
    const message = JSON.parse(line) as { reason?: string; target?: { name?: string }; executable?: string | null };
    if (message.reason === 'compiler-artifact' && message.target?.name === 'lists_1477' && message.executable) bench = message.executable;
  }
  if (bench === undefined) expect.fail(`BLOCKED: ${BUILD.join(' ')} named no lists_1477 executable`);
  return bench;
}

export function runBench(args: string[], input?: string): string {
  const r = spawnSync(buildBench(), args, {
    cwd: REPO,
    encoding: 'utf8',
    input,
    maxBuffer: 1 << 30,
    killSignal: 'SIGKILL',
    // deadline: the longest call, a full measure, runs six arms of about 10 s each; a bench that never ends fails instead of holding the lane
    timeout: 900_000,
  });
  if (r.error || r.status !== 0) expect.fail(`lists_1477 ${args.join(' ')} ended ${r.error?.message ?? `with exit ${r.status}`}: ${(r.stderr ?? '').slice(-4000)}`);
  return r.stdout;
}

export function jsonLines(stdout: string): Obj[] {
  return stdout.split('\n').filter((line) => line.trim().startsWith('{')).map((line) => JSON.parse(line) as Obj);
}

export function runArm(name: string): Obj {
  const lines = jsonLines(runBench(['arm', name]));
  expect(lines.length, `lists_1477 arm ${name} prints one JSON line`).toBe(1);
  return lines[0]!;
}

export async function msToFirstSort(data: string, command: Obj): Promise<{ ms: number; sorted: Json }> {
  const child = spawn(buildBench(), ['sort', '--data', data], { cwd: REPO, stdio: ['pipe', 'pipe', 'pipe'] });
  let stderr = '';
  child.stderr.setEncoding('utf8');
  child.stderr.on('data', (chunk: string) => { stderr = (stderr + chunk).slice(-4000); });
  const exited = new Promise<number | null>((resolve) => child.on('exit', (code) => resolve(code)));
  const reading = new Promise<{ ms: number; sorted: Json }>((resolve, reject) => {
    let buffer = '';
    let sentAt = Number.NaN;
    child.stdout.setEncoding('utf8');
    child.stdout.on('data', (chunk: string) => {
      buffer += chunk;
      for (let i = buffer.indexOf('\n'); i >= 0; i = buffer.indexOf('\n')) {
        const line = buffer.slice(0, i);
        buffer = buffer.slice(i + 1);
        if (!line.startsWith('{')) continue;
        const said = JSON.parse(line) as Obj;
        if (said['ready'] === true && Number.isNaN(sentAt)) {
          sentAt = performance.now();
          child.stdin.write(`${JSON.stringify(command)}\n`);
        } else if ('sorted' in said) {
          resolve({ ms: performance.now() - sentAt, sorted: said['sorted']! });
          child.stdin.end();
        }
      }
    });
    child.on('exit', (code) => reject(new Error(`lists_1477 sort ended with exit ${code} before it sorted: ${stderr}`)));
  });
  // deadline: loading 1,000,000 rows and one sort take seconds; a session that hangs fails instead of holding the lane
  const timer = setTimeout(() => child.kill('SIGKILL'), 300_000);
  try {
    return await reading;
  } finally {
    await exited;
    clearTimeout(timer);
  }
}

export async function fiveTimedRuns(run: () => Promise<number> | number): Promise<{ runs: number[]; loads: Load[]; idle: (number | null)[] }> {
  const runs: number[] = [];
  const loads: Load[] = [];
  const idle: (number | null)[] = [];
  for (let k = 0; k < 5; k++) {
    const start = loadavg()[0] ?? Number.NaN;
    const mark = benchmark.idleMark();
    runs.push(await run());
    idle.push(benchmark.idleSince(mark));
    loads.push({ start, end: loadavg()[0] ?? Number.NaN });
  }
  return { runs, loads, idle };
}

export function judgeTimed(ctx: TestContext, what: string, limit: number, timed: { runs: number[]; loads: Load[]; idle: (number | null)[] }): void {
  const verdict = benchmark.judgeLimit({ limit, ...timed, fingerprint: benchmark.fingerprint() });
  const told = `${what}: five runs ${timed.runs.map((x) => x.toFixed(3)).join(', ')} against ${limit}; cores idle ${timed.idle.map((c) => (c === null ? 'unread' : (c / 1000).toFixed(2))).join(', ')}; loads ${timed.loads.map((l) => `${l.start.toFixed(1)}-${l.end.toFixed(1)}`).join(', ')}: ${verdict.status}${verdict.reason ? ` (${verdict.reason})` : ''}`;
  console.log(told);
  expect(verdict.status, told).not.toBe('FAIL');
  if (verdict.status !== 'PASS') ctx.skip(`INCONCLUSIVE: ${told}`);
}
