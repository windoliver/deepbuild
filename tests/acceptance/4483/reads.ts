import { syncBuiltinESMExports } from 'node:module';
import { spawn, type ChildProcess } from 'node:child_process';
import { once } from 'node:events';
import { mkdtempSync, realpathSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';

export const C1 = '#4483.2b9b19aa';
export const C2 = '#4483.71e64d8e';
export const REPO = realpathSync(join(import.meta.dirname, '../../..'));
export const FORBIDDEN = ['ps', 'lsof', 'sysctl'];

const seen: string[][] = [];
let recording = false;
const cp = process.getBuiltinModule('node:child_process');
const prototype = cp.ChildProcess.prototype as ChildProcess & { spawn(options: { file: string; args?: string[] }): unknown };
const asyncSpawn = prototype.spawn;
prototype.spawn = function (this: ChildProcess, options: { file: string; args?: string[] }) {
  if (recording) seen.push([options.file, ...(options.args ?? []).slice(1)]);
  return asyncSpawn.call(this, options);
};
for (const name of ['spawnSync', 'execFileSync', 'execSync'] as const) {
  const real = cp[name] as (...args: unknown[]) => unknown;
  (cp as Record<string, unknown>)[name] = (file: string, args?: unknown, ...rest: unknown[]) => {
    if (recording) seen.push([file, ...(Array.isArray(args) ? args.map(String) : [])]);
    return real(file, args, ...rest);
  };
}
syncBuiltinESMExports();

export const namesProgram = (argv: readonly string[], names: readonly string[]): boolean =>
  argv.some((word) => word.split(/[\s;&|()`'"]+/).some((token) => names.includes(basename(token))));

export async function spawnsDuring<T>(read: () => Promise<T> | T): Promise<{ value: T; forbidden: string[][] }> {
  seen.length = 0;
  recording = true;
  try {
    const value = await read();
    return { value, forbidden: seen.filter((argv) => namesProgram(argv, FORBIDDEN)).map((argv) => [...argv]) };
  } finally {
    recording = false;
  }
}

const started: ChildProcess[] = [];
export async function startSleeper(options: { cwd?: string; token?: string } = {}): Promise<number> {
  const child = spawn(process.execPath, ['-e', 'setTimeout(() => {}, 120_000)'], {
    detached: true, stdio: 'ignore', cwd: options.cwd,
    env: { PATH: '/usr/bin:/bin', ...(options.token === undefined ? {} : { DEEP_RUN_TOKEN: options.token }) },
  });
  await once(child, 'spawn');
  started.push(child);
  return child.pid!;
}
export async function reapedPid(): Promise<number> {
  const child = spawn('/usr/bin/true', [], { stdio: 'ignore' });
  await once(child, 'exit');
  return child.pid!;
}
export function stopSleepers(): void {
  for (const child of started.splice(0)) if (child.exitCode === null) child.kill('SIGKILL');
}
export const freshFolder = (): string => realpathSync(mkdtempSync(join(tmpdir(), 'deep-4483-')));

export async function memoryPressureThroughTheQueue(): Promise<Record<string, unknown>> {
  delete process.env.DEEP_TEST_MEMORY_PRESSURE_FILE;
  const { HeavyQueue } = await import('../../../packages/hub/src/heavy.ts');
  const queue = new HeavyQueue({
    table: {
      ask: async () => ({ status: 'refused', reason: 'held', holders: [], message: 'held by this test', resource: { kind: 'cpu.slot', key: 'acceptance-4483' } }),
      leases: async () => [],
    } as never,
    slow: 'acceptance-4483-slow', now: Date.now, append: async () => '', worktreeOf: () => undefined, agentOf: () => undefined, free: () => Infinity,
  });
  return queue.wait({ command: 'acceptance-4483', cwd: REPO, kinds: [] }, { pid: process.pid, start: '' }, async () => undefined);
}
