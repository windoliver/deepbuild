import { spawn, type ChildProcess } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { appendFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { syncBuiltinESMExports } from 'node:module';
import net from 'node:net';
import os from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it, type TestContext } from 'vitest';

const ID = '#303.447eb97a';
const REPO = fileURLToPath(new URL('../../../', import.meta.url));
const CLI = join(REPO, 'packages/cli/dist/main.js');
const LIMIT_MS = 5;
const RUNS = 5;
const PAIRS = 200;
const WARM_PAIRS = 50;

interface Load { start: number; end: number }
interface Judged { status: 'PASS' | 'FAIL' | 'INCONCLUSIVE' | 'BLOCKED'; margin?: number; reason?: string }
interface Benchmark {
  fingerprint(): Record<string, unknown>;
  idleMark(): unknown;
  idleSince(mark: unknown): number | null;
  judgeLimit(input: { limit: number; runs: number[]; fingerprint: Record<string, unknown>; loads: Load[]; idle: (number | null)[] }): Judged;
}
type Line = Record<string, unknown>;

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms)); // deadline: a poll step's pause, bounded by its caller
const median = (xs: readonly number[]): number => {
  const s = [...xs].sort((a, b) => a - b);
  const m = s.length / 2;
  return s.length % 2 ? s[Math.floor(m)]! : (s[m - 1]! + s[m]!) / 2;
};
const covered = (): string => {
  const versions = (JSON.parse(readFileSync(join(REPO, 'adapters/claude-code.facts.json'), 'utf8')) as { versions: string[] }).versions;
  return versions[versions.length - 1]!;
};

function lines(sock: net.Socket, onLine: (line: Line) => void): void {
  let buffer = '';
  sock.setEncoding('utf8');
  sock.on('data', (chunk: string) => {
    buffer += chunk;
    for (let i = buffer.indexOf('\n'); i >= 0; i = buffer.indexOf('\n')) {
      const raw = buffer.slice(0, i);
      buffer = buffer.slice(i + 1);
      onLine(JSON.parse(raw) as Line);
    }
  });
}

function exchange(socket: string, request: Line): Promise<number> {
  return new Promise((resolve, reject) => {
    const sock = net.connect(socket);
    let sent = 0;
    const timer = setTimeout(() => { sock.destroy(); reject(Error(`FAIL the hub gave no exit line for ${String(request.event)} within 10 s`)); }, 10_000); // deadline: one hook exchange, which the agent itself bounds far below this
    sock.on('error', (error) => { clearTimeout(timer); reject(error); });
    lines(sock, (line) => {
      if (line.hello) {
        sent = performance.now();
        sock.write(`${JSON.stringify(request)}\n`);
      } else if ('error' in line) {
        clearTimeout(timer);
        sock.destroy();
        reject(Error(`FAIL the hub answered ${String(request.event)} with an error: ${JSON.stringify(line)}`));
      } else if ('exit' in line) {
        const ms = performance.now() - sent;
        clearTimeout(timer);
        sock.destroy();
        resolve(ms);
      }
    });
  });
}

interface App { call(method: string, params: Line): Promise<Line>; close(): void }
function asApp(home: string, socket: string): Promise<App> {
  return new Promise((resolve, reject) => {
    const sock = net.connect(socket);
    const waiting = new Map<string, (line: Line) => void>();
    let n = 0;
    const app: App = {
      call: (method, params) => new Promise((done) => {
        const id = `a${++n}`;
        waiting.set(id, done);
        sock.write(`${JSON.stringify({ v: 1, id, method, params })}\n`);
      }),
      close: () => sock.destroy(),
    };
    sock.on('error', reject);
    lines(sock, (line) => {
      if (line.hello) sock.write(`${JSON.stringify({ v: 1, hello: 'app', token: readFileSync(join(home, '.deepbuild', 'app', 'hub.token'), 'utf8').trim() })}\n`);
      else if (line.role) resolve(app);
      else if (typeof line.id === 'string' && waiting.has(line.id)) { waiting.get(line.id)!(line); waiting.delete(line.id); }
    });
  });
}

interface Hub { child: ChildProcess; socket: string }
function startHub(home: string): Promise<Hub> {
  const env: NodeJS.ProcessEnv = {};
  for (const [key, value] of Object.entries(process.env)) if (!key.startsWith('DEEP_') && !key.startsWith('XDG_') && key !== 'NODE_OPTIONS') env[key] = value;
  Object.assign(env, { HOME: home, XDG_CONFIG_HOME: join(home, '.config'), XDG_CACHE_HOME: join(home, '.cache'), LC_ALL: 'C', PATH: `${dirname(process.execPath)}:${process.env.PATH ?? '/usr/bin:/bin'}` });
  const child = spawn(process.execPath, [CLI, 'hub', 'run'], { cwd: REPO, env, stdio: ['ignore', 'pipe', 'pipe'], detached: true });
  let err = '';
  child.stderr!.setEncoding('utf8').on('data', (d: string) => (err += d));
  return new Promise((resolve, reject) => {
    let out = '';
    const timer = setTimeout(() => reject(Error(`BLOCKED: the hub wrote no ready line within 60 s: ${err.slice(0, 2000)}`)), 60_000); // deadline: a cold hub start on a fresh home
    child.on('exit', (code) => { clearTimeout(timer); reject(Error(`BLOCKED: the hub exited ${String(code)} before ready: ${err.slice(0, 2000)}`)); });
    child.stdout!.setEncoding('utf8').on('data', (d: string) => {
      out += d;
      if (!out.includes('\n')) return;
      const ready = JSON.parse(out.slice(0, out.indexOf('\n'))) as Line;
      clearTimeout(timer);
      if (ready.ready === true && typeof ready.socket === 'string') resolve({ child, socket: ready.socket });
      else reject(Error(`BLOCKED: the hub's first line is not its ready line: ${JSON.stringify(ready)}`));
    });
  });
}
async function stopHub(hub: Hub): Promise<void> {
  if (hub.child.exitCode !== null || hub.child.signalCode !== null) return;
  const exited = new Promise<void>((resolve) => hub.child.once('exit', () => resolve()));
  hub.child.kill('SIGTERM');
  const timer = setTimeout(() => hub.child.kill('SIGKILL'), 30_000); // deadline: the hub's own shutdown drains its writes
  await exited;
  clearTimeout(timer);
}

class Session {
  readonly id = randomUUID();
  readonly transcript: string;
  private parent: string | null = null;
  private n = 0;
  private readonly version = covered();
  constructor(readonly cwd: string, home: string) {
    this.transcript = join(home, '.claude/projects', cwd.replace(/[^A-Za-z0-9]/g, '-'), `${this.id}.jsonl`);
    mkdirSync(dirname(this.transcript), { recursive: true });
    writeFileSync(this.transcript, '');
  }
  private request(event: string, fields: Line): Line {
    this.n += 1;
    const payload = { session_id: this.id, transcript_path: this.transcript, cwd: this.cwd, hook_event_name: event, permission_mode: 'default', ...fields };
    return { v: 1, agent: 'claude-code', event, seq: `${BigInt(Date.now()) * 1_000_000n + BigInt(this.n)}`, id: `01K74FKZVK8Q2X5R7S${String(this.n).padStart(8, '0')}`, pid: process.pid, ppid: process.ppid, matched: [], payload };
  }
  start(): Line {
    return this.request('SessionStart', { source: 'startup', model: 'claude-haiku-5-5' });
  }
  typed(text: string): Line {
    const promptId = randomUUID();
    const uuid = randomUUID();
    const entry = { parentUuid: this.parent, isSidechain: false, promptId, type: 'user', message: { role: 'user', content: text }, origin: { kind: 'human' }, promptSource: 'typed', turnOrigin: 'human', uuid, timestamp: new Date().toISOString(), userType: 'external', entrypoint: 'cli', cwd: this.cwd, sessionId: this.id, version: this.version, gitBranch: 'main' };
    this.parent = uuid;
    appendFileSync(this.transcript, `${JSON.stringify(entry)}\n`);
    return this.request('UserPromptSubmit', { prompt: text, prompt_id: promptId });
  }
}

const change = (k: number) => `make the auth middleware reject expired tokens in the h${k} handler`;
const question = (k: number) => `explain how the auth middleware checks expiry in the h${k} handler`;

async function asksRecorded(app: App): Promise<{ asks: Map<string, Line>; created: number }> {
  const asks = new Map<string, Line>();
  let created = 0;
  let after = 0;
  for (;;) {
    const reply = await app.call('events.read', { after, limit: 1000, kinds: ['user.ask', 'task.created'] });
    const result = reply.result as { events: Line[]; log_pos: number } | undefined;
    if (!result) throw Error(`BLOCKED: events.read gave no result: ${JSON.stringify(reply)}`);
    if (!result.events.length) return { asks, created };
    for (const e of result.events) {
      const data = e.data as Line;
      if (e.kind === 'user.ask') asks.set(String(data.text), data);
      else created += 1;
    }
    after = result.log_pos;
  }
}

const fixed = (xs: readonly number[]): string => `[${xs.map((x) => x.toFixed(3)).join(', ')}]`;

describe(`${ID} budgets on the reference Mac in the local preflight`, () => {
  it(`${ID} turning a message into a task adds under 5 ms to the prompt hook`, async (ctx: TestContext) => {
    if (!existsSync(CLI)) throw Error(`BLOCKED: ${CLI} is missing; build the workspace (npm run build) before this test`);
    const realLoadavg = os.loadavg;
    const planted = os.cpus().length * 2 + 1;
    os.loadavg = () => [planted, planted, planted];
    syncBuiltinESMExports();
    const home = realpathSync(mkdtempSync('/tmp/da303-'));
    const work = join(home, 'work');
    mkdirSync(work);
    let hub: Hub | undefined;
    let app: App | undefined;
    try {
      const { fingerprint, idleMark, idleSince, judgeLimit } = (await import(join(REPO, 'scripts/benchmark.mjs'))) as Benchmark;
      hub = await startHub(home);
      const session = new Session(work, home);
      await exchange(hub.socket, session.start());
      let k = 0;
      const pair = async (flip: boolean): Promise<{ change: number; question: number }> => {
        k += 1;
        const c = () => exchange(hub!.socket, session.typed(change(k)));
        const q = () => exchange(hub!.socket, session.typed(question(k)));
        if (flip) { const without = await q(); return { question: without, change: await c() }; }
        const withTask = await c();
        return { change: withTask, question: await q() };
      };
      for (let i = 0; i < WARM_PAIRS; i++) await pair(i % 2 === 1);
      const before = fingerprint();
      const runs: number[] = [];
      const loads: Load[] = [];
      const idle: (number | null)[] = [];
      for (let r = 0; r < RUNS; r++) {
        const changed: number[] = [];
        const asked: number[] = [];
        const start = os.loadavg()[0]!;
        const mark = idleMark();
        const t0 = performance.now();
        for (let i = 0; i < PAIRS; i++) {
          const p = await pair(i % 2 === 1);
          changed.push(p.change);
          asked.push(p.question);
        }
        const ms = performance.now() - t0;
        idle.push(idleSince(mark));
        loads.push({ start, end: os.loadavg()[0]! });
        const added = median(changed) - median(asked);
        runs.push(Math.max(0, added));
        console.log(`${ID} run ${r + 1}: added ${added.toFixed(3)} ms (median ${median(changed).toFixed(3)} ms with a task, ${median(asked).toFixed(3)} ms without, ${PAIRS} pairs in ${ms.toFixed(0)} ms); cores idle ${idle[r] === null ? 'unread' : (idle[r]! / 1000).toFixed(2)}; planted 1-minute load ${planted}`);
      }
      const after = fingerprint();

      app = await asApp(home, hub.socket);
      const total = k;
      let seen = await asksRecorded(app);
      for (let wait = 0; wait < 100 && (seen.asks.size < 2 * total || seen.created < total); wait++) { await sleep(100); seen = await asksRecorded(app); } // deadline: the record's appends behind the last hook settle well within 10 s
      for (let i = 1; i <= total; i++) {
        const opened = seen.asks.get(change(i));
        expect(opened?.from, `FAIL the prompt "${change(i)}" was not recorded as yours, so no task could be timed`).toBe('person');
        expect((opened?.tasks as unknown[] | undefined)?.length, `FAIL the prompt "${change(i)}" opened no task, so the time measured turns no message into a task`).toBe(1);
        const none = seen.asks.get(question(i));
        expect(none?.from, `FAIL the prompt "${question(i)}" was not recorded as yours`).toBe('person');
        expect(none?.tasks, `FAIL the question "${question(i)}" opened a task, so it can't be the prompt without one`).toEqual([]);
      }
      expect(seen.created, `FAIL ${total} prompts asked for a change, and the record holds ${seen.created} task.created`).toBe(total);

      const probe = { limit: 1, runs: [0, 0, 0, 0, 0], loads: Array.from({ length: RUNS }, () => ({ start: 0, end: 0 })), idle: Array.from({ length: RUNS }, () => 2000) };
      const fit = [before, after].every((machine) => judgeLimit({ ...probe, fingerprint: machine }).status === 'PASS');
      console.log(`${ID} ${String(before.model)} ${String(before.chip)}, power ${String(before.power)}, Low Power Mode ${String(before.lowPowerMode)}, thermal ${String(before.thermalState)}; ${os.cpus().length} cores; fit ${String(fit)}`);
      console.log(`${ID} added per run ${fixed(runs)} ms against ${LIMIT_MS} ms; idle ${JSON.stringify(idle)}; loads ${JSON.stringify(loads)}`);
      const judged = [before, after].map((machine) => judgeLimit({ limit: LIMIT_MS, runs, fingerprint: machine, loads, idle }));
      for (const j of judged) console.log(`${ID} ${j.status}${j.reason ? ` (${j.reason})` : ''}`);
      for (const j of judged) if (j.status === 'BLOCKED') throw Error(`BLOCKED ${String(j.reason)}`);
      const inconclusive = judged.find((j) => j.status === 'INCONCLUSIVE');
      const unloaded = idle.every((cores) => cores !== null && cores >= 1000);
      if (inconclusive && fit && unloaded) {
        expect.fail(`FAIL the judge read the load: on a fit reference Mac with every run's idle at one core or more (${JSON.stringify(idle)}), with the one-minute load planted at ${planted}, it read INCONCLUSIVE: ${String(inconclusive.reason)}`);
      }
      if (inconclusive) { ctx.skip(`INCONCLUSIVE ${String(inconclusive.reason)}; added per run ${fixed(runs)} ms`); return; }
      for (const j of judged) expect(j.status, `FAIL all five runs ${fixed(runs)} ms add more than ${LIMIT_MS} ms by more than the ${((j.margin ?? 0) * 100).toFixed(1)}% margin`).not.toBe('FAIL');
      expect(judged.map((j) => j.status)).toEqual(['PASS', 'PASS']);
    } finally {
      os.loadavg = realLoadavg;
      syncBuiltinESMExports();
      app?.close();
      if (hub) await stopHub(hub);
      rmSync(home, { recursive: true, force: true });
    }
  }, 600_000); // deadline: a hub start, 2,100 prompt hooks and the record's read, about 15 s on a reference Mac
});
