import { execFileSync, spawn, spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire, syncBuiltinESMExports } from 'node:module';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it, type TestContext } from 'vitest';

const os = createRequire(import.meta.url)('node:os') as { loadavg: () => number[]; cpus: () => unknown[]; tmpdir: () => string };
const realLoadavg = os.loadavg;
const PLANTED_LOAD = os.cpus().length * 4 + 4;
os.loadavg = () => [PLANTED_LOAD, PLANTED_LOAD, PLANTED_LOAD];
syncBuiltinESMExports();

const ID = '#3502.f53607ef';
const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = resolve(HERE, '..', '..', '..');
const FILM = join(REPO, 'tests', 'acceptance', '3502', 'fixtures', 'film.json');
const ISSUE_READ_AT = 'a1ef97760';
const FRAMES = 300;
const RUNS = 5;
const WAIT_LIMIT_MS = 4;
const RATE_LIMIT = 1 + 0.5 / (FRAMES - 1);
const MINE_WATCH_FACTOR = 2;
const BASE_WATCH_FACTOR = 5;
const FLICKS = 705_600_000;
const RUSTUP_BIN = '/opt/homebrew/opt/rustup/bin';
const BASE_TARGET = join(os.tmpdir(), 'deep-3502-redraft-4688-base', 'target');

type JsonValue = null | boolean | number | string | JsonValue[] | { [key: string]: JsonValue };
type JsonObject = { [key: string]: JsonValue };
interface Load { start: number; end: number }
interface IdleMark { at: number; ticks: unknown }
interface Machine { model?: unknown; chip?: unknown; memoryBytes?: unknown; power?: unknown; lowPowerMode?: unknown; thermalState?: unknown; macosBuild?: unknown }
interface Reference { name: string; model: string; chip: string; memoryBytes: number; cores: number }
interface Verdict { status: string; reason?: string }
interface Benchmark {
  references: Reference[];
  fingerprint(): Machine;
  idleMark(): IdleMark;
  idleSince(mark: IdleMark): number | null;
  judgeLimit(input: { limit: number; runs: number[]; fingerprint: Machine; loads: Load[]; idle: (number | null)[] }): Verdict;
}
interface Frame { seq: number; presented: number; wait: number | null }
interface Shown { hz: number; frames: Frame[] }
interface Refused { refused: string }

const benchmark = async (): Promise<Benchmark> => (await import(join(REPO, 'scripts', 'benchmark.mjs'))) as Benchmark;

const isObject = (v: JsonValue | undefined): v is JsonObject => typeof v === 'object' && v !== null && !Array.isArray(v);
const short = (v: unknown): string => (JSON.stringify(v) ?? 'undefined').slice(0, 1500);

function unfit(m: Machine, references: Reference[]): string | null {
  const why: string[] = [];
  if (!references.some((r) => m.model === r.model && m.chip === r.chip && m.memoryBytes === r.memoryBytes)) {
    why.push(`${String(m.model)} / ${String(m.chip)} / ${String(m.memoryBytes)} bytes is none of ${references.map((r) => r.name).join(', ')}`);
  }
  if (m.power !== 'ac') why.push(`power is ${String(m.power)}, not mains`);
  if (m.lowPowerMode !== false) why.push(`Low Power Mode is ${String(m.lowPowerMode)}`);
  if (m.thermalState !== 'nominal') why.push(`thermal state is ${String(m.thermalState)}`);
  if (!m.macosBuild) why.push('the macOS build is missing');
  return why.length ? why.join('; ') : null;
}

const cargoEnv = (extra: NodeJS.ProcessEnv): NodeJS.ProcessEnv => ({
  ...process.env,
  ...(existsSync(RUSTUP_BIN) ? { PATH: `${RUSTUP_BIN}:${process.env['PATH'] ?? ''}` } : {}),
  ...extra,
});

function cargo(cwd: string, env: NodeJS.ProcessEnv): Promise<string> {
  const args = ['build', '--locked', '--release', '-p', 'deep-show', '--bin', 'deep-show'];
  return new Promise((done) => {
    const child = spawn('cargo', args, { cwd, env: cargoEnv(env), stdio: ['ignore', 'ignore', 'pipe'] });
    let err = '';
    child.stderr.on('data', (chunk: Buffer) => { err = (err + chunk.toString('utf8')).slice(-8000); });
    child.on('error', (e) => done(`cargo could not run in ${cwd}: ${e.message}`));
    child.on('close', (code) => done(code === 0 ? '' : `cargo ${args.join(' ')} in ${cwd} exited ${String(code)}: ${err.split('\n').filter((l) => !/Compiling|Blocking waiting|Download/.test(l)).join('\n').slice(-3000)}`));
  });
}

const git = (args: string[]): string => execFileSync('git', args, { cwd: REPO, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();

function mergeBase(): { sha: string; note: string } {
  let head: string;
  try {
    head = git(['merge-base', 'HEAD', 'origin/main']);
  } catch (e) {
    throw Error(`BLOCKED: no merge base to read beside the change (git merge-base HEAD origin/main): ${(e as Error).message.split('\n')[0]}`);
  }
  const pinned = git(['ls-tree', '--name-only', head, 'vendor/gpui-pre/Cargo.toml']);
  if (pinned === '') return { sha: head, note: `the merge base ${head.slice(0, 12)}, which carries no vendor/gpui-pre` };
  const toml = git(['show', `${head}:vendor/gpui-pre/Cargo.toml`]);
  const v = /^version = "(\d+)\.(\d+)\.(\d+)"/m.exec(toml);
  if (!v) throw Error(`BLOCKED: the merge base ${head} names no version in vendor/gpui-pre/Cargo.toml`);
  const [major, minor, patch] = [Number(v[1]), Number(v[2]), Number(v[3])];
  const moved = major > 0 || minor > 3 || (minor === 3 && patch >= 13);
  if (!moved) return { sha: head, note: `the merge base ${head.slice(0, 12)}, gpui-pre ${major}.${minor}.${patch}` };
  let before: string;
  try {
    before = git(['rev-parse', '--verify', `${ISSUE_READ_AT}^{commit}`]);
  } catch (e) {
    throw Error(`BLOCKED: the merge base ${head.slice(0, 12)} already holds gpui-pre ${major}.${minor}.${patch}, and ${ISSUE_READ_AT}, the main #3502 was read on, isn't in this clone: ${(e as Error).message.split('\n')[0]}`);
  }
  return { sha: before, note: `${before.slice(0, 12)}, the main #3502 was read on before the move (the merge base ${head.slice(0, 12)} already holds gpui-pre ${major}.${minor}.${patch})` };
}

function exportTree(sha: string): string {
  const dir = join(os.tmpdir(), 'deep-3502-redraft-4688-base', sha.slice(0, 12));
  const done = join(dir, '.exported');
  if (!existsSync(done)) {
    rmSync(dir, { recursive: true, force: true });
    mkdirSync(dir, { recursive: true });
    const tar = `${dir}.tar`;
    git(['archive', '--format=tar', '-o', tar, sha]);
    execFileSync('tar', ['-xf', tar, '-C', dir]);
    rmSync(tar, { force: true });
    writeFileSync(done, sha);
  }
  return dir;
}

function asAgent(doc: JsonObject): JsonObject {
  const d = JSON.parse(JSON.stringify(doc)) as JsonObject;
  delete d['id'];
  delete d['layers'];
  const items = d['items'];
  if (isObject(items)) for (const item of Object.values(items)) if (isObject(item)) delete item['layer'];
  return d;
}

function scenario(evidence: string, watchMs: number): JsonObject {
  const doc = JSON.parse(readFileSync(FILM, 'utf8')) as JsonObject;
  const size = doc['size'];
  if (!Array.isArray(size) || typeof size[0] !== 'number' || typeof size[1] !== 'number') throw Error(`the film's size is ${short(size)}`);
  const [w, h] = [size[0], size[1]];
  return {
    evidence,
    sessions: { s1: { thread: 'thread-a', name: 'agent-a', process: { pid: 4100, start: 1_000 } } },
    processes: [{ pid: 1, ppid: 0, start: 0 }, { pid: 4100, ppid: 1, start: 1_000 }],
    panels: { main: { rect: [0, 0, w, h] } },
    docs: { film: { panel: 'main' } },
    window: [w, h + 40],
    clock: { refresh_hz: 60, lead: 0, check: 0 },
    live: { watch_from: 'first_frame', watch_ms: watchMs },
    calls: [
      { call: 'deep_show', session: 's1', doc: 'film', document: asAgent(doc), at: 0 },
      { call: 'presented', panel: 'main', at: (10 * FLICKS) / 60 },
    ],
  };
}

function live(bin: string, cwd: string, watchMs: number): Shown | Refused {
  const evidence = mkdtempSync(join(os.tmpdir(), 'deep-3502-redraft-4688-ev-'));
  try {
    const run = spawnSync(bin, ['live'], {
      cwd,
      input: `${JSON.stringify(scenario(evidence, watchMs))}\n`,
      encoding: 'utf8',
      maxBuffer: 256 * 1024 * 1024,
      killSignal: 'SIGKILL',
      // deadline: the window shows within 10 s, primes, watches watchMs and waits 200 ms for feedback; a minute past that it is stuck
      timeout: watchMs + 60_000,
    });
    const shown = `${bin} live (watch ${watchMs} ms)`;
    if (run.error) throw Error(`${shown}: ${run.error.message}; stderr: ${(run.stderr ?? '').slice(-1500)}`);
    const lines = (run.stdout ?? '').split('\n').filter((l) => l !== '');
    if (run.status !== 0 || lines.length !== 1) throw Error(`${shown} exited ${String(run.status)} with ${lines.length} lines: ${(run.stdout ?? '').slice(0, 1500)}; stderr: ${(run.stderr ?? '').slice(-1500)}`);
    const answer = JSON.parse(lines[0]!) as JsonValue;
    if (!isObject(answer)) throw Error(`${shown} answered ${short(answer)}`);
    if (answer['ok'] === false && typeof answer['code'] === 'string') return { refused: `${answer['code']}: ${short(answer)}` };
    const l = answer['live'];
    if (answer['ok'] !== true || !isObject(l)) throw Error(`${shown} answered ${short(answer)}`);
    const display = l['display'];
    const hz = isObject(display) ? display['refresh_hz'] : undefined;
    if (typeof hz !== 'number' || !(hz > 0)) throw Error(`${shown}: live.display.refresh_hz is ${short(hz)}`);
    const list = l['frames'];
    if (!Array.isArray(list)) throw Error(`${shown}: live.frames is ${short(list)}`);
    const frames = list.map((f, i): Frame => {
      if (!isObject(f)) throw Error(`${shown}: frames[${i}] is ${short(f)}`);
      const seq = f['frame_seq'];
      const presented = f['presented_ns'];
      const wait = f['drawable_wait_ns'];
      if (typeof seq !== 'number' || typeof presented !== 'number') throw Error(`${shown}: frames[${i}] is ${short(f)}`);
      return { seq, presented, wait: typeof wait === 'number' ? wait : null };
    }).sort((a, b) => a.presented - b.presented);
    return { hz, frames };
  } finally {
    rmSync(evidence, { recursive: true, force: true });
  }
}

interface Read { frames: number; ratio: number; fps: number; maxWaitMs: number | null; unwaited: number[]; idle: number | null; load: Load; realLoad: Load }

function readRun(b: Benchmark, bin: string, cwd: string, watchMs: number): Read | Refused {
  const start = os.loadavg()[0]!;
  const realStart = realLoadavg()[0]!;
  const mark = b.idleMark();
  const got = live(bin, cwd, watchMs);
  const idle = b.idleSince(mark);
  const load = { start, end: os.loadavg()[0]! };
  const realLoad = { start: realStart, end: realLoadavg()[0]! };
  if ('refused' in got) return got;
  const first = got.frames.slice(0, FRAMES);
  const period = 1e9 / got.hz;
  const span = first.length > 1 ? first[first.length - 1]!.presented - first[0]!.presented : 0;
  const ratio = first.length > 1 ? span / ((first.length - 1) * period) : Infinity;
  const fps = span > 0 ? ((first.length - 1) * 1e9) / span : 0;
  const waits = first.flatMap((f) => (f.wait === null ? [] : [f.wait]));
  return {
    frames: first.length,
    ratio,
    fps,
    maxWaitMs: waits.length ? Math.max(...waits) / 1e6 : null,
    unwaited: first.filter((f) => f.wait === null).map((f) => f.seq),
    idle,
    load,
    realLoad,
  };
}

const cores = (c: number | null): string => (c === null ? 'unread' : (c / 1000).toFixed(2));
const shownRun = (r: Read, k: number): string => `run ${k + 1}: ${r.frames} frames at ${r.fps.toFixed(2)} fps, span ${r.ratio.toFixed(5)}× ${FRAMES - 1} refreshes, longest drawable wait ${r.maxWaitMs === null ? 'not reported' : `${r.maxWaitMs.toFixed(3)} ms`}${r.unwaited.length ? ` (${r.unwaited.length} frames with no wait)` : ''}, ${cores(r.idle)} cores idle, planted load ${r.load.start.toFixed(1)}-${r.load.end.toFixed(1)}, real load ${r.realLoad.start.toFixed(1)}-${r.realLoad.end.toFixed(1)}`;

let why: string | null = 'not read yet';
let mine = '';
let base = '';
let baseDir = '';
let baseNote = '';
let buildError = '';
let bins = '';

beforeAll(async () => {
  const b = await benchmark();
  why = unfit(b.fingerprint(), b.references);
  if (why) return;
  const picked = mergeBase();
  baseNote = picked.note;
  baseDir = exportTree(picked.sha);
  const targetDir = process.env['CARGO_TARGET_DIR'] ? resolve(REPO, process.env['CARGO_TARGET_DIR']) : join(REPO, 'target');
  const [a, c] = await Promise.all([cargo(REPO, {}), cargo(baseDir, { CARGO_TARGET_DIR: BASE_TARGET })]);
  buildError = [a, c].filter((e) => e !== '').join('\n');
  if (buildError) return;
  bins = mkdtempSync(join(os.tmpdir(), 'deep-3502-redraft-4688-bin-'));
  mine = join(bins, 'deep-show-change');
  base = join(bins, 'deep-show-base');
  copyFileSync(join(targetDir, 'release', 'deep-show'), mine);
  copyFileSync(join(BASE_TARGET, 'release', 'deep-show'), base);
},
// deadline: two release builds of deep-show, this tree's and the merge base's in parallel, warm from earlier runs, leaving the live runs room in the lane's 20-minute cap
600_000);

afterAll(() => {
  if (bins) rmSync(bins, { recursive: true, force: true });
});

describe(`${ID} a 300-frame animation in the app's focused window presents at the display's rate, no frame waiting more than 4 ms for its drawable`, () => {
  it(`${ID} the film in deep-show live's focused window, release build: 300 frames at the display's refresh with every drawable wait within 4 ms over five runs judged on idle cores, the merge base's reading recorded beside`, async (ctx: TestContext) => {
    if (why) return ctx.skip(`INCONCLUSIVE: off a reference Mac fit to time (${why}); the criterion's reading counts only on one`);
    if (buildError) throw Error(`BLOCKED: the release builds failed:\n${buildError}`);
    const b = await benchmark();

    const warm = live(mine, REPO, 1000);
    if ('refused' in warm) return ctx.skip(`INCONCLUSIVE: deep-show live showed no window here (${warm.refused}); the reading needs a reference Mac with its screen on`);
    const watchMs = Math.ceil((MINE_WATCH_FACTOR * FRAMES * 1000) / warm.hz);
    const reads: Read[] = [];
    for (let k = 0; k < RUNS; k++) {
      const r = readRun(b, mine, REPO, watchMs);
      if ('refused' in r) return ctx.skip(`INCONCLUSIVE: deep-show live showed no window on run ${k + 1} (${r.refused})`);
      reads.push(r);
    }

    const baseWatchMs = Math.ceil((BASE_WATCH_FACTOR * FRAMES * 1000) / warm.hz);
    const baseWarm = live(base, baseDir, 1000);
    if ('refused' in baseWarm) throw Error(`BLOCKED: the merge base's deep-show live showed no window (${baseWarm.refused})`);
    const baseReads: string[] = [];
    for (let k = 0; k < RUNS; k++) {
      const r = readRun(b, base, baseDir, baseWatchMs);
      if ('refused' in r) throw Error(`BLOCKED: the merge base's deep-show live showed no window on run ${k + 1} (${r.refused})`);
      baseReads.push(shownRun(r, k));
    }

    const machine = b.fingerprint();
    const loads = reads.map((r) => r.load);
    const idle = reads.map((r) => r.idle);
    const rate = b.judgeLimit({ limit: RATE_LIMIT, runs: reads.map((r) => r.ratio), fingerprint: machine, loads, idle });
    const wait = b.judgeLimit({ limit: WAIT_LIMIT_MS, runs: reads.map((r) => r.maxWaitMs ?? Infinity), fingerprint: machine, loads, idle });
    const told = [
      `${ID} on ${String(machine.model)} macOS ${String(machine.macosBuild)}, display ${warm.hz} Hz, watch ${watchMs} ms a run:`,
      ...reads.map(shownRun),
      `the display's rate (span of ${FRAMES} frames over ${FRAMES - 1} refreshes, limit ${RATE_LIMIT.toFixed(5)}): ${rate.status}${rate.reason ? ` (${rate.reason})` : ''}`,
      `the longest drawable wait (limit ${WAIT_LIMIT_MS} ms): ${wait.status}${wait.reason ? ` (${wait.reason})` : ''}`,
      `beside it, ${baseNote}, watch ${baseWatchMs} ms a run:`,
      ...baseReads,
    ].join('\n');
    console.log(told);

    expect(reads.map((r) => r.frames), `each run presents ${FRAMES} frames of the film within its watch\n${told}`).toEqual(reads.map(() => FRAMES));
    expect(reads.flatMap((r) => r.unwaited), `every presented frame reports its drawable wait through the carried hook\n${told}`).toEqual([]);
    expect([rate.status, wait.status], `no FAIL\n${told}`).not.toContain('FAIL');
    const statuses = [rate.status, wait.status];
    if (statuses.some((s) => s !== 'PASS')) {
      const settled = unfit(machine, b.references) === null && idle.every((c) => c !== null && c >= 1000);
      expect(statuses, `on a fit reference Mac with every run leaving a core or more idle, INCONCLUSIVE is no pass: the judge read something other than the runs and their idle cores\n${told}`).toEqual(settled ? ['PASS', 'PASS'] : statuses);
      return ctx.skip(`INCONCLUSIVE ${told}`);
    }
    expect(statuses, told).toEqual(['PASS', 'PASS']);
  },
  // deadline: twelve live runs, the longest 25 s of watch plus the window's show, about 4 minutes at 60 Hz
  330_000);
});
