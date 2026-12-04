import { existsSync, mkdirSync, mkdtempSync, realpathSync, rmSync } from 'node:fs';
import { createRequire, syncBuiltinESMExports } from 'node:module';
import { cpus, tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, expect, test, type TestContext } from 'vitest';
import { openAsks } from '../../../packages/asks/src/index.ts';
import { openRecord } from '../../../packages/record/src/index.ts';
import { HELPER, checkHost, openSupervisor, type StartSpec, type Supervisor } from '../../../packages/supervisor/src/index.ts';

const ID = '#236.d19f1cac';
const REPO = fileURLToPath(new URL('../../../', import.meta.url));
const LIMIT_MS = 300;
const RUNS = 5;
const PAIRS = 8;
const WARM_PAIRS = 3;

interface Load { start: number; end: number }
interface Judged { status: 'PASS' | 'FAIL' | 'INCONCLUSIVE' | 'BLOCKED'; reason?: string; margin?: number }
interface Mark { at: number; ticks: unknown }
interface Benchmark {
  fingerprint(): Record<string, unknown>;
  idleMark(): Mark;
  idleSince(mark: Mark): number | null;
  judgeLimit(input: { limit: number; runs: number[]; fingerprint: Record<string, unknown>; loads: Load[]; idle: (number | null)[] }): Judged;
}
const benchmark = (): Promise<Benchmark> => import(join(REPO, 'scripts/benchmark.mjs')) as Promise<Benchmark>;

const kernel = createRequire(import.meta.url)('node:os') as { loadavg: () => number[] };
function plantLoad(value: number): () => void {
  const real = kernel.loadavg;
  kernel.loadavg = () => [value, value, value];
  syncBuiltinESMExports();
  return () => {
    kernel.loadavg = real;
    syncBuiltinESMExports();
  };
}
const oneMinuteLoad = (): number => kernel.loadavg()[0]!;

const dirs: string[] = [];
afterAll(() => { for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true }); });

const NODE = realpathSync(process.execPath);
const NODE_INSTALL = dirname(dirname(NODE));
const CHECK = ['/bin/sh', '-c', `exec '${NODE}' -e 0`];

interface Ran { ms: number; code: number | null; stderr: string }
let count = 0;
async function runCheck(sup: Supervisor, dir: string, sandboxed: boolean, argv: string[]): Promise<Ran> {
  count += 1;
  const run = `run:C${String(count).padStart(5, '0')}${sandboxed ? 'S' : 'O'}`;
  const checkout = join(dir, run.slice(4));
  const temp = join(checkout, '.tmp');
  mkdirSync(temp, { recursive: true });
  const err: Buffer[] = [];
  const spec: StartSpec = {
    run, argv, cwd: checkout, inherit: false,
    env: { PATH: '/usr/bin:/bin', HOME: checkout, TMPDIR: temp, NO_COLOR: '1', DO_NOT_TRACK: '1' },
    grant: { read: [NODE_INSTALL], write: [checkout, temp] },
    output: { stdout: () => undefined, stderr: (chunk) => { err.push(chunk); } },
    ...(sandboxed ? {} : { own_sandbox: true }),
  };
  const started = performance.now();
  const scope = checkHost(sup);
  const begun = await scope.host.start(spec);
  if (begun.status !== 'started') throw Error(`FAIL ${run} did not start: ${JSON.stringify(begun)}`);
  const exit = await scope.host.wait(run);
  await scope.close();
  return { ms: performance.now() - started, code: exit.code, stderr: Buffer.concat(err).toString('utf8').slice(0, 500) };
}

const mean = (xs: readonly number[]): number => xs.reduce((sum, x) => sum + x, 0) / xs.length;
const fixed = (xs: readonly number[]): string => `[${xs.map((x) => x.toFixed(1)).join(', ')}]`;

test(`${ID} sandbox setup adds under ${LIMIT_MS} ms per check, on the reference Mac in the local preflight`, async (ctx: TestContext) => {
  if (process.platform !== 'darwin') {
    ctx.skip(`INCONCLUSIVE: the budget is judged on the reference Mac, with Seatbelt; this machine is ${process.platform}`);
    return;
  }
  if (!existsSync(HELPER)) throw Error(`BLOCKED: the supervisor's helper ${HELPER} is not built; run npm run build --workspaces first`);
  const { fingerprint, idleMark, idleSince, judgeLimit } = await benchmark();

  const dir = realpathSync(mkdtempSync(join(tmpdir(), 'sb236-')));
  dirs.push(dir);
  const record = await openRecord({ path: join(dir, 'ledger.db'), now: Date.now });
  const asks = await openAsks({ record, now: Date.now, deliver: () => undefined });
  const sup = await openSupervisor({ record, asks, now: Date.now, settings: { asks: { unblock: { deadline_ms: 86_400_000 } } } });
  let unplant: (() => void) | undefined;
  try {
    mkdirSync(join(dir, 'outside'));
    const outside = join(dir, 'outside', 'written');
    const write = ['/bin/sh', '-c', 'echo x > "$0"', outside];
    const confined = await runCheck(sup, dir, true, write);
    expect(existsSync(outside), `FAIL the timed checks run in the sandbox: a sandboxed check wrote ${outside}, outside its grant (exit ${confined.code})`).toBe(false);
    const free = await runCheck(sup, dir, false, write);
    expect(existsSync(outside), `FAIL the checks timed without the sandbox run outside it: a check in its own sandbox could not write ${outside} (exit ${free.code}, ${free.stderr})`).toBe(true);
    rmSync(outside);

    const pair = async (sandboxFirst: boolean): Promise<{ sandboxed: Ran; own: Ran }> => {
      const first = await runCheck(sup, dir, sandboxFirst, CHECK);
      const second = await runCheck(sup, dir, !sandboxFirst, CHECK);
      const [sandboxed, own] = sandboxFirst ? [first, second] : [second, first];
      expect(sandboxed.code, `FAIL a sandboxed check of ${CHECK.join(' ')} exited ${sandboxed.code}: ${sandboxed.stderr}`).toBe(0);
      expect(own.code, `FAIL a check of ${CHECK.join(' ')} without the sandbox exited ${own.code}: ${own.stderr}`).toBe(0);
      return { sandboxed, own };
    };
    for (let i = 0; i < WARM_PAIRS; i++) await pair(i % 2 === 0);

    const cores = cpus().length;
    const planted = cores * 4;
    unplant = plantLoad(planted);
    const runs: number[] = [];
    const loads: Load[] = [];
    const idle: (number | null)[] = [];
    for (let r = 0; r < RUNS; r++) {
      const start = oneMinuteLoad();
      const mark = idleMark();
      const sandboxed: number[] = [];
      const own: number[] = [];
      for (let p = 0; p < PAIRS; p++) {
        const ran = await pair((p + r) % 2 === 0);
        sandboxed.push(ran.sandboxed.ms);
        own.push(ran.own.ms);
      }
      idle.push(idleSince(mark));
      loads.push({ start, end: oneMinuteLoad() });
      runs.push(Math.max(0, mean(sandboxed) - mean(own)));
      console.log(`${ID} run ${r + 1}: sandboxed checks ${fixed(sandboxed)} ms, without the sandbox ${fixed(own)} ms; adds ${runs[r]!.toFixed(1)} ms per check; cores idle ${idle[r] === null ? 'unread' : (idle[r]! / 1000).toFixed(2)}; load ${start} to ${loads[r]!.end} (planted)`);
    }

    const machine = fingerprint();
    const fit = judgeLimit({ limit: 1, runs: [0, 0, 0, 0, 0], fingerprint: machine, loads: Array.from({ length: RUNS }, () => ({ start: 0, end: 0 })), idle: Array.from({ length: RUNS }, () => 1000) }).status === 'PASS';
    const judged = judgeLimit({ limit: LIMIT_MS, runs, fingerprint: machine, loads, idle });
    const shown = `adds per check ${fixed(runs)} ms; idle ${JSON.stringify(idle)}; loads planted at ${planted} on ${cores} cores; ${String(machine.model)}, power ${String(machine.power)}, Low Power Mode ${String(machine.lowPowerMode)}, thermal ${String(machine.thermalState)}`;
    console.log(`${ID} ${judged.status}${judged.reason ? ` (${judged.reason})` : ''}; ${shown}`);
    if (judged.status === 'BLOCKED') throw Error(`BLOCKED ${judged.reason ?? ''}`);
    if (judged.status === 'INCONCLUSIVE') {
      const unloaded = idle.every((v) => v !== null && v >= 1000);
      if (fit && unloaded) expect.fail(`the judge read the load: INCONCLUSIVE on a fit reference Mac with every run's idle at or above one core, beside a one-minute load planted at ${planted} on ${cores} cores: ${judged.reason ?? ''}; ${shown}`);
      ctx.skip(`INCONCLUSIVE ${judged.reason ?? ''}; ${shown}`);
      return;
    }
    expect(judged.status, `FAIL sandbox setup adds over ${LIMIT_MS} ms per check in all five runs, by more than the ${((judged.margin ?? 0) * 100).toFixed(1)}% margin: ${shown}`).not.toBe('FAIL');
    expect(judged.status).toBe('PASS');
  } finally {
    unplant?.();
    await sup.close();
    await record.close();
  }
}, 600_000); // deadline: a supervisor's open, two probe checks and 86 node checks, half of them sandboxed
