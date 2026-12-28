import { execFile, spawn, type ChildProcessWithoutNullStreams } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync } from 'node:fs';
import { createRequire, syncBuiltinESMExports } from 'node:module';
import { cpus, loadavg, tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { performance } from 'node:perf_hooks';
import { createInterface } from 'node:readline';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { afterAll, expect, type TestContext } from 'vitest';

export const REPO = fileURLToPath(new URL('../../../', import.meta.url));
export const PANELS = {
  form: fileURLToPath(new URL('./fixtures/panels/save-form', import.meta.url)),
  many: fileURLToPath(new URL('./fixtures/panels/many-nodes', import.meta.url)),
};
export const SAVE = { role: 'button', name: 'Save' };
export const RUNS = 5;
export const CORES = cpus().length;
export const PLANTED_LOAD = CORES + 7.25;

const kernel = createRequire(import.meta.url)('node:os') as { loadavg: () => number[] };
kernel.loadavg = () => [PLANTED_LOAD, PLANTED_LOAD, PLANTED_LOAD];
syncBuiltinESMExports();

export type Obj = Record<string, any>;
export interface Load { start: number; end: number }
export interface Machine { model: string | null; chip: string | null; memoryBytes: number | null; power: string | null; lowPowerMode: boolean | null; thermalState: string | null; macosBuild: string | null }
export interface Verdict { status: string; limit: number; runs: number[]; margin?: number; reason?: string }
interface Bench {
  judgeLimit: (o: { limit: number; runs: number[]; fingerprint: Machine; loads: Load[]; idle: (number | null)[] }) => Verdict;
  fingerprint: () => Machine;
  idleMark: () => unknown;
  idleSince: (mark: unknown) => number | null;
  parsePeakRss: (output: string, platform: string) => number;
  references: { name: string; model: string; chip: string; memoryBytes: number }[];
}

let benchLoaded: Promise<Bench> | undefined;
export const bench = (): Promise<Bench> => (benchLoaded ??= import(pathToFileURL(join(REPO, 'scripts', 'benchmark.mjs')).href) as Promise<Bench>);

const made: string[] = [];
const started: ChildProcessWithoutNullStreams[] = [];
export function tempDir(name: string): string {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), `dd124-${name}-`)));
  made.push(dir);
  return dir;
}
afterAll(() => {
  for (const child of started.splice(0)) if (child.exitCode === null && child.signalCode === null && child.pid) try { process.kill(child.pid, 'SIGKILL'); } catch { void 0; }
  for (const dir of made.splice(0)) rmSync(dir, { recursive: true, force: true });
});

export const blocked = (why: string): never => { throw Error(`BLOCKED: ${why}`); };

export function unfit(machine: Machine, references: Bench['references']): string[] {
  const why: string[] = [];
  if (!references.some((r) => r.model === machine.model && r.chip === machine.chip && r.memoryBytes === machine.memoryBytes)) why.push(`not a reference Mac: model ${machine.model}, chip ${machine.chip}, memory ${machine.memoryBytes}`);
  if (machine.power !== 'ac') why.push(`power is ${machine.power}, not mains`);
  if (machine.lowPowerMode !== false) why.push(`Low Power Mode is ${machine.lowPowerMode}, not off`);
  if (machine.thermalState !== 'nominal') why.push(`thermal state is ${machine.thermalState}, not nominal`);
  if (!machine.macosBuild) why.push('the macOS build is missing');
  return why;
}

export async function fitOrSkip(ctx: TestContext): Promise<{ b: Bench; machine: Machine }> {
  const b = await bench();
  const machine = b.fingerprint();
  const why = process.platform === 'darwin' ? unfit(machine, b.references) : [`${process.platform} is not macOS`];
  if (why.length) ctx.skip(`INCONCLUSIVE: off a fit reference Mac: ${why.join('; ')}`);
  if (!(loadavg()[0]! > CORES)) blocked(`the planted one-minute load didn't reach this process: loadavg() reads ${loadavg()[0]}, the cores ${CORES}`);
  return { b, machine };
}

let built: Promise<string> | undefined;
export function driveBin(): Promise<string> {
  built ??= new Promise((done, fail) => {
    const env = { ...process.env, CARGO_INCREMENTAL: '0', CARGO_PROFILE_DEV_DEBUG: '0' };
    // deadline: a cold build of deep-replica on a reference Mac takes minutes; an hour means it is stuck
    execFile('cargo', ['build', '--locked', '-q', '-p', 'deep-replica', '--bin', 'deep-drive'], { cwd: REPO, env, maxBuffer: 64 * 1024 * 1024, timeout: 3_600_000 }, (error, _out, stderr) => {
      if (error) return fail(Error(`BLOCKED: cargo build -p deep-replica --bin deep-drive failed: ${String(stderr).split('\n').filter((l) => /error/.test(l)).slice(0, 8).join('\n') || error.message}`));
      const target = process.env.CARGO_TARGET_DIR ? resolve(REPO, process.env.CARGO_TARGET_DIR) : join(REPO, 'target');
      const bin = join(tempDir('bin'), 'deep-drive');
      copyFileSync(join(target, 'debug', 'deep-drive'), bin);
      done(bin);
    });
  });
  return built;
}

function childEnv(home: string): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = {};
  for (const [key, value] of Object.entries(process.env)) if (!key.startsWith('DEEP_') && key !== 'NODE_OPTIONS') env[key] = value;
  env.HOME = home;
  return env;
}

export class Drive {
  private readonly waiting: ((line: Obj | undefined) => void)[] = [];
  private stderr = '';
  private readonly exited: Promise<void>;
  private constructor(private readonly child: ChildProcessWithoutNullStreams, readonly peakFile: string | null) {
    child.stderr.setEncoding('utf8').on('data', (d: string) => { this.stderr = (this.stderr + d).slice(-4000); });
    createInterface({ input: child.stdout }).on('line', (line) => {
      let value: Obj;
      try { value = JSON.parse(line) as Obj; } catch { value = { unparsed: line.slice(0, 300) }; }
      this.waiting.shift()?.(value);
    });
    child.stdin.on('error', () => undefined);
    this.exited = new Promise((done) => {
      const gone = (): void => { for (const wake of this.waiting.splice(0)) wake(undefined); done(); };
      child.once('exit', gone);
      child.once('error', gone);
    });
  }

  static async start(bin: string, o: { peak?: boolean } = {}): Promise<Drive> {
    const home = tempDir('home');
    const out = join(home, 'out');
    mkdirSync(out);
    const peakFile = o.peak ? join(home, 'time') : null;
    const [command, args] = peakFile ? ['/usr/bin/time', ['-l', '-o', peakFile, bin, '--out', out]] : [bin, ['--out', out]];
    const child = spawn(command as string, args as string[], { cwd: home, env: childEnv(home), stdio: ['pipe', 'pipe', 'pipe'] });
    started.push(child);
    const drive = new Drive(child, peakFile);
    const first = await drive.next('the ready line');
    if (first?.ready !== true) blocked(`deep-drive didn't say it was ready: ${JSON.stringify(first ?? null)} ${drive.stderr.slice(-600)}`);
    return drive;
  }

  private next(what: string): Promise<Obj | undefined> {
    return new Promise((done) => {
      // deadline: no deep-drive call here takes a minute; a silent replica is reported, not waited on for ever
      const timer = setTimeout(() => { const at = this.waiting.indexOf(wake); if (at >= 0) this.waiting.splice(at, 1); done({ silent: `no answer to ${what} in 60 s` }); }, 60_000);
      const wake = (line: Obj | undefined): void => { clearTimeout(timer); done(line); };
      this.waiting.push(wake);
    });
  }

  async call(line: Obj): Promise<{ reply: Obj; ms: number }> {
    const at = performance.now();
    const answer = this.next(String(line.call));
    this.child.stdin.write(`${JSON.stringify(line)}\n`);
    const reply = await answer;
    const ms = performance.now() - at;
    if (reply?.ok !== true) blocked(`deep-drive refused ${String(line.call)}: ${JSON.stringify(reply ?? null).slice(0, 500)} ${this.stderr.slice(-400)}`);
    return { reply: reply!, ms };
  }

  async launch(panel: string): Promise<{ replica: string; ms: number }> {
    const { reply, ms } = await this.call({ call: 'launch', launch: { from: 'fixture', panel, clock: 'virtual' } });
    if (typeof reply.replica !== 'string') blocked(`launch gave no replica handle: ${JSON.stringify(reply).slice(0, 400)}`);
    return { replica: reply.replica as string, ms };
  }

  async end(): Promise<number | null> {
    this.child.stdin.end();
    // deadline: a replica whose stdin ended exits at once; ten seconds means it hangs, and it is stopped by its PID
    const timer = setTimeout(() => { if (this.child.pid) try { process.kill(this.child.pid, 'SIGKILL'); } catch { void 0; } }, 10_000);
    await this.exited;
    clearTimeout(timer);
    if (!this.peakFile) return null;
    if (!existsSync(this.peakFile)) blocked(`/usr/bin/time wrote no report for deep-drive: ${this.stderr.slice(-400)}`);
    return (await bench()).parsePeakRss(readFileSync(this.peakFile, 'utf8'), process.platform);
  }
}

export const nodesIn = (node: Obj | undefined): number => (node ? 1 + (Array.isArray(node.children) ? node.children.reduce((sum: number, child: Obj) => sum + nodesIn(child), 0) : 0) : 0);

export interface Timed { runs: number[]; idle: (number | null)[]; loads: Load[] }

export async function fiveRuns(b: Bench, what: string, unit: string, run: () => Promise<number>): Promise<Timed> {
  const warm = await run();
  console.log(`${what}: warm-up reading ${warm.toFixed(2)} ${unit}`);
  const timed: Timed = { runs: [], idle: [], loads: [] };
  for (let k = 1; k <= RUNS; k++) {
    const start = loadavg()[0]!;
    const mark = b.idleMark();
    const reading = await run();
    const idle = b.idleSince(mark);
    const load = { start, end: loadavg()[0]! };
    timed.runs.push(reading);
    timed.idle.push(idle);
    timed.loads.push(load);
    console.log(`${what}: run ${k} reading ${reading.toFixed(2)} ${unit}, idle ${idle} thousandths of a core, loads ${JSON.stringify(load)}`);
  }
  return timed;
}

export function judge(ctx: TestContext, b: Bench, machine: Machine, what: string, limit: number, timed: Timed): void {
  const loaded = timed.idle.map((idle, k) => (idle === null || idle < 1000 ? `run ${k + 1} idle ${idle}` : '')).filter(Boolean);
  if (loaded.length) ctx.skip(`INCONCLUSIVE: ${what}: a run left under one core idle or its idle wasn't read (${loaded.join('; ')}); runs ${JSON.stringify(timed.runs)}`);
  const verdict = b.judgeLimit({ limit, runs: timed.runs, fingerprint: machine, loads: timed.loads, idle: timed.idle });
  console.log(`${what}: judgeLimit ${JSON.stringify(verdict)}`);
  if (verdict.status === 'BLOCKED') blocked(`${what}: ${verdict.reason}`);
  const said = verdict.status === 'FAIL'
    ? `FAIL ${what}: ${verdict.reason}; runs ${JSON.stringify(timed.runs)} against ${limit}`
    : `FAIL ${what}: judgeLimit read ${verdict.status} on a fit reference Mac with every run's idle at one core or more, beside a planted load of ${PLANTED_LOAD} on ${CORES} cores: ${verdict.reason ?? ''}`;
  expect(verdict.status, said).toBe('PASS');
}
