import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { loadavg } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect } from 'vitest';

export type Json = null | boolean | number | string | Json[] | { [key: string]: Json };
export type JsonObject = { [key: string]: Json };
export type Judged = { status: string; limit: number; runs: number[]; reason?: string };
export type Load = { start: number; end: number };

type Benchmark = {
  judgeLimit: (args: { limit: number; runs: number[]; fingerprint: unknown; loads: Load[]; idle: (number | null)[] }) => Judged;
  fingerprint: () => unknown;
  idleMark: () => unknown;
  idleSince: (mark: unknown) => number | null;
};

export const REPO = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const RUSTUP_BIN = '/opt/homebrew/opt/rustup/bin';
export const BUILD_MS = 3_600_000;

export const benchmark = async (): Promise<Benchmark> => (await import(join(REPO, 'scripts', 'benchmark.mjs'))) as Benchmark;

export const oneMinuteLoad = (): number => loadavg()[0] ?? Number.NaN;

export const isObject = (v: Json | undefined): v is JsonObject => typeof v === 'object' && v !== null && !Array.isArray(v);

export const shown = (v: unknown): string => (JSON.stringify(v) ?? 'undefined').slice(0, 1500);

export function buildListsBench(): string {
  const run = spawnSync(
    'sh',
    ['scripts/lease', 'cargo', 'test', '--release', '--locked', '-p', 'deep-app', '--test', 'lists_1477', '--no-run', '--message-format=json'],
    {
      cwd: REPO,
      encoding: 'utf8',
      maxBuffer: 256 * 1024 * 1024,
      timeout: BUILD_MS,
      env: { ...process.env, PATH: existsSync(RUSTUP_BIN) ? `${RUSTUP_BIN}:${process.env['PATH'] ?? ''}` : process.env['PATH'] },
    },
  );
  expect(run.error, `scripts/lease cargo test --no-run runs: ${run.error?.message}`).toBeUndefined();
  expect(run.status, `the lists_1477 bench builds in release:\n${run.stderr.slice(-4000)}`).toBe(0);
  const executable = run.stdout
    .split('\n')
    .filter((line) => line.startsWith('{'))
    .map((line) => JSON.parse(line) as JsonObject)
    .map((message) => {
      const target = message['target'];
      return message['reason'] === 'compiler-artifact' && isObject(target) && target['name'] === 'lists_1477' ? message['executable'] : null;
    })
    .find((path): path is string => typeof path === 'string');
  expect(executable, 'cargo names the lists_1477 test executable').toBeDefined();
  return executable as string;
}
