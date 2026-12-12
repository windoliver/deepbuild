import { spawn, spawnSync, type ChildProcess } from 'node:child_process';
import { copyFileSync, mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire, syncBuiltinESMExports } from 'node:module';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, expect, type TestContext } from 'vitest';

const REPO = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const HOVERS = 200;
const REFRESHES = 20;
const WINDOW_POINTS: [number, number] = [968, 792];
const SCALE = 2;
export const LANE_MARGIN = 0.5;
const NOW = 1_800_000_000_000;
const ROW_SINCE_0 = NOW - 20_000_000;

type Json = null | boolean | number | string | Json[] | { [key: string]: Json };
type JsonObject = { [key: string]: Json };

const short = (value: unknown, n = 600): string => JSON.stringify(value).slice(0, n);

const requireCjs = createRequire(import.meta.url);
const os = requireCjs('node:os') as { loadavg: () => number[]; cpus: () => unknown[] };

function pinLoad(): number {
  const above = 2 * os.cpus().length + 1;
  os.loadavg = () => [above, above, above];
  syncBuiltinESMExports();
  return above;
}

export const oneMinuteLoad = (): number => os.loadavg()[0]!;

export interface Load { start: number; end: number }
interface IdleMark { at: number; ticks: unknown }
interface Verdict { status: 'PASS' | 'FAIL' | 'INCONCLUSIVE' | 'BLOCKED'; reason?: string }
interface Benchmark {
  fingerprint(): Record<string, unknown>;
  idleMark(): IdleMark;
  idleSince(mark: IdleMark): number | null;
  judgeLimit(input: { limit: number; runs: number[]; fingerprint: Record<string, unknown>; loads: Load[]; idle: (number | null)[] }): Verdict;
}

async function benchmark(): Promise<Benchmark> {
  pinLoad();
  return (await import(join(REPO, 'scripts', 'benchmark.mjs'))) as Benchmark;
}

export async function fitReference(ctx: TestContext, what: string): Promise<Benchmark> {
  if (process.platform !== 'darwin') return ctx.skip(`INCONCLUSIVE: ${what}: the replica draws with GPUI's offscreen Metal renderer, macOS only; this is ${process.platform}`);
  const b = await benchmark();
  const zero: Load = { start: 0, end: 0 };
  const probe = b.judgeLimit({ limit: 1, runs: [0, 0, 0, 0, 0], fingerprint: b.fingerprint(), loads: [zero, zero, zero, zero, zero], idle: [1000, 1000, 1000, 1000, 1000] });
  if (probe.status !== 'PASS') return ctx.skip(`INCONCLUSIVE: ${what} not timed, this machine can't judge a budget: ${probe.reason ?? probe.status}`);
  return b;
}

interface Judged { what: string; limit: number; runs: number[]; verdict: Verdict }

export function settle(ctx: TestContext, judged: Judged[], idle: (number | null)[], loads: Load[]): void {
  const cores = idle.map((c) => (c === null ? 'unread' : (c / 1000).toFixed(2))).join(', ');
  const told = judged.map((j) => `${j.what}: five runs ${j.runs.map((r) => r.toFixed(4)).join(', ')} against ${j.limit}: ${j.verdict.status}${j.verdict.reason ? ` (${j.verdict.reason})` : ''}`);
  const shown = `${told.join('; ')}; cores idle over each run ${cores}; one-minute load planted at ${loads.map((l) => `${l.start}/${l.end}`).join(', ')}`;
  console.log(shown);
  for (const j of judged) expect(j.verdict.status, `FAIL ${shown}`).not.toBe('FAIL');
  const unloaded = idle.length === 5 && idle.every((c) => c !== null && c >= 1000);
  if (unloaded) {
    for (const j of judged) expect(j.verdict.status, `on a fit reference Mac with every run leaving a core or more idle, ${j.what} must read PASS: ${shown}`).toBe('PASS');
    return;
  }
  if (judged.some((j) => j.verdict.status !== 'PASS')) ctx.skip(`INCONCLUSIVE ${shown}`);
}

const DRIVE_BUILD = ['build', '--locked', '--release', '-p', 'deep-replica', '--bin', 'deep-drive', '--features', 'frame-clocks'];
let built = '';
let buildError = '';

export function releaseDrive(dir: string): string {
  if (built !== '') return built;
  expect(buildError, `it builds: cargo ${DRIVE_BUILD.join(' ')}`).toBe('');
  const r = spawnSync('cargo', DRIVE_BUILD, { cwd: REPO, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  if (r.error) buildError = `cargo could not run: ${r.error.message}`;
  else if (r.status !== 0) buildError = `cargo failed:\n${(r.stderr ?? '').split('\n').filter((l) => !/Blocking waiting|Compiling|Downloaded|Downloading|Finished/.test(l)).join('\n').slice(0, 4000)}`;
  expect(buildError, `it builds: cargo ${DRIVE_BUILD.join(' ')}`).toBe('');
  copyFileSync(join(process.env['CARGO_TARGET_DIR'] ?? join(REPO, 'target'), 'release', 'deep-drive'), join(dir, 'deep-drive'));
  built = join(dir, 'deep-drive');
  return built;
}

const pad = (n: number, width: number): string => String(n).padStart(width, '0');

export function listFixture(dir: string, rows: number): string {
  const lines: string[] = [];
  let pos = 0;
  for (let n = 0; n < rows; n++) {
    const session = `h${pad(n, 5)}`;
    const since = ROW_SINCE_0 + n * 1000;
    lines.push(JSON.stringify({ session_id: session, event: { v: 3, id: `s${n}`, kind: 'session.start', ts: since, log_pos: ++pos, data: { agent: 'claude-code', worktree: '/work/hover', branch: 'main', thread: session, loads: [] } } }));
    const row = { id: `session:${session}`, address: `session/${session}`, title: `Task ${pad(n + 1, 5)}`, project: 'hover', session, agent: 'claude-code', entry: 'running', word: 'working', why: '', waits_on: 'agent', since, actions: [], unread: false };
    lines.push(JSON.stringify({ session_id: session, event: { v: 1, id: `r${n}`, kind: 'row.set', ts: since, log_pos: ++pos, writer: 'core', data: { listed: true, order: `0|1|hover|3|${pad(since, 16)}|${row.id}`, ...row } } }));
  }
  const file = join(dir, `list-${rows}.jsonl`);
  writeFileSync(file, `${lines.join('\n')}\n`);
  return file;
}

class Drive {
  private buffer = '';
  private readonly waiting: ((line: JsonObject) => void)[] = [];
  private exited = false;
  private stderr = '';
  private steps = 0;
  private constructor(private readonly child: ChildProcess, private readonly dir: string) {
    child.stdout!.setEncoding('utf8').on('data', (d: string) => {
      this.buffer += d;
      for (let i = this.buffer.indexOf('\n'); i >= 0; i = this.buffer.indexOf('\n')) {
        const text = this.buffer.slice(0, i);
        this.buffer = this.buffer.slice(i + 1);
        let line: JsonObject;
        try { line = JSON.parse(text) as JsonObject; } catch { line = { unparsed: text.slice(0, 2000) }; }
        this.waiting.shift()?.(line);
      }
    });
    child.stderr!.setEncoding('utf8').on('data', (d: string) => { this.stderr = (this.stderr + d).slice(-4000); });
    child.on('exit', () => { this.exited = true; for (const wake of this.waiting.splice(0)) wake({ exited: true, stderr: this.stderr }); });
  }

  static async start(bin: string): Promise<Drive> {
    const dir = realpathSync(mkdtempSync('/tmp/dd1482r-'));
    const home = join(dir, 'h');
    const out = join(dir, 'out');
    mkdirSync(home, { recursive: true });
    mkdirSync(out, { recursive: true });
    const env: NodeJS.ProcessEnv = {};
    for (const [key, value] of Object.entries(process.env)) {
      if (key.startsWith('DEEP_') || key.startsWith('XDG_') || key.startsWith('TMUX') || key.startsWith('CLAUDE') || key.startsWith('CODEX') || key === 'NODE_OPTIONS') continue;
      env[key] = value;
    }
    Object.assign(env, { HOME: home, XDG_CONFIG_HOME: join(home, '.config'), LC_ALL: 'C' });
    const child = spawn(bin, ['--out', out], { cwd: REPO, env, stdio: ['pipe', 'pipe', 'pipe'] });
    const drive = new Drive(child, dir);
    const first = await drive.next();
    if (first['ready'] !== true) {
      await drive.stop();
      expect.fail(`deep-drive didn't say {"ready": true}: ${short(first)}`);
    }
    return drive;
  }

  private next(): Promise<JsonObject> {
    if (this.exited) return Promise.resolve({ exited: true, stderr: this.stderr });
    return new Promise((resolve) => {
      // deadline: a replica that never answers a call fails the run instead of hanging the file
      const timer = setTimeout(() => resolve({ timedOut: 600_000 }), 600_000);
      this.waiting.push((line) => { clearTimeout(timer); resolve(line); });
    });
  }

  async call(args: JsonObject, what: string): Promise<{ reply: JsonObject; step: number }> {
    const answer = this.next();
    this.child.stdin!.write(`${JSON.stringify(args)}\n`);
    const reply = await answer;
    expect(reply['ok'], `${what}: ${short(reply, 800)}`).toBe(true);
    if (args['call'] !== 'launch') this.steps += 1;
    return { reply, step: this.steps };
  }

  async stop(): Promise<void> {
    this.child.stdin?.end();
    if (!this.exited) {
      await new Promise<void>((resolve) => {
        // deadline: a replica whose stdin ended exits by itself; this only stops one that hangs, by its own PID
        const timer = setTimeout(() => { this.child.kill('SIGKILL'); resolve(); }, 10_000);
        this.child.once('exit', () => { clearTimeout(timer); resolve(); });
      });
    }
    rmSync(this.dir, { recursive: true, force: true });
  }
}

interface Frame { step: number; drawn: boolean; rows: number; elements: number; cpuMs: number | null }
interface Journey { hoverFrames: Frame[][]; completeFrames: Frame[] }

function rowBoxes(seen: JsonObject, width: number, height: number): [number, number, number, number][] {
  const found: [number, number, number, number][] = [];
  const walk = (node: Json): void => {
    if (node === null || typeof node !== 'object' || Array.isArray(node)) return;
    const b = node['bounds'];
    const id = node['id'];
    if (typeof id === 'string' && /^session:[^:]+$/.test(id) && Array.isArray(b) && b.length === 4 && b.every((v) => typeof v === 'number')) {
      const [x, y, w, h] = b as number[] as [number, number, number, number];
      if (w > 0 && h > 0 && x >= 0 && y >= 0 && x + w <= width && y + h <= height) found.push([x, y, w, h]);
    }
    const children = node['children'];
    if (Array.isArray(children)) for (const c of children) walk(c);
  };
  const snapshot = seen['snapshot'];
  if (snapshot !== null && typeof snapshot === 'object' && !Array.isArray(snapshot)) walk(snapshot['tree'] ?? null);
  return found.sort((a, b) => a[1] - b[1]);
}

function framesOf(closed: JsonObject): Frame[] {
  const report = closed['frames'];
  expect(report !== null && typeof report === 'object' && !Array.isArray(report), `close answers the frames report of a dirty-mode replica: ${short(closed)}`).toBe(true);
  const list = (report as JsonObject)['list'];
  expect(Array.isArray(list), `the frames report lists every frame: ${short(report)}`).toBe(true);
  return (list as Json[]).map((f, k) => {
    const o = f as JsonObject;
    expect(typeof o['step'] === 'number' && typeof o['rows'] === 'number' && typeof o['elements'] === 'number', `frames.list[${k}] gives its step, rows and elements: ${short(o)}`).toBe(true);
    const cpu = o['cpu_ms'];
    return { step: o['step'] as number, drawn: o['drawn'] === true, rows: o['rows'] as number, elements: o['elements'] as number, cpuMs: typeof cpu === 'number' ? cpu : null };
  });
}

export async function hoverJourney(bin: string, fixture: string, rows: number): Promise<Journey> {
  const drive = await Drive.start(bin);
  try {
    const launch: JsonObject = { from: 'fixture', fixture, frames: 'dirty', read_back: 'off', size: WINDOW_POINTS, scale: SCALE };
    const launched = await drive.call({ call: 'launch', launch }, `launch the ${rows}-row list`);
    expect(launched.reply['frames'], `launch answers frames: "dirty": ${short(launched.reply)}`).toBe('dirty');
    const seen = await drive.call({ call: 'see' }, 'see the list');
    const boxes = rowBoxes(seen.reply, WINDOW_POINTS[0] * SCALE, WINDOW_POINTS[1] * SCALE);
    expect(boxes.length, `the ${rows}-row list shows at least two whole session rows in the window: ${short(seen.reply, 1200)}`).toBeGreaterThanOrEqual(2);
    const hoverSteps: number[] = [];
    for (let i = 0; i < HOVERS; i++) {
      const [x, y, w, h] = boxes[i % boxes.length]!;
      const point: Json = [Math.round(x + w / 2), Math.round(y + h / 2)];
      hoverSteps.push((await drive.call({ call: 'act', act: { kind: 'hover', point } }, `hover row ${i % boxes.length} at ${JSON.stringify(point)}`)).step);
    }
    const refreshSteps: number[] = [];
    for (let i = 0; i < REFRESHES; i++) refreshSteps.push((await drive.call({ call: 'refresh' }, 'a complete frame')).step);
    const frames = framesOf((await drive.call({ call: 'close' }, 'close')).reply).filter((f) => f.drawn);
    const hoverFrames = hoverSteps.map((s) => frames.filter((f) => f.step === s));
    const completeFrames = frames.filter((f) => refreshSteps.includes(f.step));
    expect(hoverFrames.map((f, i) => (f.length === 0 ? i : -1)).filter((i) => i >= 0), `hovers of the ${rows}-row list that drew no frame`).toEqual([]);
    expect(completeFrames.length, `each refresh of the ${rows}-row list drew a complete frame`).toBeGreaterThanOrEqual(REFRESHES);
    const unclocked = [...hoverFrames.flat(), ...completeFrames].filter((f) => f.cpuMs === null).length;
    expect(unclocked, 'frames of the release frame-clocks build that report no CPU').toBe(0);
    return { hoverFrames, completeFrames };
  } finally {
    await drive.stop();
  }
}

function p95(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.max(0, Math.ceil(0.95 * sorted.length) - 1)]!;
}

export const hoverCpu = (j: Journey): number => p95(j.hoverFrames.flat().map((f) => f.cpuMs!));
export const completeCpu = (j: Journey): number => p95(j.completeFrames.map((f) => f.cpuMs!));
export const builtPerFrame = (j: Journey): [number, number][][] => j.hoverFrames.map((fs) => fs.map((f): [number, number] => [f.rows, f.elements]));

export function scratch(): string {
  const dir = mkdtempSync(join(tmpdir(), 'deep-1482-redraft-'));
  afterAll(() => rmSync(dir, { recursive: true, force: true }));
  return dir;
}
