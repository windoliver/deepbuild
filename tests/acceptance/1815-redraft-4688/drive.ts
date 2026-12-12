import { spawn, type ChildProcess } from 'node:child_process';
import { copyFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const REPO = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
export type Obj = Record<string, unknown>;

export const SESSION = '01DD1815RS0000000000000001';
export const LINES = 10_000;

export interface Query { word: string; at: number[] }
export const QUERIES: Query[] = [
  { word: 'backoff', at: [9001, 9501, 9901] },
  { word: 'jitter', at: [1001, 5001] },
];

export function lineText(n: number): string {
  const word = QUERIES.find((q) => q.at.includes(n))?.word;
  return word === undefined ? `request ${n} answered 200 in ${n % 89} ms` : `request ${n} failed: retrying with ${word} in ${n % 89} ms`;
}

function cleanEnv(extra: NodeJS.ProcessEnv = {}): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = {};
  for (const [key, value] of Object.entries(process.env)) if (!key.startsWith('DEEP_')) env[key] = value;
  return { ...env, ...extra };
}

export function writeRecord(dir: string): string {
  const failure = Array.from({ length: LINES }, (_, k) => lineText(k + 1)).join('\n');
  const events: Obj[] = [
    { kind: 'task.created', writer: 'core', data: { thread: SESSION, title: 'Retry storm' } },
    {
      kind: 'start.started', writer: 'core', subject: 'start-41',
      data: { run: 'start-41', ask: 'ask:01DD1815RV0000000000000001', repo: 'harbor', issue: 41, agent: 'claude-code', version: '2.1.0', home: '/work/.claude', mode: 'default', worktree: '/work/harbor-41', branch: 'deep/41-retry-storm', base: 'main', sandbox: { sandboxed: false, walls: { writes: false, credentials: false, network: false } } },
    },
    { kind: 'start.session', writer: 'core', subject: 'start-41', data: { run: 'start-41', session: SESSION, agent: 'claude-code' } },
    { kind: 'prompt.submitted', writer: 'hook', data: { prompt: 'Work on #41' } },
    { kind: 'claim.made', writer: 'hook', id: '01DD1815CM0000000000000001', data: { session: SESSION } },
    { kind: 'run.started', writer: 'core', data: { run: 'run-41', check: 'retry soak test', claim: 'claim:01DD1815CM0000000000000001' } },
    {
      kind: 'run.finished', writer: 'core',
      data: { run: 'run-41', outcome: 'failed', tests_run: 1, passed: 0, runs: 1, evidence: [], check: 'retry soak test', assertion: 'every request answered', expected: null, actual: failure, step: null, points_to: null, findings: [], environment: 'local' },
    },
  ];
  const lines = events.map((e, k) => {
    const event: Obj = { v: 1, id: `01DD1815EV${String(k + 1).padStart(16, '0')}`, actor: 'you', scope: 'you', ts: 1_799_996_400_000 + k * 60_000, log_pos: k + 1, ...e };
    return JSON.stringify({ session_id: SESSION, event });
  });
  const path = join(dir, 'record.events.jsonl');
  writeFileSync(path, `${lines.join('\n')}\n`);
  return path;
}

export function releaseDrive(dir: string): Promise<string> {
  const args = ['build', '--locked', '--release', '-p', 'deep-replica', '--bin', 'deep-drive'];
  const built = join(process.env.CARGO_TARGET_DIR ?? join(REPO, 'target'), 'release', 'deep-drive');
  return new Promise((resolve, reject) => {
    const child = spawn('cargo', args, { cwd: REPO, env: cleanEnv(), stdio: ['ignore', 'ignore', 'pipe'] });
    let err = '';
    child.stderr.setEncoding('utf8').on('data', (d: string) => {
      err = (err + d).slice(-3000);
    });
    child.on('error', (e) => reject(Error(`BLOCKED: cargo ${args.join(' ')} didn't start: ${e.message}`)));
    child.on('close', (code) => {
      if (code !== 0) {
        reject(Error(`BLOCKED: cargo ${args.join(' ')} exited ${String(code)}: ${err.trim()}`));
        return;
      }
      const copy = join(dir, 'deep-drive');
      copyFileSync(built, copy);
      resolve(copy);
    });
  });
}

export class Replica {
  private buffer = '';
  private readonly waiting: ((line: Obj) => void)[] = [];
  private err = '';
  private exited = false;
  private readonly child: ChildProcess;
  private readonly closed: Promise<void>;

  private constructor(child: ChildProcess) {
    this.child = child;
    this.closed = new Promise((resolve) => {
      child.on('close', () => resolve());
      child.on('error', (e) => {
        this.err += e.message;
        this.exited = true;
        for (const wake of this.waiting.splice(0)) wake({ ok: false, error: e.message });
        resolve();
      });
    });
    child.stdout?.setEncoding('utf8').on('data', (d: string) => {
      this.buffer += d;
      for (let i = this.buffer.indexOf('\n'); i >= 0; i = this.buffer.indexOf('\n')) {
        const line = this.buffer.slice(0, i);
        this.buffer = this.buffer.slice(i + 1);
        let parsed: Obj;
        try {
          parsed = JSON.parse(line) as Obj;
        } catch {
          parsed = { ok: false, unparsed: line };
        }
        this.waiting.shift()?.(parsed);
      }
    });
    child.stderr?.setEncoding('utf8').on('data', (d: string) => {
      this.err = (this.err + d).slice(-3000);
    });
    child.on('exit', () => {
      this.exited = true;
      for (const wake of this.waiting.splice(0)) wake({ ok: false, exited: true });
    });
  }

  private next(): Promise<Obj> {
    if (this.exited) return Promise.resolve({ ok: false, exited: true });
    return new Promise((resolve) => this.waiting.push(resolve));
  }

  static async launch(bin: string, dir: string, fixture: string): Promise<Replica> {
    const child = spawn(bin, ['--out', join(dir, 'out')], { cwd: REPO, env: cleanEnv({ HOME: dir, TMPDIR: dir }), stdio: ['pipe', 'pipe', 'pipe'] });
    const r = new Replica(child);
    const ready = await r.next();
    if (ready['ready'] !== true) {
      await r.stop();
      throw Error(`BLOCKED: the release deep-drive didn't start: ${JSON.stringify(ready).slice(0, 300)} ${r.err.slice(-800)}`);
    }
    await r.must('launching on the 10,000-line record with the real clock', { call: 'launch', launch: { from: 'fixture', fixture, clock: 'real' } });
    return r;
  }

  async must(what: string, call: Obj): Promise<Obj> {
    const reply = this.next();
    this.child.stdin?.write(`${JSON.stringify(call)}\n`);
    const got = await reply;
    if (got['ok'] === false) throw Error(`${what}: deep-drive answered ${JSON.stringify(got).slice(0, 600)} ${this.err.slice(-600)}`);
    return got;
  }

  async stop(): Promise<void> {
    this.child.stdin?.end();
    if (!this.exited) this.child.kill();
    await this.closed;
  }
}
