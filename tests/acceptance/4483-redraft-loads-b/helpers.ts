import { spawn, spawnSync } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { HELPER } from '../../../packages/supervisor/src/index.ts';

export const REPO = fileURLToPath(new URL('../../../', import.meta.url));

export const sha256 = (text: string): string => createHash('sha256').update(text).digest('hex');
export const hexOf = (text: string): string => Buffer.from(text, 'utf8').toString('hex');

export function builtHelper(): string {
  if (!existsSync(HELPER)) throw Error(`BLOCKED: the supervisor's helper ${HELPER} is not built; build packages/supervisor first`);
  return HELPER;
}

export interface Holder { pid: number; dir: string; token: string; stop(): void }

const HOLD = "require('node:fs').openSync(process.argv[1], 'w'); process.stdout.write('ready\\n'); process.stdin.resume();";

export async function startHolder(): Promise<Holder> {
  const dir = mkdtempSync(join(tmpdir(), 'deep-4483-'));
  const token = randomBytes(24).toString('hex');
  const child = spawn(process.execPath, ['-e', HOLD, join(dir, 'held.txt')], { detached: true, stdio: ['pipe', 'pipe', 'inherit'], env: { ...process.env, DEEP_RUN_TOKEN: token } });
  await new Promise<void>((ready, fail) => {
    child.stdout!.setEncoding('utf8').on('data', (chunk: string) => { if (chunk.includes('ready')) ready(); });
    child.on('error', fail);
    child.on('exit', (code, signal) => fail(Error(`the process holding a file under ${dir} ended (${code ?? signal}) before it held it`)));
  });
  return {
    pid: child.pid!,
    dir,
    token,
    stop: () => {
      child.kill('SIGKILL');
      rmSync(dir, { recursive: true, force: true });
    },
  };
}

export interface Serve { ask(line: string): Promise<string[]>; close(): void }

interface Waiting { lines: number | null; got: string[]; done: (lines: string[]) => void }

export function serve(file: string, args: readonly string[]): Serve {
  const child = spawn(file, [...args], { stdio: ['pipe', 'pipe', 'pipe'] });
  const waiting: Waiting[] = [];
  let buffer = '';
  let stderr = '';
  let closed: string | undefined;
  child.stderr!.setEncoding('utf8').on('data', (chunk: string) => { stderr += chunk; });
  child.stdout!.setEncoding('utf8').on('data', (chunk: string) => {
    buffer += chunk;
    for (let nl = buffer.indexOf('\n'); nl >= 0; nl = buffer.indexOf('\n')) {
      const line = buffer.slice(0, nl);
      buffer = buffer.slice(nl + 1);
      const head = waiting[0];
      if (!head) continue;
      if (head.lines === null && !line.startsWith('OK ')) {
        waiting.shift();
        head.done([line]);
        continue;
      }
      if (head.lines === null) head.lines = Number(line.slice(3));
      else head.got.push(line);
      if (head.got.length === head.lines) {
        waiting.shift();
        head.done(head.got);
      }
    }
  });
  const end = (why: string) => {
    closed = `the helper closed (${why}): ${stderr.trim()}`;
    for (const item of waiting.splice(0)) item.done([closed]);
  };
  child.on('error', (error) => end(error.message));
  child.on('close', (code, signal) => end(String(code ?? signal)));
  return {
    ask: (line) => new Promise<string[]>((done) => {
      if (closed !== undefined) return done([closed]);
      waiting.push({ lines: null, got: [], done });
      child.stdin!.write(`${line}\n`);
    }),
    close: () => { child.stdin!.end(); },
  };
}

export const FORK_DENIED = ['-c', 'ulimit -u 1 && exec "$0" "$@"'];

export function forkUnderLimit(): string {
  const tried = spawnSync('/bin/bash', [...FORK_DENIED, 'perl', '-e', 'my $p = fork(); if (!defined $p) { print "denied" } elsif ($p == 0) { exit 0 } else { waitpid($p, 0); print "forked" }'], { encoding: 'utf8' });
  return `${tried.stdout ?? ''}${tried.error ? ` ${tried.error.message}` : ''}${tried.stderr ? ` ${tried.stderr.trim()}` : ''}`.trim();
}
