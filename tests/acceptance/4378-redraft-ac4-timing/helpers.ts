import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { afterAll, expect } from 'vitest';
import { REPO, inconclusive, type Line } from '../220/helpers.ts';

export const HERE = dirname(fileURLToPath(import.meta.url));
export const AC4 = 'AC4 #4378.db400cb3';
export const TIMEOUT = 7_200_000;
export const WAIT_MINUTES = '60';
const RUSTUP_BIN = '/opt/homebrew/opt/rustup/bin';

export const tilde = (text: string): string => text.split(homedir()).join('~').split(tmpdir()).join('<tmp>');

function cleanEnv(): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = {};
  for (const [key, value] of Object.entries(process.env)) if (!/^(GIT_|ACCEPTANCE_)/.test(key)) env[key] = value;
  return {
    ...env,
    CARGO_INCREMENTAL: process.env['CARGO_INCREMENTAL'] ?? '0',
    CARGO_PROFILE_DEV_DEBUG: process.env['CARGO_PROFILE_DEV_DEBUG'] ?? '0',
    DEEP_LEASE_WAIT: process.env['DEEP_LEASE_WAIT'] ?? WAIT_MINUTES,
    ...(existsSync(RUSTUP_BIN) ? { PATH: `${RUSTUP_BIN}:${process.env['PATH'] ?? ''}` } : {}),
  };
}

interface Ran { status: number | null; stdout: string; stderr: string; error?: string }
function run(command: string, args: readonly string[]): Ran {
  const r = spawnSync(command, [...args], { cwd: REPO, encoding: 'utf8', maxBuffer: 1 << 30, timeout: TIMEOUT, killSignal: 'SIGKILL', env: cleanEnv() });
  return { status: r.status, stdout: r.stdout ?? '', stderr: r.stderr ?? '', ...(r.error ? { error: r.error.message } : {}) };
}
const tail = (r: Ran): string => tilde(`${r.error ?? ''}\n${r.stdout.slice(-1500)}\n${r.stderr.split('\n').filter((l) => !/Blocking waiting|Compiling|Downloaded|Downloading/.test(l)).join('\n').slice(-2500)}`.trim());

export function builtShow(profile: 'debug' | 'release'): string {
  const args = ['cargo', 'build', '--locked', ...(profile === 'release' ? ['--release'] : []), '--bin', 'deep-show', '--no-default-features', '--features', 'full'];
  const r = run(join(REPO, 'scripts', 'lease'), args);
  expect(r.status, `deep-show builds: scripts/lease ${args.join(' ')}: ${tail(r)}`).toBe(0);
  return join(resolve(REPO, process.env['CARGO_TARGET_DIR'] ?? 'target'), profile, 'deep-show');
}

const made: string[] = [];
export function scratch(): string {
  const dir = mkdtempSync(join(tmpdir(), 'deep-4378-ac4-'));
  made.push(dir);
  return dir;
}
afterAll(() => { for (const d of made.splice(0)) rmSync(d, { recursive: true, force: true }); });
export function writeJson(dir: string, name: string, value: unknown): string {
  const path = join(dir, name);
  writeFileSync(path, `${JSON.stringify(value)}\n`);
  return path;
}

export interface Readings { runs: number[]; idle: (number | null)[]; loads: { start: number; end: number }[]; counts: number[]; fingerprint?: Line; bad: string | null }
export function measuredFrames(bin: string, scenarioFile: string): Readings {
  const argv = [process.execPath, join(HERE, 'measure.ts'), bin, scenarioFile];
  const r = run(process.execPath, [join(REPO, 'scripts', 'throttle.mjs'), 'timed', '--wait', WAIT_MINUTES, '--', ...argv]);
  if (/^INCONCLUSIVE no grant/m.test(r.stdout)) inconclusive(`no timed grant within ${WAIT_MINUTES} minutes, so the frames were not timed`);
  const last = r.stdout.trim().split('\n').reverse().find((l) => l.startsWith('{'));
  expect(r.status === 0 && last !== undefined, `measure.ts ran under a timed grant: ${tail(r)}`).toBe(true);
  const readings = JSON.parse(last!) as Readings;
  expect(readings.bad, 'every timed run evaluated the live formulas\' 240 frames').toBeNull();
  return readings;
}
export async function judged(limit: number, readings: Readings, what: string): Promise<void> {
  const bench = (await import(pathToFileURL(join(REPO, 'scripts', 'benchmark.mjs')).href)) as { judgeLimit: (o: unknown) => Line };
  const verdict = bench.judgeLimit({ limit, runs: readings.runs, fingerprint: readings.fingerprint, loads: readings.loads, idle: readings.idle });
  const said = `${what}: five runs ${readings.runs.map((v) => v.toFixed(4)).join(', ')} ms (${readings.counts.join(', ')} frames each) against ${limit.toFixed(4)} ms; idle cores ${JSON.stringify(readings.idle)}; ${String(verdict['status'])}${verdict['reason'] ? `: ${String(verdict['reason'])}` : ''}`;
  console.log(`#4378 ${tilde(said)}`);
  if (verdict['status'] === 'FAIL') expect.fail(`FAIL: ${tilde(said)}`);
  if (verdict['status'] !== 'PASS') inconclusive(tilde(said));
}
