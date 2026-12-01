// Test-side tools for #1821's criterion 2 (README): `deep-show` built once with the `full` build set (which holds
// scene3d and media), `deep-show run` with one scenario, and the reply shapes this suite reads from its `registry`,
// `manifest` and `kit` calls. Nothing here stands in for the seal, the manifest or the kit: every verdict read here is
// the binary's own. Safety: the binary and each evidence store live under the OS temp folder and are removed after
// use; no network, no secret.

import { copyFileSync, mkdtempSync, rmSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, afterEach, beforeAll, beforeEach, expect } from 'vitest';

export type JsonValue = null | boolean | number | string | JsonValue[] | { [key: string]: JsonValue };
export type JsonObject = { [key: string]: JsonValue };

const HERE = dirname(fileURLToPath(import.meta.url));
/** The checkout root (tests/acceptance/1821-redraft-ac2 is three levels down). */
export const REPO = join(HERE, '..', '..', '..');
const SHOW = 'deep-show';
const exe = (name: string): string => (process.platform === 'win32' ? `${name}.exe` : name);
const targetDir = (): string => (process.env['CARGO_TARGET_DIR'] ? resolve(REPO, process.env['CARGO_TARGET_DIR']) : join(REPO, 'target'));
export const SLOW = 3_600_000;

export const isObject = (v: JsonValue | undefined): v is JsonObject => typeof v === 'object' && v !== null && !Array.isArray(v);
export const show = (v: unknown, n = 1500): string => (JSON.stringify(v) ?? 'undefined').slice(0, n);
export function obj(v: JsonValue | undefined, what: string): JsonObject {
  expect(isObject(v), `${what} is an object, got ${show(v)}`).toBe(true);
  return v as JsonObject;
}
export function arr(v: JsonValue | undefined, what: string): JsonValue[] {
  expect(Array.isArray(v), `${what} is an array, got ${show(v)}`).toBe(true);
  return v as JsonValue[];
}
export function str(v: JsonValue | undefined, what: string): string {
  expect(typeof v, `${what} is a string, got ${show(v)}`).toBe('string');
  return v as string;
}
export const strs = (v: JsonValue | undefined, what: string): string[] => arr(v, what).map((x, i) => str(x, `${what}[${i}]`));

/** `cargo build --locked --bin deep-show --no-default-features --features full`, copied out of target/; '' or cargo's error. */
function buildFull(to: string): string {
  const args = ['build', '--locked', '--bin', SHOW, '--no-default-features', '--features', 'full'];
  const r = spawnSync('cargo', args, { cwd: REPO, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  if (r.error) return `BLOCKED: cargo could not run: ${r.error.message}`;
  if (r.status !== 0) return `cargo ${args.join(' ')} failed:\n${r.stderr.split('\n').filter((l) => !/Blocking waiting|Compiling|Finished|Download/.test(l)).join('\n')}`;
  copyFileSync(join(targetDir(), 'debug', exe(SHOW)), to);
  return '';
}

/** The `full` build, made once before the file's tests; a test that uses it fails with cargo's error when it didn't build. */
export function useFullBuild(): () => string {
  let dir = '';
  let bin = '';
  let error = 'the build never ran';
  beforeAll(() => {
    dir = mkdtempSync(join(tmpdir(), 'deep-1821-ac2-bin-'));
    bin = join(dir, `${SHOW}-full`);
    error = buildFull(bin);
  }, SLOW);
  afterAll(() => { if (dir) rmSync(dir, { recursive: true, force: true }); dir = ''; });
  return () => {
    expect(error, `the binary builds: ${SHOW} with the full build set`).toBe('');
    return bin;
  };
}

/** A temporary evidence store per test, removed after it. */
export function useDir(): () => string {
  let dir = '';
  beforeEach(() => { dir = mkdtempSync(join(tmpdir(), 'deep-1821-ac2-')); });
  afterEach(() => { if (dir) rmSync(dir, { recursive: true, force: true }); dir = ''; });
  return () => dir;
}

const SESSION = { id: 'sess-bell', thread: 'thread-bell', name: 'Claude Code: media bell', process: { pid: 4100, start: 1_000 } };
const PROCESSES: JsonObject[] = [{ pid: 1, ppid: 0, start: 0 }, { pid: 3001, ppid: 1, start: 110 }, { pid: 4100, ppid: 3001, start: 1_000 }];
const DOC = '01JB1821B00000000000000001';

/** One scenario: one agent session, one document in one panel, and the calls. */
export function scenario(evidence: string, calls: JsonObject[]): JsonObject {
  return {
    evidence,
    sessions: { [SESSION.id]: { thread: SESSION.thread, name: SESSION.name, process: SESSION.process } },
    processes: PROCESSES,
    panels: { main: { rect: [0, 0, 800, 600] } },
    docs: { [DOC]: { panel: 'main' } },
    calls,
  };
}

/** `deep-show run` with one scenario: exit 0, one line `{"ok": true, "replies": [...]}`, one reply per call. */
export function run(bin: string, sc: JsonObject): JsonObject[] {
  const r = spawnSync(bin, ['run'], { cwd: REPO, input: `${JSON.stringify(sc)}\n`, encoding: 'utf8', maxBuffer: 1024 * 1024 * 1024, timeout: SLOW, killSignal: 'SIGKILL' });
  const timedOut = (r.error as NodeJS.ErrnoException | undefined)?.code === 'ETIMEDOUT';
  expect(timedOut, `${SHOW} run finished within ${SLOW / 60_000} min`).toBe(false);
  if (r.error) throw Error(`${SHOW} run: ${r.error.message}`);
  const stdout = r.stdout ?? '';
  expect(r.status, `${SHOW} run exits 0 (${r.signal ?? 'no signal'}); stdout: ${stdout.slice(0, 1500)}; stderr: ${(r.stderr ?? '').slice(-1500)}`).toBe(0);
  const lines = stdout.split('\n').filter((l) => l !== '');
  expect(lines.length, `${SHOW} run writes one line for its one scenario: ${stdout.slice(0, 1500)}`).toBe(1);
  let parsed: JsonValue;
  try { parsed = JSON.parse(lines[0]!) as JsonValue; } catch { return expect.fail(`${SHOW} run's line is JSON: ${lines[0]!.slice(0, 1500)}`); }
  const out = obj(parsed, `${SHOW} run: the answer`);
  expect(out['ok'], `${SHOW} run accepted the scenario: ${show(out)}`).toBe(true);
  const replies = arr(out['replies'], 'run: replies').map((x, i) => obj(x, `run: replies[${i}]`));
  expect(replies.length, 'run: one reply per call').toBe(sc['calls'] && Array.isArray(sc['calls']) ? sc['calls'].length : -1);
  return replies;
}

/** The `kit` call over the named modules, with fewer patch sequences and param sets than its defaults (as #499's suite runs it). */
export const kitCall = (modules: string[]): JsonObject => ({ call: 'kit', modules, sequences: 100, param_sets: 50 });

export interface KitCase { part: string; case: string; verdict: string; fixture: string | undefined; raw: JsonObject }
export interface KitModule { verdict: string; parts: { part: string; verdict: string; cases: KitCase[]; failures: JsonObject[] }[]; failures: JsonObject[] }

/** One module's entry in the kit's reply: `modules[]` of `{module, verdict, parts[{part, verdict, cases[{case, verdict, fixture?}], failures}], failures}`. */
export function kitModule(reply: JsonObject, name: string): KitModule {
  const list = arr(reply['modules'], 'kit: modules').map((m, i) => obj(m, `kit: modules[${i}]`));
  const m = list.find((x) => x['module'] === name);
  expect(m, `the kit's reply holds module ${name}; it holds ${list.map((x) => String(x['module'])).join(', ')}`).toBeDefined();
  const failures = (v: JsonValue | undefined, w: string): JsonObject[] => arr(v ?? [], w).map((f, j) => obj(f, `${w}[${j}]`));
  return {
    verdict: str(m!['verdict'], `${name}.verdict`),
    failures: failures(m!['failures'], `${name}.failures`),
    parts: arr(m!['parts'], `${name}.parts`).map((p, j) => {
      const po = obj(p, `${name}.parts[${j}]`);
      const part = str(po['part'], `${name}.parts[${j}].part`);
      return {
        part,
        verdict: str(po['verdict'], `${name}.${part}.verdict`),
        failures: failures(po['failures'], `${name}.${part}.failures`),
        cases: arr(po['cases'], `${name}.${part}.cases`).map((c, k) => {
          const co = obj(c, `${name}.${part}.cases[${k}]`);
          return { part, case: str(co['case'], `${name}.${part}.cases[${k}].case`), verdict: str(co['verdict'], `${name}.${part}.cases[${k}].verdict`), fixture: typeof co['fixture'] === 'string' ? co['fixture'] : undefined, raw: co };
        }),
      };
    }),
  };
}
