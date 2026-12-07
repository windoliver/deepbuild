import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { createRequire, syncBuiltinESMExports } from 'node:module';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { afterAll, beforeAll, expect, it } from 'vitest';

type JsonValue = null | boolean | number | string | JsonValue[] | { [key: string]: JsonValue };
type JsonObject = { [key: string]: JsonValue };

interface Mark { at: number; ticks: unknown }
interface Load { start: number; end: number }
interface Verdict { status: string; reason?: string; runs?: number[]; margin?: number }
interface Benchmark {
  fingerprint: () => Record<string, unknown>;
  idleMark: () => Mark;
  idleSince: (mark: Mark) => number | null;
  judgeLimit: (input: { limit: number; runs: number[]; fingerprint: Record<string, unknown>; loads: Load[]; idle: Array<number | null> }) => Verdict;
}

const REPO = fileURLToPath(new URL('../../../', import.meta.url));
const TARGET = process.env['CARGO_TARGET_DIR'] ? resolve(REPO, process.env['CARGO_TARGET_DIR']) : join(REPO, 'target');
const BIN = join(TARGET, 'release', 'deep-show');
const RUST_BINS = ['/opt/homebrew/opt/rustup/bin', join(process.env['HOME'] ?? '/', '.cargo', 'bin')].filter((dir) => existsSync(dir));
const MIB = 1024 * 1024;

const kernel = createRequire(import.meta.url)('node:os') as { loadavg: () => number[]; cpus: () => unknown[]; availableParallelism: () => number };
const CORES = Math.max(kernel.cpus().length, kernel.availableParallelism());
const PINNED_LOAD = CORES + 100;
kernel.loadavg = () => [PINNED_LOAD, PINNED_LOAD, PINNED_LOAD];
syncBuiltinESMExports();
const bench = (await import(pathToFileURL(join(REPO, 'scripts/benchmark.mjs')).href)) as Benchmark;

const LIMIT = 0.4;
const RUNS = 5;
const WORLDS = ['w1', 'w2', 'w3', 'w4'];
const BODIES = 200;
const SHORT = 100;
const FIRST_SPAN = 1_000;
const MOST_SPAN = 3_000;
const ONE_THREAD_TARGET_MS = 2_000;
const BUILD_LIMIT_MS = 10 * 60_000;
const TEST_LIMIT_MS = 5 * 60_000;
const PROCESS_LIMIT_MS = 120_000;

const SESSION = 'sess-3821-worlds';
const DOC = '01JB3821W0R1DS000000000001';
const SESSIONS: JsonObject = { [SESSION]: { thread: 'thread-3821', name: 'Test agent: four worlds', process: { pid: 4382, start: 1_000 } } };
const PROCESSES: JsonObject[] = [{ pid: 1, ppid: 0, start: 0 }, { pid: 4382, ppid: 1, start: 1_000 }];

function world(seed: number): JsonObject {
  const bodies: JsonObject = { floor: { kind: 'static', shapes: [{ shape: 'floor', contact_material: 'm' }], pose: { pos: [0, -0.5, 0] } } };
  for (let n = 0; n < BODIES - 1; n++) {
    const column = n % 50;
    const level = Math.floor(n / 50);
    bodies[`cube_${String(n).padStart(3, '0')}`] = {
      kind: 'dynamic',
      shapes: [{ shape: 'cube', contact_material: 'm' }],
      pose: { pos: [((column % 10) - 4.5) * 0.75, 0.25 + level * 0.5, (Math.floor(column / 10) - 2) * 0.75] },
      sleep: false,
    };
  }
  return {
    kind: 'physics.world@1', dimensions: 3, step_rate: 60, substeps: 4, gravity: [0, -9.81, 0], seed, mode: 'dynamic',
    capacity: { bodies: 256, shapes: 256, joints: 0, contacts: 4096, particles: 0 },
    contact_materials: { m: { friction: 0.5, restitution: 0, density: 1000 } },
    shapes: { floor: { kind: 'box', half: [20, 0.5, 20] }, cube: { kind: 'box', half: [0.25, 0.25, 0.25] } },
    bodies,
  };
}

const DOCUMENT: JsonObject = {
  format: 1, profile: 'scene', title: 'Four worlds', description: 'Four worlds of 200 bodies each with no read between them: a #3821 acceptance fixture.',
  size: [640, 360], camera: 'cam', seed: 3821, transport: { span: '60s', frame_rate: [60, 1] },
  requires: { modules: { scene3d: '^1', physics: '^1' } },
  worlds: Object.fromEntries(WORLDS.map((id, k) => [id, world(3821 + k)])),
  items: { cam: { id: 'cam', name: 'cam', order: 'a000', kind: 'camera@1', params: { projection: 'perspective', position: [0, 8, 20], target: [0, 0, 0], fov: 45 } } },
};

const isObject = (v: JsonValue | undefined): v is JsonObject => typeof v === 'object' && v !== null && !Array.isArray(v);
const brief = (v: unknown, n = 1500): string => (JSON.stringify(v) ?? 'undefined').slice(0, n);

let built = 'BLOCKED: the release deep-show was not built';
let evidence = '';

beforeAll(() => {
  evidence = mkdtempSync(join(tmpdir(), 'deep-3821-evidence-'));
  const args = ['build', '--locked', '--release', '-p', 'deep-show', '--bin', 'deep-show'];
  const env: NodeJS.ProcessEnv = { ...process.env, RUSTC_WRAPPER: '', ...(RUST_BINS.length ? { PATH: `${RUST_BINS.join(':')}:${process.env['PATH'] ?? ''}` } : {}) };
  const r = spawnSync('cargo', args, {
    cwd: REPO, encoding: 'utf8', maxBuffer: 64 * MIB, env, killSignal: 'SIGKILL',
    // deadline: a release build that never ends fails the file as BLOCKED instead of hanging the lane
    timeout: BUILD_LIMIT_MS,
  });
  if (r.error) built = `BLOCKED: cargo ${args.join(' ')} could not run or did not finish: ${r.error.message}`;
  else if (r.status !== 0) built = `BLOCKED: cargo ${args.join(' ')} exited ${r.status}: ${(r.stderr ?? '').slice(-3000)}`;
  else built = existsSync(BIN) ? '' : `BLOCKED: cargo built no ${BIN}`;
// deadline: the build's own bound plus a minute, so a hung build fails the file instead of hanging the lane
}, BUILD_LIMIT_MS + 60_000);

afterAll(() => {
  if (evidence) rmSync(evidence, { recursive: true, force: true });
});

interface Stepped { ms: number; last: string }

function stepped(threads: number, steps: number): Stepped {
  const scenario = {
    evidence, threads, sessions: SESSIONS, processes: PROCESSES, panels: { p1: { rect: [0, 0, 640, 360] } }, docs: { [DOC]: { panel: 'p1' } },
    calls: [{ call: 'deep_show', session: SESSION, doc: DOC, document: DOCUMENT, include: ['issues'] }, { call: 'steps', doc: DOC, steps }],
  };
  const input = `${JSON.stringify(scenario)}\n`;
  const what = `deep-show run at ${threads} thread(s), ${steps} steps`;
  const started = performance.now();
  const r = spawnSync(BIN, ['run'], {
    cwd: REPO, input, encoding: 'utf8', maxBuffer: 1024 * MIB, killSignal: 'SIGKILL',
    // deadline: a run that never answers fails the test instead of hanging it
    timeout: PROCESS_LIMIT_MS,
  });
  const ms = performance.now() - started;
  expect(r.error?.message ?? '', `${what} runs and finishes`).toBe('');
  expect(r.status, `${what} exits 0; stderr: ${(r.stderr ?? '').slice(-1500)}`).toBe(0);
  const lines = (r.stdout ?? '').split('\n').filter((line) => line !== '');
  expect(lines.length, `${what}: one answer line`).toBe(1);
  const answer = JSON.parse(lines[0]!) as JsonValue;
  expect(isObject(answer) && answer['ok'] === true, `${what} takes the scenario: ${brief(answer)}`).toBe(true);
  const replies = isObject(answer) && Array.isArray(answer['replies']) ? answer['replies'] : [];
  expect(replies.length, `${what}: one reply per call`).toBe(2);
  const shown = replies[0];
  expect(isObject(shown) ? shown['outcome'] : shown, `${what}: the four-world piece is presented: ${brief(shown)}`).toBe('presented');
  const reply = replies[1];
  expect(isObject(reply) ? [reply['ok'], reply['threads'], reply['steps']] : reply, `${what}: the steps call steps the piece on the pool it was given: ${brief(reply)}`).toEqual([true, threads, steps]);
  const full = isObject(reply) && Array.isArray(reply['full_state']) ? reply['full_state'] : [];
  expect(full.length, `${what}: one full-state hash before the first step and one after each`).toBe(steps + 1);
  const last = full[full.length - 1];
  expect(typeof last, `${what}: the last full-state hash is a string`).toBe('string');
  return { ms, last: last as string };
}

function ratio(span: number, order: readonly number[]): number {
  const at = new Map<number, { short: Stepped; long: Stepped }>();
  for (const threads of order) at.set(threads, { short: stepped(threads, SHORT), long: stepped(threads, SHORT + span) });
  const one = at.get(1)!;
  const four = at.get(4)!;
  expect(four.long.last, `the piece stepped ${SHORT + span} times on 4 threads ends in the full state it ends in on 1 thread`).toBe(one.long.last);
  return (four.long.ms - four.short.ms) / (one.long.ms - one.short.ms);
}

function spanFor(): number {
  const short = stepped(1, SHORT);
  const long = stepped(1, SHORT + FIRST_SPAN);
  const perStep = (long.ms - short.ms) / FIRST_SPAN;
  const wanted = perStep > 0 ? Math.ceil(ONE_THREAD_TARGET_MS / perStep / 100) * 100 : MOST_SPAN;
  return Math.min(MOST_SPAN, Math.max(FIRST_SPAN, wanted));
}

it("#3821.a9e4dabc on a reference Mac the four-world fixture's step wall time at 4 threads is at most 0.4 of its time at 1 thread, five runs after a warm-up judged by judgeLimit on each run's idle cores with the one-minute load pinned above the cores", (ctx) => {
  expect(built, 'the release deep-show builds').toBe('');
  expect(kernel.loadavg()[0], 'the one-minute load the judge reads is pinned above the cores').toBeGreaterThan(CORES);
  const span = spanFor();
  ratio(span, [1, 4]);
  const runs: number[] = [];
  const loads: Load[] = [];
  const idle: Array<number | null> = [];
  for (let k = 0; k < RUNS; k++) {
    const start = kernel.loadavg()[0]!;
    const mark = bench.idleMark();
    runs.push(ratio(span, k % 2 ? [4, 1] : [1, 4]));
    idle.push(bench.idleSince(mark));
    loads.push({ start, end: kernel.loadavg()[0]! });
  }
  const machine = bench.fingerprint();
  const verdict = bench.judgeLimit({ limit: LIMIT, runs, fingerprint: machine, loads, idle });
  const reading = `step time at 4 threads over 1 thread, ${span} steps a run: five runs ${runs.map((r) => r.toFixed(4)).join(', ')} against ${LIMIT}, cores idle over each ${idle.map((i) => (i === null ? 'unread' : (i / 1000).toFixed(2))).join(', ')}, one-minute loads ${loads.map(({ start, end }) => `${start}-${end}`).join(', ')}: ${verdict.status}${verdict.reason ? ` (${verdict.reason})` : ''}`;
  console.log(reading);
  const coresSpare = idle.every((i) => i !== null && i >= 1000);
  const fit = bench.judgeLimit({ limit: 1, runs: [0, 0, 0, 0, 0], fingerprint: machine, loads: runs.map(() => ({ start: 0, end: 0 })), idle });
  if (verdict.status === 'INCONCLUSIVE' && !(fit.status === 'PASS' && coresSpare)) {
    ctx.skip(`INCONCLUSIVE: not a fit reference Mac with a core or more idle over every run: ${fit.reason ?? `the machine is fit, the idle cores read ${brief(idle)}`}; ${reading}`);
  }
  expect(verdict.status, `the five runs are judged on their idle cores, never on the pinned load: ${reading}`).toBe('PASS');
// deadline: the warm-up and five runs of four deep-show processes each, bounded so a hung run fails the test
}, TEST_LIMIT_MS);
