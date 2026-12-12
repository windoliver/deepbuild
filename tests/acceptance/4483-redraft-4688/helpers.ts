import { spawn, spawnSync, type ChildProcessWithoutNullStreams } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import { chmodSync, copyFileSync, existsSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { delimiter, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const REPO = fileURLToPath(new URL('../../../', import.meta.url));
export const FILES_CEILING = 15_000;
const MIB = 1024 * 1024;

export interface Load { start: number; end: number }
export interface Verdict { status: string; reason?: string }
export interface Mark { at: number; ticks: unknown }
export interface Bench {
  judgeLimit(input: { limit: number; runs: number[]; fingerprint: unknown; loads: Load[]; idle: (number | null)[] }): Verdict;
  fingerprint(): unknown;
  idleMark(): Mark;
  idleSince(mark: Mark): number | null;
}

function cargoPath(): string {
  const extra = ['/opt/homebrew/opt/rustup/bin', join(process.env['CARGO_HOME'] ?? join(homedir(), '.cargo'), 'bin')].filter((dir) => existsSync(dir));
  return [...extra, process.env['PATH'] ?? ''].join(delimiter);
}

export function buildRelease(into: string): string {
  const args = ['build', '--locked', '--release', '-p', 'deep-supervisor'];
  const built = spawnSync('cargo', args, {
    cwd: REPO,
    env: { ...process.env, RUSTC_WRAPPER: '', PATH: cargoPath() },
    encoding: 'utf8',
    maxBuffer: 64 * MIB,
    // deadline: a cold release build of deep-supervisor (libc, sha2, cc) ends in a few minutes; a hung cargo fails the file
    timeout: 480_000,
  });
  if (built.error) throw Error(`BLOCKED: cargo ${args.join(' ')} could not run: ${built.error.message}`);
  if (built.status !== 0) throw Error(`BLOCKED: cargo ${args.join(' ')} exited ${built.status}: ${(built.stderr ?? '').slice(-3000)}`);
  const target = process.env['CARGO_TARGET_DIR'] ? resolve(REPO, process.env['CARGO_TARGET_DIR']) : join(REPO, 'target');
  const bin = join(into, 'deep-supervisor');
  copyFileSync(join(target, 'release', 'deep-supervisor'), bin);
  chmodSync(bin, 0o755);
  return bin;
}

interface Waiting { want: number | null; lines: string[]; done: (lines: string[]) => void; fail: (error: Error) => void }

export class Helper {
  private readonly child: ChildProcessWithoutNullStreams;
  private partial = '';
  private queue: string[] = [];
  private waiting: Waiting | undefined;
  private dead: Error | undefined;
  private stderr = '';

  constructor(bin: string) {
    this.child = spawn(bin, ['serve']);
    this.child.stdout.setEncoding('utf8').on('data', (chunk: string) => {
      const parts = (this.partial + chunk).split('\n');
      this.partial = parts.pop() ?? '';
      for (const line of parts) this.queue.push(line);
      this.drain();
    });
    this.child.stderr.setEncoding('utf8').on('data', (chunk: string) => {
      this.stderr = (this.stderr + chunk).slice(-2000);
    });
    this.child.on('error', (error) => this.end(error));
    this.child.on('close', (code, signal) => this.end(Error(`deep-supervisor serve ended (${code ?? signal ?? 'eof'}): ${this.stderr}`)));
  }

  private end(error: Error): void {
    this.dead ??= error;
    const w = this.waiting;
    this.waiting = undefined;
    w?.fail(this.dead);
  }

  private drain(): void {
    let k = 0;
    while (this.waiting && k < this.queue.length) {
      const w = this.waiting;
      const line = this.queue[k++]!;
      if (w.want === null) {
        if (line.startsWith('OK ')) {
          const n = Number(line.slice(3));
          if (!Number.isInteger(n) || n < 0) {
            this.waiting = undefined;
            w.fail(Error(`deep-supervisor serve answered a malformed head: ${line}`));
            continue;
          }
          w.want = n;
        } else {
          this.waiting = undefined;
          w.fail(Error(`deep-supervisor serve answered ${line}`));
          continue;
        }
      } else {
        w.lines.push(line);
      }
      if (w.want !== null && w.lines.length === w.want) {
        this.waiting = undefined;
        w.done(w.lines);
      }
    }
    this.queue = k === 0 ? this.queue : this.queue.slice(k);
  }

  ask(line: string): Promise<string[]> {
    if (this.dead) return Promise.reject(this.dead);
    if (this.waiting) return Promise.reject(Error('one call at a time'));
    return new Promise<string[]>((done, fail) => {
      this.waiting = { want: null, lines: [], done, fail };
      this.child.stdin.write(`${line}\n`);
    });
  }

  close(): void {
    this.child.stdin.end();
    const pid = this.child.pid;
    if (pid !== undefined && this.child.exitCode === null && this.child.signalCode === null) {
      try {
        process.kill(pid, 'SIGKILL');
      } catch {
        return;
      }
    }
  }
}

export interface Group { leader: number; sleepers: number[]; dir: string; token: string; tokenHash: string; stop(): void }

export async function startGroup(): Promise<Group> {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), 'deep-4483-open-')));
  writeFileSync(join(dir, 'held'), 'held open by the group\n');
  const token = randomBytes(16).toString('hex');
  const script = "const fs = require('node:fs'); const { spawn } = require('node:child_process'); fs.openSync('held', 'r'); const a = spawn('/bin/sleep', ['600'], { stdio: 'ignore' }); const b = spawn('/bin/sleep', ['600'], { stdio: 'ignore' }); process.stdout.write(a.pid + ' ' + b.pid + '\\n'); process.stdin.resume();";
  const child = spawn(process.execPath, ['-e', script], {
    cwd: dir,
    detached: true,
    env: { ...process.env, DEEP_RUN_TOKEN: token },
    stdio: ['pipe', 'pipe', 'ignore'],
  });
  const leader = child.pid;
  if (leader === undefined) throw Error('BLOCKED: the group leader did not start');
  const sleepers = await new Promise<number[]>((done, fail) => {
    let text = '';
    // deadline: a node leader starts two sleepers and reports them in well under a second; a stuck one fails the file
    const stop = setTimeout(() => fail(Error(`the group leader did not report its two sleepers in time: ${JSON.stringify(text)}`)), 20_000);
    child.stdout.setEncoding('utf8').on('data', (chunk: string) => {
      text += chunk;
      const m = /^(\d+) (\d+)\n/.exec(text);
      if (m) {
        clearTimeout(stop);
        done([Number(m[1]), Number(m[2])]);
      }
    });
    child.on('error', (error) => {
      clearTimeout(stop);
      fail(error);
    });
  });
  return {
    leader,
    sleepers,
    dir,
    token,
    tokenHash: createHash('sha256').update(token).digest('hex'),
    stop() {
      for (const pid of [...sleepers, leader]) {
        try {
          process.kill(pid, 'SIGKILL');
        } catch {
          continue;
        }
      }
      rmSync(dir, { recursive: true, force: true });
    },
  };
}

export interface Run { p95: number; calls: number; ms: number; last: string[] }

export function p95(samples: readonly number[]): number {
  const sorted = [...samples].sort((a, b) => a - b);
  return sorted[Math.max(0, Math.ceil(0.95 * sorted.length) - 1)] ?? Number.NaN;
}

export interface Sizing { minCalls: number; minMs: number }

export async function timedRun(helper: Helper, line: string, sizing: Sizing): Promise<Run> {
  const latencies: number[] = [];
  let last: string[] = [];
  const started = performance.now();
  while (latencies.length < sizing.minCalls || performance.now() - started < sizing.minMs) {
    const at = performance.now();
    last = await helper.ask(line);
    latencies.push(performance.now() - at);
  }
  return { p95: p95(latencies), calls: latencies.length, ms: performance.now() - started, last };
}

export function userOpenFiles(): { count: number } | { why: string } {
  const uid = process.getuid?.();
  if (uid === undefined) return { why: 'this platform has no user id to count open files by' };
  const run = spawnSync('/usr/sbin/lsof', ['-nP', '-w', '-u', String(uid), '-F', 'f'], {
    encoding: 'utf8',
    maxBuffer: 512 * MIB,
    // deadline: lsof over a user's files ends in seconds even near 100,000 of them; a hung one reads as not counted
    timeout: 180_000,
  });
  const out = run.stdout ?? '';
  if (run.error || !/^p\d+$/m.test(out)) return { why: `lsof could not count this user's open files: ${run.error?.message ?? (run.stderr ?? '').slice(-300)}` };
  return { count: out.split('\n').filter((l) => /^f\d+$/.test(l)).length };
}
