import { spawnSync } from 'node:child_process';
import { copyFileSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, afterEach, beforeAll, beforeEach, expect } from 'vitest';

export type JsonValue = null | boolean | number | string | JsonValue[] | { [key: string]: JsonValue };
export type JsonObject = { [key: string]: JsonValue };

export const REPO = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
export const SHOW = 'deep-show';

export const AC1 = '#6243.59e1d53d';
export const AC2 = '#6243.f38e4079';

export const GEO = 'geo';
export const SEED = 138;
export const CODES = ['geo.bad_grid', 'geo.grid_crs', 'geo.height_scale'] as const;
export const PARTS = ['fixtures', 'clean_rebuild', 'patch_fuzz', 'read_set', 'order', 'schedule', 'repair_loop', 'time_order', 'catalog', 'registries', 'references'] as const;
export const LEDGER = join(REPO, 'crates', 'deep-show', 'kit-ledger.json');

export const isObject = (v: JsonValue | undefined): v is JsonObject => typeof v === 'object' && v !== null && !Array.isArray(v);
export function obj(v: JsonValue | undefined, what: string): JsonObject {
  expect(isObject(v), `${what} is an object, got ${JSON.stringify(v)?.slice(0, 600)}`).toBe(true);
  return v as JsonObject;
}
export function arr(v: JsonValue | undefined, what: string): JsonValue[] {
  expect(Array.isArray(v), `${what} is an array, got ${JSON.stringify(v)?.slice(0, 600)}`).toBe(true);
  return v as JsonValue[];
}

export const BUILD_ARGS = ['build', '--locked', '--bin', SHOW];
export const BUILD_COMMAND = `cargo ${BUILD_ARGS.join(' ')}`;
const targetDir = (): string => process.env['CARGO_TARGET_DIR'] ?? join(REPO, 'target');
export const builtShow = (): string => join(targetDir(), 'debug', SHOW);

export function useTemp(): () => string {
  let dir = '';
  beforeEach(() => { dir = mkdtempSync(join(tmpdir(), 'deep-6243-')); });
  afterEach(() => { if (dir) rmSync(dir, { recursive: true, force: true }); dir = ''; });
  return () => dir;
}

export function useShow(): () => string {
  let dir = '';
  let error = '';
  let bin = '';
  beforeAll(() => {
    dir = mkdtempSync(join(tmpdir(), 'deep-6243-bin-'));
    const build = spawnSync('cargo', BUILD_ARGS, { cwd: REPO, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
    if (build.error) error = `cargo could not run: ${build.error.message}`;
    else if (build.status !== 0) error = `${BUILD_COMMAND} failed:\n${(build.stderr ?? '').split('\n').filter((l) => !/Blocking waiting|Compiling|Finished|Download/.test(l)).join('\n').slice(-4000)}`;
    else {
      bin = join(dir, SHOW);
      copyFileSync(builtShow(), bin);
    }
    // deadline: a cold debug build of deep-show takes tens of minutes; this only turns a hung cargo into a failure
  }, 5_400_000);
  afterAll(() => { if (dir) rmSync(dir, { recursive: true, force: true }); dir = ''; });
  return () => {
    expect(error, `deep-show builds as scripts/canvas-kit.mjs builds it: ${BUILD_COMMAND}`).toBe('');
    return bin;
  };
}

export function kitReply(bin: string, evidence: string, call: JsonObject, what: string): JsonObject {
  const scenario = { evidence, calls: [call] };
  const r = spawnSync(bin, ['run'], {
    cwd: REPO,
    input: `${JSON.stringify(scenario)}\n`,
    encoding: 'utf8',
    maxBuffer: 1 << 30,
    // deadline: the kit over one module runs in minutes; this only turns a hung run into a failure
    timeout: 3_000_000,
    killSignal: 'SIGKILL',
  });
  expect(r.error, `deep-show run (${what}) ran to its end: ${r.error?.message ?? ''}`).toBeUndefined();
  expect(r.status, `deep-show run (${what}) exited 0; stdout: ${(r.stdout ?? '').slice(0, 1500)}; stderr: ${(r.stderr ?? '').slice(-2000)}`).toBe(0);
  const lines = (r.stdout ?? '').split('\n').filter((l) => l !== '');
  expect(lines.length, `deep-show run (${what}): one answer line`).toBe(1);
  const answer = obj(JSON.parse(lines[0]!) as JsonValue, `deep-show run (${what}): the answer`);
  expect(answer['ok'], `deep-show run accepts ${what}: ${JSON.stringify(answer).slice(0, 2000)}`).toBe(true);
  const replies = arr(answer['replies'], 'replies');
  expect(replies.length, 'one reply for the one call').toBe(1);
  return obj(replies[0], `the kit's reply (${what})`);
}

export interface KitCase { case: string; verdict: string; fixture: string; raw: JsonObject }
export interface KitPart { part: string; verdict: string; cases: KitCase[]; failures: JsonObject[] }
export interface KitModule { module: string; digest: string; verdict: string; parts: KitPart[]; failures: JsonObject[] }

export function moduleOf(reply: JsonObject, name: string): KitModule {
  const m = arr(reply['modules'], 'kit: modules').filter(isObject).find((x) => x['module'] === name);
  expect(m, `the kit reports ${name}: ${JSON.stringify(reply).slice(0, 1500)}`).toBeDefined();
  const parts = arr(m!['parts'], `kit: ${name}.parts`).map((p, i): KitPart => {
    const part = obj(p, `kit: ${name}.parts[${i}]`);
    const cases = arr(part['cases'] ?? [], `kit: ${name}.parts[${i}].cases`).filter(isObject).map((c): KitCase => ({
      case: String(c['case']), verdict: String(c['verdict']), fixture: typeof c['fixture'] === 'string' ? c['fixture'] : '', raw: c,
    }));
    return { part: String(part['part']), verdict: String(part['verdict']), cases, failures: arr(part['failures'] ?? [], 'a part\'s failures').filter(isObject) };
  });
  return { module: name, digest: String(m!['digest']), verdict: String(m!['verdict']), parts, failures: arr(m!['failures'] ?? [], `kit: ${name}.failures`).filter(isObject) };
}

export const partOf = (m: KitModule, name: string): KitPart | undefined => m.parts.find((p) => p.part === name);
export const codeCase = (p: KitPart | undefined, code: string): KitCase | undefined => p?.cases.find((c) => c.case === `code:${code}`);
export const failuresOf = (m: KitModule, n = 8): string => [...m.failures, ...m.parts.flatMap((p) => p.failures)].slice(0, n).map((f) => JSON.stringify(f)).join(' ');
export const names = (failure: JsonObject, code: string): boolean => failure['issue_code'] === code || failure['case'] === `code:${code}`;
