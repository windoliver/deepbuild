import { spawn, spawnSync, type ChildProcessWithoutNullStreams } from 'node:child_process';
import { copyFileSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, expect } from 'vitest';

export type JsonValue = string | number | boolean | null | JsonValue[] | { [key: string]: JsonValue };
export type JsonObject = { [key: string]: JsonValue };

export const REPO = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
export const FLICKS = 705_600_000;
export const SESSION = 'sess-2133';
const PEER: JsonObject = { pid: 3002, start: 3_000 };
const PROCESSES: JsonObject[] = [
  { pid: 1, ppid: 0, start: 0 }, { pid: 3000, ppid: 1, start: 100 }, { pid: 3001, ppid: 3000, start: 110 }, { pid: 3002, ppid: 3001, start: 3_000 },
];

const made: string[] = [];
export function scratch(name: string): string {
  const dir = mkdtempSync(join(tmpdir(), `deep-2133-${name}-`));
  made.push(dir);
  return dir;
}
afterAll(() => { for (const d of made.splice(0)) rmSync(d, { recursive: true, force: true }); });

export function useShow(): () => string {
  let bin = '';
  let error = '';
  beforeAll(() => {
    const run = spawnSync('cargo', ['build', '--locked', '--bin', 'deep-show'], { cwd: REPO, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
    if (run.status !== 0) { error = `cargo build --locked --bin deep-show failed: ${(run.stderr ?? run.error?.message ?? '').slice(-3000)}`; return; }
    bin = join(scratch('bin'), 'deep-show');
    copyFileSync(join(process.env['CARGO_TARGET_DIR'] ?? join(REPO, 'target'), 'debug', 'deep-show'), bin);
  }, 3_600_000);
  return () => {
    expect(error, 'deep-show builds').toBe('');
    return bin;
  };
}

export function scenario(evidence: string, calls: JsonObject[], docs: string[] = []): JsonObject {
  return {
    evidence,
    sessions: { [SESSION]: { thread: 'thread-2133', name: 'Test agent: #2133', process: PEER } },
    processes: PROCESSES,
    panels: { main: { rect: [0, 0, 640, 360] } },
    docs: Object.fromEntries(docs.map((d) => [d, { panel: 'main' }])),
    calls,
  };
}

export function runScenario(bin: string, sc: JsonObject, home: string = scratch('home')): JsonObject[] {
  const run = spawnSync(bin, ['run'], { cwd: REPO, input: `${JSON.stringify(sc)}\n`, encoding: 'utf8', maxBuffer: 1024 * 1024 * 1024, timeout: 600_000, killSignal: 'SIGKILL', env: { ...process.env, HOME: home } });
  expect(run.status, `deep-show run exits 0; stdout: ${(run.stdout ?? '').slice(0, 800)}; stderr: ${(run.stderr ?? '').slice(-1500)}`).toBe(0);
  const answer = JSON.parse((run.stdout ?? '').trim().split('\n')[0]!) as JsonObject;
  expect(answer['ok'], `deep-show run answers the scenario ok: ${JSON.stringify(answer).slice(0, 800)}`).toBe(true);
  return answer['replies'] as JsonObject[];
}

export function present(doc: string, document: JsonObject): JsonObject {
  return { call: 'deep show', peer: PEER, doc, document };
}

export function snapshotHash(reply: JsonObject, what: string): string {
  const snaps = reply['snapshots'] as JsonObject[] | undefined;
  expect(snaps?.length, `${what} has one snapshot: ${JSON.stringify(reply).slice(0, 800)}`).toBe(1);
  return String(snaps![0]!['sha256']);
}

export function pidAlive(pid: number): boolean {
  const ps = spawnSync('ps', ['-o', 'stat=', '-p', String(pid)], { encoding: 'utf8' });
  const stat = (ps.stdout ?? '').trim();
  return stat !== '' && !stat.startsWith('Z');
}

export function killIfAlive(pids: number[]): void {
  for (const pid of pids) if (pidAlive(pid)) { try { process.kill(pid, 'SIGKILL'); } catch { } }
}

export class Serve {
  readonly child: ChildProcessWithoutNullStreams;
  private readonly pending: string[] = [];
  private waiter: ((line: string) => void) | null = null;
  readonly exited: Promise<number | null>;

  constructor(bin: string) {
    this.child = spawn(bin, ['serve'], { cwd: REPO, env: { ...process.env, HOME: scratch('home') } });
    this.exited = new Promise((resolve) => this.child.on('exit', (code) => resolve(code)));
    createInterface({ input: this.child.stdout }).on('line', (line) => {
      if (this.waiter) { const w = this.waiter; this.waiter = null; w(line); } else this.pending.push(line);
    });
  }

  send(line: JsonObject, timeoutMs = 30_000): Promise<JsonObject | null> {
    this.child.stdin.write(`${JSON.stringify(line)}\n`);
    return this.next(timeoutMs);
  }

  private next(timeoutMs: number): Promise<JsonObject | null> {
    const queued = this.pending.shift();
    if (queued !== undefined) return Promise.resolve(JSON.parse(queued) as JsonObject);
    return new Promise((resolve) => {
      // deadline: cleared by serve's next reply line, so a reply that never comes becomes null
      const timer = setTimeout(() => { this.waiter = null; resolve(null); }, timeoutMs);
      this.waiter = (line) => { clearTimeout(timer); resolve(JSON.parse(line) as JsonObject); };
    });
  }

  stop(): void {
    if (this.child.exitCode === null && this.child.pid !== undefined) this.child.kill('SIGKILL');
  }
}

export const sleeperProgram: JsonObject = { argv: ['/bin/sh', '-c', "trap '' HUP; exec /bin/sleep 600"] };

export function openCall(terminal: string): JsonObject {
  return { call: 'terminal_open', terminal, session: SESSION, program: sleeperProgram };
}

export function pidsOf(reply: JsonObject | null): number[] {
  const host = (reply?.['host'] as JsonObject | undefined)?.['pid'];
  const program = (reply?.['program'] as JsonObject | undefined)?.['pid'];
  return [host, program].filter((p): p is number => typeof p === 'number');
}
