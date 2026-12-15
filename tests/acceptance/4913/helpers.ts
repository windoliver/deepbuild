import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, realpathSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, expect } from 'vitest';

export type JsonValue = null | boolean | number | string | JsonValue[] | { [key: string]: JsonValue };
export type JsonObject = { [key: string]: JsonValue };

export const REPO = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
export const KIND = 'mark.bar@1';
export const PARAMS = ['anchor', 'offset', 'fill', 'hide_at', 'role'];
export const UNIT_TEST = 'bars::tests::a_bar_draws_over_the_damaged_unit_only';

export const isObject = (v: unknown): v is JsonObject => typeof v === 'object' && v !== null && !Array.isArray(v);
export const show = (v: unknown, n = 1500): string => (JSON.stringify(v) ?? 'undefined').slice(0, n);

export interface CargoRun { status: number | null; stdout: string; stderr: string; error?: string }
export function cargo(args: string[]): CargoRun {
  const env: NodeJS.ProcessEnv = { ...process.env, CARGO_INCREMENTAL: process.env['CARGO_INCREMENTAL'] ?? '0', CARGO_PROFILE_DEV_DEBUG: process.env['CARGO_PROFILE_DEV_DEBUG'] ?? '0' };
  delete env['CARGO_TARGET_DIR'];
  const r = spawnSync('cargo', args, { cwd: REPO, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024, env });
  return { status: r.status, stdout: r.stdout ?? '', stderr: r.stderr ?? '', ...(r.error ? { error: r.error.message } : {}) };
}
export const cargoErrors = (r: CargoRun): string =>
  (r.error ?? '') + r.stderr.split('\n').filter((l) => !/Blocking waiting|Compiling|Finished|Downloaded|Downloading|Locking|Updating|Running/.test(l)).join('\n').slice(-4000);

const made: string[] = [];
export function useDeepShow(): () => string {
  let error = 'not built';
  beforeAll(() => {
    const r = cargo(['build', '--locked', '--bin', 'deep-show']);
    error = r.status === 0 ? '' : `cargo build --locked --bin deep-show failed:\n${cargoErrors(r)}`;
  }, 7_200_000);
  afterAll(() => { for (const d of made.splice(0)) rmSync(d, { recursive: true, force: true }); });
  return () => {
    expect(error, 'the full deep-show builds').toBe('');
    const bin = join(REPO, 'target', 'debug', 'deep-show');
    expect(existsSync(bin) && statSync(bin).isFile(), `${bin} is built`).toBe(true);
    return bin;
  };
}

export function kinds(bin: string, call: JsonObject): JsonObject {
  const evidence = realpathSync(mkdtempSync(join(tmpdir(), 'dh4913-')));
  made.push(evidence);
  const input = `${JSON.stringify({ evidence, calls: [{ call: 'deep_kinds', ...call }] })}\n`;
  const r = spawnSync(bin, ['run'], { cwd: REPO, input, encoding: 'utf8', maxBuffer: 512 * 1024 * 1024, timeout: 1_200_000, killSignal: 'SIGKILL' });
  expect(r.error, `deep-show run finished: ${String(r.error)}`).toBeUndefined();
  expect(r.status, `deep-show run exits 0; stderr: ${(r.stderr ?? '').slice(-1500)}`).toBe(0);
  const lines = (r.stdout ?? '').split('\n').filter((l) => l !== '');
  expect(lines.length, `one output line: ${(r.stdout ?? '').slice(0, 1500)}`).toBe(1);
  const out = JSON.parse(lines[0]!) as JsonValue;
  expect(isObject(out) && out['ok'] === true, `deep-show run took the scenario: ${show(out)}`).toBe(true);
  const replies = (out as JsonObject)['replies'];
  expect(Array.isArray(replies) && replies.length === 1 && isObject(replies[0]), `one reply: ${show(replies)}`).toBe(true);
  return (replies as JsonObject[])[0]!;
}
