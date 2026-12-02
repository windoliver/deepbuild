import { execFile } from 'node:child_process';
import { existsSync } from 'node:fs';
import type { ProcessReading } from './types.js';

export const READ_BOUND_MS = 1500;
const STOP_MS = 400;
export const REPORT_SIGNAL: NodeJS.Signals = 'SIGURG';
export interface Reader { path: string; args: (pid: number) => string[] }
export const LINUX_READERS: readonly Reader[] = [
  { path: '/usr/bin/eu-stack', args: (pid) => ['-p', String(pid)] },
  { path: '/usr/bin/gdb', args: (pid) => ['-p', String(pid), '-batch', '-nx', '-ex', 'thread apply all bt'] },
];
const SAMPLE: Reader = { path: '/usr/bin/sample', args: (pid) => [String(pid), '0.2', '-mayDie', '-fullPaths', '-file', '/dev/stdout'] };

export function nativeReader(platform: NodeJS.Platform, linux: readonly Reader[]): Reader | string {
  const stub = process.env.DEEP_TEST_STACK_READER;
  if (stub) return { path: stub, args: (pid) => [String(pid)] };
  if (platform === 'darwin') return SAMPLE;
  if (platform === 'linux') return linux.find((r) => existsSync(r.path)) ?? `none of ${linux.map((r) => r.path).join(', ')} is present`;
  return `no stack reader on ${platform}`;
}

export const readingCut = (bound: number): number => Math.max(0, bound - STOP_MS);
export const pastBound = (what: string, bound: number): string => `${what} was still reading at the bound of ${bound} ms, less the ${STOP_MS} ms kept for the stop`;

function readOne(reader: Reader, pid: number, left: number, bound: number): Promise<ProcessReading> {
  return new Promise((done) => {
    const child = execFile(reader.path, reader.args(pid), { timeout: left, killSignal: 'SIGKILL', maxBuffer: 8 << 20, env: { PATH: '/usr/bin:/bin', LC_ALL: 'C' } }, (error, stdout, stderr) => {
      if (error && (error as { killed?: boolean }).killed) return done({ pid, no_reading: pastBound(reader.path, bound) });
      if (error && !stdout.trim()) return done({ pid, no_reading: `${reader.path} was refused: ${(stderr.trim() || error.message).split('\n')[0]}` });
      done({ pid, reader: reader.path, text: stdout });
    });
    child.on('error', () => undefined);
  });
}

export async function readStacks(pids: readonly number[], reader: Reader | string, until: number, bound: number): Promise<ProcessReading[]> {
  for (const pid of pids) try { process.kill(pid, REPORT_SIGNAL); } catch { }
  return Promise.all(pids.map((pid) => {
    const left = until - Date.now();
    if (typeof reader === 'string') return { pid, no_reading: reader };
    return left > 0 ? readOne(reader, pid, left, bound) : { pid, no_reading: pastBound(reader.path, bound) };
  }));
}
