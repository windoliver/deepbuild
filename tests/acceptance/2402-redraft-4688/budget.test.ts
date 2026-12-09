import { spawn, spawnSync, type ChildProcess } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, realpathSync, rmSync, symlinkSync } from 'node:fs';
import { createRequire, syncBuiltinESMExports } from 'node:module';
import { availableParallelism, cpus, tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, describe, expect, it } from 'vitest';

const ID = '#2402.bd6cb8d9';
const REPO = fileURLToPath(new URL('../../../', import.meta.url));
const SIDE = fileURLToPath(new URL('./side.mjs', import.meta.url));
const RESOLVE = new URL('./resolve.mjs', import.meta.url).href;
const TAG = '@2402 ';
const LIMIT_MS = 0.1;
const RUNS = 5;
const ROUNDS = 6;
const WARM_ROUNDS = 4;
const WARM_CALLS = 2000;
const RUN_TARGET_MS = 1500;
const HOST_ENTRY = 'packages/extension-host/src/index.ts';

const CORES = cpus().length;
const PLANTED_LOAD = 4 * Math.max(CORES, availableParallelism()) + 1;
const builtinOs = createRequire(import.meta.url)('node:os') as { loadavg: () => number[] };
builtinOs.loadavg = () => [PLANTED_LOAD, PLANTED_LOAD, PLANTED_LOAD];
syncBuiltinESMExports();
const oneMinuteLoad = (): number => builtinOs.loadavg()[0] ?? Number.NaN;

interface IdleMark { at: number; ticks: unknown }
interface Machine { model: string | null; chip: string | null; memoryBytes: number | null; power: string | null; lowPowerMode: boolean | null; thermalState: string | null; macosBuild: string | null }
interface Reference { name: string; model: string; chip: string; memoryBytes: number; cores: number }
interface Verdict { status: string; reason?: string; margin?: number }
interface Load { start: number; end: number }
interface Benchmark {
  references: Reference[];
  fingerprint(): Machine;
  idleMark(): IdleMark;
  idleSince(mark: IdleMark): number | null;
  judgeLimit(input: { limit: number; runs: number[]; fingerprint: Machine; loads: Load[]; idle: (number | null)[] }): Verdict;
}
interface Reply { ready?: boolean; ms?: number; calls?: number; error?: string }

const work = realpathSync(mkdtempSync(join(tmpdir(), 'deep-2402-budget-')));
const sockets = realpathSync(mkdtempSync('/tmp/d2402-'));
const sides: Side[] = [];

function cleanEnv(home: string): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = {};
  for (const [key, value] of Object.entries(process.env)) if (!/^(CLAUDE|DEEP_|AI_AGENT$|NODE_OPTIONS$)/.test(key)) env[key] = value;
  return { ...env, HOME: home };
}

function git(...args: string[]): { ok: boolean; out: string; err: string } {
  // deadline: one local git read or export
  const run = spawnSync('git', args, { cwd: REPO, encoding: 'utf8', timeout: 120_000, maxBuffer: 1 << 30 });
  return { ok: run.status === 0, out: (run.stdout ?? '').trim(), err: `${(run.stderr ?? '').trim()} ${run.error?.message ?? ''}`.trim() };
}

function mergeBase(): { sha: string; how: string } {
  const head = git('rev-parse', 'HEAD');
  if (!head.ok) throw Error(`BLOCKED: ${REPO} is not a git checkout, so the merge base can't be read: ${head.err}`);
  const base = git('merge-base', 'HEAD', 'origin/main');
  if (!base.ok || !/^[0-9a-f]{40}$/.test(base.out)) throw Error(`BLOCKED: git merge-base HEAD origin/main gave no merge base: ${base.err}`);
  if (base.out !== head.out) return { sha: base.out, how: 'git merge-base HEAD origin/main' };
  const parent = git('rev-parse', 'HEAD^1');
  if (!parent.ok || !/^[0-9a-f]{40}$/.test(parent.out)) throw Error(`BLOCKED: HEAD is origin/main and has no first parent to compare with: ${parent.err}`);
  return { sha: parent.out, how: 'HEAD^1, since HEAD is on origin/main' };
}

function baseHost(sha: string): string {
  const tree = join(work, 'merge-base');
  mkdirSync(tree);
  const tarFile = join(work, 'merge-base.tar');
  const archived = git('archive', '--format=tar', '-o', tarFile, sha, 'packages/extension-host');
  if (!archived.ok) throw Error(`BLOCKED: git archive of packages/extension-host at the merge base ${sha} failed: ${archived.err}`);
  // deadline: unpacking one package's files
  const unpacked = spawnSync('tar', ['-x', '-f', tarFile, '-C', tree], { encoding: 'utf8', timeout: 120_000 });
  if (unpacked.status !== 0) throw Error(`BLOCKED: unpacking the merge base's packages/extension-host failed: ${unpacked.stderr ?? ''}`);
  symlinkSync(join(REPO, 'node_modules'), join(tree, 'node_modules'), 'dir');
  const own = join(REPO, 'packages/extension-host/node_modules');
  if (existsSync(own) && !existsSync(join(tree, 'packages/extension-host/node_modules'))) symlinkSync(own, join(tree, 'packages/extension-host/node_modules'), 'dir');
  const entry = join(tree, HOST_ENTRY);
  if (!existsSync(entry)) throw Error(`BLOCKED: the merge base ${sha} has no ${HOST_ENTRY}`);
  return entry;
}

function toolBeforeFixture(): string {
  const folder = join(REPO, 'packages/contracts/fixtures');
  const versions = readdirSync(folder).flatMap((name) => {
    const m = /^tool\.before@(\d+)$/.exec(name);
    return m ? [Number(m[1])] : [];
  });
  if (!versions.length) throw Error(`BLOCKED: no tool.before contract fixture under ${folder}`);
  return join(folder, `tool.before@${Math.max(...versions)}`, '01.json');
}

class Side {
  private buffer = '';
  private readonly lines: string[] = [];
  private wake: (() => void) | undefined;
  private stderr = '';
  private ended: string | undefined;
  readonly child: ChildProcess;

  constructor(readonly name: string, entry: string, fixture: string) {
    const home = join(work, `${name}-home`);
    mkdirSync(home);
    this.child = spawn(process.execPath, ['--experimental-transform-types', '--no-warnings', '--import', RESOLVE, SIDE, entry, fixture, join(work, `${name}-world`), join(sockets, name)], { cwd: REPO, env: cleanEnv(home), stdio: ['pipe', 'pipe', 'pipe'] });
    this.child.stdout!.setEncoding('utf8').on('data', (chunk: string) => {
      this.buffer += chunk;
      for (let i = this.buffer.indexOf('\n'); i >= 0; i = this.buffer.indexOf('\n')) {
        const line = this.buffer.slice(0, i);
        this.buffer = this.buffer.slice(i + 1);
        if (line.startsWith(TAG)) this.lines.push(line.slice(TAG.length));
      }
      this.wake?.();
    });
    this.child.stderr!.setEncoding('utf8').on('data', (chunk: string) => { this.stderr = (this.stderr + chunk).slice(-4000); });
    this.child.stdin!.on('error', (error: Error) => { this.stderr += `\nstdin: ${error.message}`; });
    this.child.on('exit', (code, signal) => {
      this.ended = `exited ${code ?? signal}`;
      this.wake?.();
    });
    sides.push(this);
  }

  next(deadlineMs: number, what: string): Promise<Reply> {
    return new Promise<Reply>((done, fail) => {
      const finish = (): void => {
        clearTimeout(timer);
        this.wake = undefined;
      };
      const look = (): void => {
        const line = this.lines.shift();
        if (line !== undefined) {
          finish();
          done(JSON.parse(line) as Reply);
        } else if (this.ended !== undefined) {
          finish();
          fail(Error(`BLOCKED: the ${this.name} side ${this.ended} before ${what}: ${this.stderr}`));
        }
      };
      // deadline: the side's answer to one request; a batch of calls takes a few seconds at most
      const timer = setTimeout(() => {
        finish();
        fail(Error(`BLOCKED: the ${this.name} side gave no answer to ${what} within ${deadlineMs} ms: ${this.stderr}`));
      }, deadlineMs);
      this.wake = look;
      look();
    });
  }

  async ready(): Promise<void> {
    // deadline: opening a record and installing, checking and loading four packages
    const reply = await this.next(300_000,'opening its record and loading four tool.before handlers');
    if (reply.ready !== true) throw Error(`the ${this.name} side didn't start: ${JSON.stringify(reply)}`);
  }

  async batch(calls: number): Promise<number> {
    this.child.stdin!.write(`${JSON.stringify({ calls })}\n`);
    // deadline: one batch of calls, sized to take well under a second
    const reply = await this.next(120_000, `${calls} tool.before calls`);
    if (reply.error !== undefined) throw Error(`the ${this.name} side: ${reply.error}`);
    if (typeof reply.ms !== 'number' || reply.calls !== calls) throw Error(`the ${this.name} side answered ${JSON.stringify(reply)} to ${calls} calls`);
    return reply.ms;
  }

  stop(): Promise<void> {
    if (this.child.exitCode !== null || this.child.signalCode !== null) return Promise.resolve();
    return new Promise<void>((done) => {
      // deadline: a side that hasn't closed its world by then is killed by its PID
      const kill = setTimeout(() => { this.child.kill('SIGKILL'); }, 20_000);
      this.child.once('exit', () => {
        clearTimeout(kill);
        done();
      });
      this.child.stdin!.end();
    });
  }
}

afterAll(async () => {
  await Promise.all(sides.map((side) => side.stop()));
  rmSync(work, { recursive: true, force: true });
  rmSync(sockets, { recursive: true, force: true });
});

function fitness(machine: Machine, references: Reference[]): string[] {
  const problems: string[] = [];
  if (!references.some((r) => r.model === machine.model && r.chip === machine.chip && r.memoryBytes === machine.memoryBytes)) problems.push(`not a reference Mac (${machine.model ?? 'no model'}, ${machine.chip ?? 'no chip'}, ${machine.memoryBytes ?? 'no memory size'})`);
  if (machine.power !== 'ac') problems.push(`power is ${machine.power ?? 'unread'}`);
  if (machine.lowPowerMode !== false) problems.push(`Low Power Mode is ${String(machine.lowPowerMode)}`);
  if (machine.thermalState !== 'nominal') problems.push(`thermal state is ${machine.thermalState ?? 'unread'}`);
  if (!machine.macosBuild) problems.push('the macOS build is unread');
  return problems;
}

describe(`${ID} a tool.before whose handlers all reply in time gains under 0.1 ms over the merge base`, () => {
  it(`${ID} Budgets, on the reference Mac in the local preflight, compared with the merge base: a tool.before whose handlers all reply in time gains under 0.1 ms`, async (ctx) => {
    const bench = (await import(join(REPO, 'scripts/benchmark.mjs'))) as Benchmark;
    const base = mergeBase();
    console.log(`the merge base: ${base.sha} (${base.how})`);
    const fixture = toolBeforeFixture();
    const change = new Side('change', join(REPO, HOST_ENTRY), fixture);
    const merge = new Side('merge-base', baseHost(base.sha), fixture);
    await Promise.all([change.ready(), merge.ready()]);

    const pair = async (calls: number, round: number): Promise<{ change: number; base: number }> => {
      if (round % 2 === 0) {
        const c = await change.batch(calls);
        return { change: c, base: await merge.batch(calls) };
      }
      const b = await merge.batch(calls);
      return { change: await change.batch(calls), base: b };
    };

    let warm = { change: 0, base: 0 };
    for (let round = 0; round < WARM_ROUNDS; round++) warm = await pair(WARM_CALLS, round);
    const perCall = (warm.change + warm.base) / (2 * WARM_CALLS);
    const calls = Math.min(200_000, Math.max(500, Math.ceil(RUN_TARGET_MS / (ROUNDS * 2 * Math.max(perCall, 1e-4)))));
    console.log(`warm: ${(warm.change / WARM_CALLS).toFixed(4)} ms a call here, ${(warm.base / WARM_CALLS).toFixed(4)} ms at the merge base; each run is ${ROUNDS} rounds of ${calls} calls a side`);

    const runs: number[] = [];
    const gains: number[] = [];
    const idle: (number | null)[] = [];
    const loads: Load[] = [];
    const spans: number[] = [];
    for (let run = 0; run < RUNS; run++) {
      const start = oneMinuteLoad();
      const mark = bench.idleMark();
      const t0 = performance.now();
      let here = 0;
      let then = 0;
      for (let round = 0; round < ROUNDS; round++) {
        const r = await pair(calls, round + run);
        here += r.change;
        then += r.base;
      }
      spans.push(performance.now() - t0);
      idle.push(bench.idleSince(mark));
      loads.push({ start, end: oneMinuteLoad() });
      const gain = (here - then) / (ROUNDS * calls);
      gains.push(gain);
      runs.push(Math.max(0, gain));
    }

    const machine = bench.fingerprint();
    const verdict = bench.judgeLimit({ limit: LIMIT_MS, runs, fingerprint: machine, loads, idle });
    const problems = fitness(machine, bench.references);
    const loaded = idle.flatMap((cores, k) => (cores === null || cores < 1000 ? [`run ${k + 1} left ${cores === null ? 'unread' : cores / 1000} cores idle`] : []));
    const told = `a tool.before with four handlers that reply at once, ms gained a call over the merge base ${base.sha.slice(0, 12)}: ${gains.map((g) => g.toFixed(5)).join(', ')} (judged as ${runs.map((r) => r.toFixed(5)).join(', ')}) against ${LIMIT_MS}; each run ${spans.map((s) => s.toFixed(0)).join(', ')} ms, cores idle over each ${idle.map((c) => (c === null ? 'unread' : (c / 1000).toFixed(2))).join(', ')}, planted one-minute loads ${loads.map((l) => `${l.start}/${l.end}`).join(', ')} on ${CORES} cores; on ${machine.model ?? 'an unread model'}: ${verdict.status}${verdict.reason ? ` (${verdict.reason})` : ''}`;
    console.log(told);

    expect(verdict.status, `FAIL ${told}`).not.toBe('FAIL');
    if (verdict.status === 'INCONCLUSIVE' && (problems.length || loaded.length)) {
      ctx.skip(`INCONCLUSIVE: ${[...problems, ...loaded].join('; ')}: ${told}`);
      return;
    }
    expect(verdict.status, `on a fit reference Mac with every run leaving a core or more idle, the judge must decide: ${told}`).toBe('PASS');
  },
  // deadline: two sides start, warm up and run five timed runs of a few seconds each; well under the lane's cap
  900_000);
});
