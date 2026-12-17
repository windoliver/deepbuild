import { spawn, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { accessSync, constants, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { availableParallelism, loadavg, tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';

export type Json = null | boolean | number | string | Json[] | { [key: string]: Json };
export type JsonObject = { [key: string]: Json };
export type Verdict = 'one_instance' | 'worker_buffers';
export type BudgetClass = 'figure' | 'showpiece';

const HERE = dirname(fileURLToPath(import.meta.url));
export const REPO = join(HERE, '..', '..', '..');

export const LOGIC_THREADS = '#5727.6d86ce02';
export const FIGURE_COST = '#5727.ee2b9092';

const AGENTS = 8000;
const BLOCKS = 8;
const FLICKS_PER_SECOND = 705_600_000;
const FLICKS_PER_STEP = FLICKS_PER_SECOND / 60;
export const CANVAS_STEPS = [60, 120, 240];
export const REPLAYED_STEPS = 300;
const LOGIC_THREAD_SECONDS = 0.01;
const LINEAR_MEMORY = /^(?!.*malloc).*\[\s*4096K\s.*\brw-\//i;
const DOC = '01JB5727000000000000000001';
const SESSION = 'sess-5727';
const RUN_LIMIT_MS = 8 * 60_000;

export const blocked = (why: string): never => { throw Error(`BLOCKED: ${why}; this is not a pass`); };
export const inconclusive = (why: string): never => { throw Error(`INCONCLUSIVE: ${why}; this is not a pass`); };
const invalid = (why: string): never => { throw Error(`INVALID: ${why}; this is not a pass`); };
const brief = (v: unknown): string => JSON.stringify(v).slice(0, 800);
const sha256 = (bytes: string | Buffer): string => createHash('sha256').update(bytes).digest('hex');

interface Program { sha: string; bytes: Buffer }
function crowd(): Program {
  const held = (JSON.parse(readFileSync(join(HERE, 'programs.json'), 'utf8')) as { crowd: { wat_sha256: string; wasm_base64: string } }).crowd;
  if (held.wat_sha256 !== sha256(readFileSync(join(HERE, 'crowd.wat'), 'utf8'))) invalid('programs.json holds no bytes assembled from crowd.wat as it stands; run node tests/acceptance/5727/assemble.mjs');
  const bytes = Buffer.from(held.wasm_base64, 'base64');
  return { sha: sha256(bytes), bytes };
}
const crowdParams = (program: Program): JsonObject => ({
  program: program.sha,
  writes: { pos: { type: 'vec2', count: AGENTS } },
  budget: { fuel: 1_500_000, memory: 4 },
  parallel: { blocks: BLOCKS, out: [{ at: 'agents_at', stride: 16000 }], scratch: [{ at: 'scratch_at', bytes: 16384 }], fuel: 1_000_000 },
});

export function presentedDocument(budgetClass: BudgetClass): JsonObject {
  return {
    format: 1, profile: 'board', seed: 5727, title: 'Crowd', description: 'A crowd that steps in blocks.', size: [64, 36],
    transport: { span: '1/10s', frame_rate: [60, 1] }, controls: {}, budget: { class: budgetClass },
    items: { crowd: { id: 'crowd', kind: 'logic@1', name: 'Crowd', order: 'a1', params: { step_rate: 60, ...crowdParams(crowd()) } } },
  };
}

const RUSTUP_BIN = '/opt/homebrew/opt/rustup/bin';
function cargoEnv(): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = {
    ...process.env,
    CARGO_INCREMENTAL: process.env['CARGO_INCREMENTAL'] ?? '0',
    CARGO_PROFILE_DEV_DEBUG: process.env['CARGO_PROFILE_DEV_DEBUG'] ?? '0',
    ...(existsSync(RUSTUP_BIN) ? { PATH: `${RUSTUP_BIN}:${process.env['PATH'] ?? ''}` } : {}),
  };
  delete env['CARGO_TARGET_DIR'];
  return env;
}
const built = new Map<string, string>();
function cargoBuilt(profile: 'debug' | 'release', name: 'deep-show' | 'deep-logic'): string {
  const held = built.get(`${profile}/${name}`);
  if (held) return held;
  const args = ['build', '--locked', ...(profile === 'release' ? ['--release'] : []), '-p', name, '--bin', name];
  const run = spawnSync('cargo', args, { cwd: REPO, env: cargoEnv(), encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  if (run.error || run.status !== 0) blocked(`cargo ${args.join(' ')} failed: ${run.error?.message ?? run.stderr.slice(-3000)}`);
  const bin = join(REPO, 'target', profile, name);
  try { accessSync(bin, constants.X_OK); } catch { blocked(`no ${name} at target/${profile} after its build`); }
  built.set(`${profile}/${name}`, bin);
  return bin;
}
const suppliedBinDir = process.env['DEEP_BIN_DIR'];
export const debugShow = (): string => (suppliedBinDir === undefined ? cargoBuilt('debug', 'deep-show') : join(resolve(suppliedBinDir), 'deep-show'));
export const releaseLogic = (): string => cargoBuilt('release', 'deep-logic');

const seconds = (clock: string): number => clock.split(':').reduce((sum, part) => sum * 60 + Number(part), 0);
function threadSeconds(pid: number): number[] {
  const ps = spawnSync('ps', ['-M', '-p', String(pid)], { encoding: 'utf8' });
  const clocks = [...ps.stdout.matchAll(/(\d+:\d+\.\d+)\s+(\d+:\d+\.\d+)/g)];
  if (clocks.length === 0) blocked(`ps -M read no thread of deep-show: ${ps.stderr}`);
  return clocks.map(([, system, user]) => seconds(system!) + seconds(user!));
}
function linearMemories(pid: number): number {
  const map = spawnSync('vmmap', ['-w', String(pid)], { encoding: 'utf8', maxBuffer: 256 * 1024 * 1024 });
  const found = map.stdout.split('\n').filter((region) => LINEAR_MEMORY.test(region)).length;
  if (found === 0) blocked(`vmmap read no 4 MiB linear memory of deep-show: ${map.stderr.slice(0, 500)}`);
  return found;
}

interface Show { ask(calls: JsonObject[]): Promise<JsonObject[]>; threadSeconds(): number[]; linearMemories(): number }
async function showing<T>(verdict: Verdict, budgetClass: BudgetClass, use: (show: Show) => Promise<T>): Promise<T> {
  const program = crowd();
  const evidence = mkdtempSync(join(tmpdir(), 'deep-5727-evidence-'));
  mkdirSync(join(evidence, program.sha.slice(0, 2)));
  writeFileSync(join(evidence, program.sha.slice(0, 2), program.sha.slice(2)), program.bytes);
  const what = `deep-show run --verdict ${verdict}`;
  const child = spawn(debugShow(), ['run', '--verdict', verdict], { cwd: REPO, stdio: ['pipe', 'pipe', 'ignore'], timeout: RUN_LIMIT_MS, killSignal: 'SIGKILL' });
  const ended = new Promise<never>((_, refuse) => {
    child.on('error', (error) => refuse(Error(`BLOCKED: ${what} couldn't run: ${error.message}; this is not a pass`)));
    child.on('close', (code, signal) => refuse(Error(signal === 'SIGKILL'
      ? `INCONCLUSIVE: ${what} didn't answer within ${RUN_LIMIT_MS / 60_000} minutes and was stopped; this is not a pass`
      : `${what} ended with ${code ?? signal} before it answered`)));
  });
  ended.catch(() => undefined);
  const lines = createInterface({ input: child.stdout })[Symbol.asyncIterator]();
  try {
    return await use({
      async ask(calls) {
        const present = { call: 'deep_show', session: SESSION, doc: DOC, document: presentedDocument(budgetClass) };
        child.stdin.write(`${JSON.stringify({
          evidence,
          sessions: { [SESSION]: { thread: 'thread-5727', name: 'crowd', process: { pid: 4100, start: 1000 } } },
          processes: [{ pid: 1, ppid: 0, start: 0 }],
          panels: { p1: { rect: [0, 0, 800, 600] } },
          docs: { [DOC]: { panel: 'p1' } },
          calls: [present, ...calls],
        })}\n`);
        const { value } = await Promise.race([lines.next(), ended]);
        const replies = (JSON.parse(String(value)) as { replies?: JsonObject[] }).replies;
        if (replies?.length !== calls.length + 1 || replies[0]!['outcome'] !== 'presented') throw Error(`${what} presents the ${budgetClass} and answers each call: ${String(value).slice(0, 1500)}`);
        return replies.slice(1);
      },
      threadSeconds: () => threadSeconds(child.pid!),
      linearMemories: () => linearMemories(child.pid!),
    });
  } finally {
    child.stdin.end();
    await ended.catch(() => undefined);
    rmSync(evidence, { recursive: true, force: true });
  }
}

const logicThreads = (cpu: number[]): number => cpu.filter((spent) => spent >= LOGIC_THREAD_SECONDS).length;
export interface Threads { threads: number; threadCpu: number[] }
const canvasCall = (step: number): JsonObject => ({ call: 'eval', doc: DOC, t: step * FLICKS_PER_STEP, carried: true });
const replayCall = (steps: number): JsonObject => ({ call: 'logic', doc: DOC, steps });

export interface CanvasRun extends Threads { hashes: Json[]; memories: number }
export const canvasRun = (verdict: Verdict, budgetClass: BudgetClass): Promise<CanvasRun> => showing(verdict, budgetClass, async (show) => {
  const frames = await show.ask(CANVAS_STEPS.map(canvasCall));
  const threadCpu = show.threadSeconds();
  const logicState = (frame: JsonObject): Json => (frame['carried'] as JsonObject[]).find((row) => row['owner'] === 'logic')?.['hash'] ?? null;
  return { threads: logicThreads(threadCpu), threadCpu, hashes: frames.map(logicState), memories: show.linearMemories() };
});

export interface ReplayRun extends Threads { hashes: Json[] }
export const replayRun = (verdict: Verdict, budgetClass: BudgetClass, knobs: JsonObject = {}): Promise<ReplayRun> => showing(verdict, budgetClass, async (show) => {
  const [replay] = await show.ask([{ ...replayCall(REPLAYED_STEPS), ...knobs }]);
  const threadCpu = show.threadSeconds();
  const hashes = (replay!['steps'] as JsonObject[]).map((step) => (step['hash'] as JsonObject)['crowd'] ?? null);
  return { threads: logicThreads(threadCpu), threadCpu, hashes };
});

export function threadProblems(ran: Threads, wanted: number, what: string): string[] {
  return ran.threads === wanted ? [] : [`${what} ran its blocks on ${ran.threads} logic threads, not ${wanted}: each thread of the process used ${ran.threadCpu.map((s) => s.toFixed(2)).join(', ')} s of CPU`];
}

const WARM_UP = 60;
const TIMED = 600;
const REFERENCE_MACS = ['Mac15,7', 'Mac15,12', 'Mac17,10'];
export interface Spread { p50: number; p95: number }
export interface Cost {
  host: { model: string | null; power: string | null; lowPowerMode: boolean | null; thermalState: string | null; cores: number };
  load_1m: { start: number; end: number };
  one_instance: Spread;
  worker_buffers: Spread;
}
function figureStepMs(verdict: Verdict): Spread {
  const program = crowd();
  const piece = { seed: 5727, class: 'figure', assets: { [program.sha]: program.bytes.toString('base64') }, items: { crowd: { kind: 'logic@1', params: crowdParams(program) } } };
  const call = { call: 'bake', piece, track: [], steps: WARM_UP + TIMED, arrays: [] };
  const ran = spawnSync(releaseLogic(), ['--verdict', verdict], { cwd: REPO, input: `${JSON.stringify(call)}\n`, encoding: 'utf8', maxBuffer: 1024 * 1024 * 1024, timeout: RUN_LIMIT_MS, killSignal: 'SIGKILL' });
  if ((ran.error as NodeJS.ErrnoException | undefined)?.code === 'ETIMEDOUT') inconclusive(`deep-logic --verdict ${verdict} didn't answer within ${RUN_LIMIT_MS / 60_000} minutes and was stopped`);
  if (ran.error || ran.status !== 0) blocked(`deep-logic --verdict ${verdict} couldn't run: ${ran.error?.message ?? ran.stderr.slice(-1500)}`);
  const reply = JSON.parse(ran.stdout) as JsonObject;
  const host = reply['host'] as JsonObject | undefined;
  if (reply['ok'] !== true || (reply['traps'] as Json[]).length > 0 || host?.['form'] !== verdict || host['threads'] !== 1) throw Error(`a figure bakes the crowd in ${verdict} on 1 thread with no trap: ${brief({ ...reply, steps: null })}`);
  const walls = (reply['steps'] as JsonObject[]).slice(WARM_UP).map((step) => Number(((step['items'] as JsonObject)['crowd'] as JsonObject)['wall_ns']) / 1e6).sort((a, b) => a - b);
  if (walls.length !== TIMED || !walls.every((ms) => ms > 0)) throw Error(`${TIMED} timed steps in ${verdict} each hold their wall_ns, got ${walls.length}`);
  const at = (p: number): number => walls[Math.ceil(p * TIMED) - 1]!;
  return { p50: at(0.5), p95: at(0.95) };
}
export async function figureCost(): Promise<Cost> {
  const { fingerprint } = (await import(join(REPO, 'scripts', 'benchmark.mjs'))) as { fingerprint: () => Omit<Cost['host'], 'cores'> };
  releaseLogic();
  const start = loadavg()[0]!;
  const [one_instance, worker_buffers] = [figureStepMs('one_instance'), figureStepMs('worker_buffers')];
  const end = loadavg()[0]!;
  const { model, power, lowPowerMode, thermalState } = fingerprint();
  return { host: { model, power, lowPowerMode, thermalState, cores: availableParallelism() }, load_1m: { start, end }, one_instance, worker_buffers };
}
export function costProblems({ host, load_1m, one_instance: one, worker_buffers: workers }: Cost): string[] {
  const slower = (['p50', 'p95'] as const).filter((p) => workers[p] > one[p])
    .map((p) => `a figure's step took ${workers[p]} ms at ${p} in worker_buffers on one thread and ${one[p]} ms in one_instance`);
  const off = [
    ...(REFERENCE_MACS.includes(host.model ?? '') ? [] : [`model ${host.model} is none of ${REFERENCE_MACS.join(', ')}`]),
    ...(host.power === 'ac' ? [] : [`power is ${host.power}`]),
    ...(host.lowPowerMode === false ? [] : [`Low Power Mode is ${host.lowPowerMode}`]),
    ...(host.thermalState === 'nominal' ? [] : [`thermal state is ${host.thermalState}`]),
    ...([load_1m.start, load_1m.end].every((load) => load <= host.cores) ? [] : [`1-minute load ${load_1m.start.toFixed(1)} to ${load_1m.end.toFixed(1)} on ${host.cores} cores`]),
  ];
  if (off.length > 0) inconclusive(`read off a reference Mac at rest (${off.join('; ')}): ${JSON.stringify({ one_instance: one, worker_buffers: workers })}`);
  return slower;
}
