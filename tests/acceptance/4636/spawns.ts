import { syncBuiltinESMExports } from 'node:module';
import type { ChildProcess, SpawnOptions } from 'node:child_process';
import { realpathSync } from 'node:fs';
import { basename, join, resolve } from 'node:path';

export const REPO = realpathSync(join(import.meta.dirname, '../../..'));
export const WORK = join(REPO, 'target/acceptance-4636');
export const withoutGit = (env: NodeJS.ProcessEnv = process.env): NodeJS.ProcessEnv => Object.fromEntries(Object.entries(env).filter(([name]) => !name.startsWith('GIT_')));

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

export interface Finished { status: number | null; signal: NodeJS.Signals | null; stdout: string; stderr: string; error?: Error }
export function runToTheEnd(file: string, args: string[], options: SpawnOptions = {}): Promise<Finished> {
  return new Promise((done) => {
    const child = cp.spawn(file, args, { ...options, stdio: ['ignore', 'pipe', 'pipe'] });
    let stdout = '';
    let stderr = '';
    child.stdout?.setEncoding('utf8').on('data', (chunk: string) => { stdout += chunk; });
    child.stderr?.setEncoding('utf8').on('data', (chunk: string) => { stderr += chunk; });
    child.on('error', (error) => done({ status: null, signal: null, stdout, stderr, error }));
    child.on('close', (status, signal) => done({ status, signal, stdout, stderr }));
  });
}

export async function spawnsDuring<T>(read: () => Promise<T> | T): Promise<{ settled: PromiseSettledResult<T>; spawned: string[][] }> {
  seen.length = 0;
  recording = true;
  try {
    const [settled] = await Promise.allSettled([(async () => read())()]);
    return { settled: settled!, spawned: seen.map((argv) => [...argv]) };
  } finally {
    recording = false;
  }
}

export const namesProgram = (argv: readonly string[], names: readonly string[]): boolean =>
  argv.some((word) => word.split(/[\s;&|()`'"]+/).some((token) => names.includes(basename(token))));

const realOrResolved = (path: string): string => {
  try {
    return realpathSync(path);
  } catch {
    return resolve(path);
  }
};
const HELPER = realOrResolved(join(REPO, 'packages/supervisor/dist/helper'));
export const besidesTheHelper = (spawned: readonly string[][]): string[][] => spawned.filter(([file = '']) => realOrResolved(file) !== HELPER);
