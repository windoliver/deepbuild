import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { accessSync, constants, copyFileSync, existsSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { delimiter, dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, afterEach, beforeAll, beforeEach, expect } from 'vitest';
import { PLAIN_LOOK, type JsonObject, type JsonValue } from '../486-redraft-2142/helpers.ts';
import { RELIEF, RELIEF_OP, reliefDoc, reliefOperator } from '../486-redraft-2142/relief.ts';

const REPO = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const MIB = 1024 * 1024;

export const shown = (v: JsonValue | undefined): string => JSON.stringify(v)?.slice(0, 2000) ?? 'undefined';
export const isObject = (v: JsonValue | undefined): v is JsonObject => typeof v === 'object' && v !== null && !Array.isArray(v);
export function none(problems: readonly string[], what: string): void {
  expect(problems, `${what}:\n  ${problems.slice(0, 40).join('\n  ')}`).toEqual([]);
}
export function inconclusive(reason: string): never {
  expect.fail(`INCONCLUSIVE: ${reason}; this is not a pass`);
}
export function requireMetal(): void {
  if (process.platform !== 'darwin') inconclusive(`the GPU layer draws these pixels on macOS's Metal device; this is ${process.platform}`);
}

const PINNED = join(homedir(), '.rustup', 'toolchains', '1.99.1-aarch64-apple-darwin', 'bin');
const BUILD = ['cargo', 'build', '--locked', '--bin', 'deep-gpu'];
const LEASE_WAIT_MINUTES = Number(process.env['DEEP_LEASE_WAIT'] ?? '90');
const BUILD_TIMEOUT = (LEASE_WAIT_MINUTES + 60) * 60_000;
export const TIMEOUT = 3_600_000;
const runnable = (path: string): boolean => { try { accessSync(path, constants.X_OK); return true; } catch { return false; } };
const targetDir = (): string => (process.env['CARGO_TARGET_DIR'] ? resolve(REPO, process.env['CARGO_TARGET_DIR']) : join(REPO, 'target'));
function leasedBuild(): string {
  const env: NodeJS.ProcessEnv = {
    ...process.env, NO_COLOR: '1', DEEP_LEASE_WAIT: String(LEASE_WAIT_MINUTES),
    PATH: [...(existsSync(PINNED) ? [PINNED] : []), process.env['PATH'] ?? ''].join(delimiter),
    CARGO_INCREMENTAL: process.env['CARGO_INCREMENTAL'] ?? '0', CARGO_PROFILE_DEV_DEBUG: process.env['CARGO_PROFILE_DEV_DEBUG'] ?? '0',
  };
  const run = spawnSync('sh', [join(REPO, 'scripts', 'lease'), ...BUILD], { cwd: REPO, encoding: 'utf8', maxBuffer: 64 * MIB, env });
  if (run.error) return `scripts/lease ${BUILD.join(' ')} could not run: ${run.error.message}`;
  if (run.status !== 0) return `scripts/lease ${BUILD.join(' ')} exited ${run.status}:\n${(run.stderr ?? '').split('\n').filter((l) => !/Blocking waiting|Compiling|Checking|Finished|Downloaded|Downloading|Updating|Locking/.test(l)).join('\n').slice(-4000)}`;
  return '';
}

export function useGpu(): () => string {
  let dir = '';
  let problem = 'deep-gpu was not built';
  beforeAll(() => {
    dir = mkdtempSync(join(tmpdir(), 'deep-5610-bin-'));
    const supplied = process.env['DEEP_BIN_DIR'];
    problem = supplied ? '' : leasedBuild();
    const from = join(supplied ? resolve(supplied) : join(targetDir(), 'debug'), 'deep-gpu');
    if (problem === '' && runnable(from)) copyFileSync(from, join(dir, 'deep-gpu'));
    else if (problem === '') problem = `BLOCKED: no deep-gpu to run at ${from}`;
  }, BUILD_TIMEOUT);
  afterAll(() => { if (dir) rmSync(dir, { recursive: true, force: true }); dir = ''; });
  return () => {
    if (problem.startsWith('BLOCKED:')) expect.fail(`${problem}; this is not a pass`);
    expect(problem, `deep-gpu builds: scripts/lease ${BUILD.join(' ')}`).toBe('');
    return join(dir, 'deep-gpu');
  };
}
export function useDir(): () => string {
  let dir = '';
  beforeEach(() => { dir = mkdtempSync(join(tmpdir(), 'deep-5610-')); });
  afterEach(() => { if (dir) rmSync(dir, { recursive: true, force: true }); dir = ''; });
  return () => dir;
}

export const PLANTED_BODY = 'bump_unbounded';
export const CALL = 'bump_call';

export function cheap(op: JsonObject): JsonObject {
  const params = op['params'] as JsonObject;
  return { ...op, params: { ...params, cost: { ns_per_px: 0.25 } } };
}
export const RELIEF_SUN = RELIEF.suns[0]!;
export function reliefPayload(): JsonObject {
  const doc = reliefDoc('relief-check', RELIEF_OP, cheap(reliefOperator()), RELIEF_SUN);
  const out = JSON.parse(JSON.stringify(doc)) as JsonObject;
  delete out['id'];
  delete out['layers'];
  for (const item of Object.values(out['items'] as JsonObject)) delete (item as JsonObject)['layer'];
  return out;
}

export function liveRow(bin: string, out: string, session: string, doc: JsonObject, planted?: string): JsonObject {
  const path = join(out, `${session}.json`);
  writeFileSync(path, JSON.stringify(doc));
  const call: JsonObject = { call: 'live', look: PLAIN_LOOK, fps: 30, frames: 2, sessions: [{ session, doc: path, size: RELIEF.size, writer: 'agent:sess-5610' }], events: [] };
  const args = ['run', '--backend', 'noop', ...(planted ? ['--planted', planted] : [])];
  const name = `deep-gpu ${args.join(' ')}`;
  const run = spawnSync(bin, args, { cwd: REPO, input: `${JSON.stringify({ out, calls: [call] })}\n`, encoding: 'utf8', maxBuffer: 256 * MIB, timeout: 1_200_000, killSignal: 'SIGKILL' });
  if ((run.error as NodeJS.ErrnoException | undefined)?.code === 'ETIMEDOUT') expect.fail(`INCONCLUSIVE: ${name} had not ended after 1,200 s and was stopped; this is not a pass`);
  if (run.error) throw Error(`${name}: ${run.error.message}`);
  const stdout = run.stdout ?? '';
  expect(run.status, `${name} exited 0 (${run.signal ?? 'no signal'}); stdout: ${stdout.slice(0, 1500)}; stderr: ${(run.stderr ?? '').slice(-3000)}`).toBe(0);
  const lines = stdout.split('\n').filter((l) => l !== '');
  expect(lines.length, `${name}: one answer line for the one scenario line`).toBe(1);
  const answer = JSON.parse(lines[0]!) as JsonObject;
  expect(answer['ok'], `${name} took the scenario: ${shown(answer)}`).toBe(true);
  const replies = Array.isArray(answer['replies']) ? answer['replies'].filter(isObject) : [];
  expect(replies.length, `${name}: one reply for the one call: ${shown(answer)}`).toBe(1);
  const reply = replies[0]!;
  expect(reply['code'], `${name} answered the live call rather than refusing it: ${shown(reply)}`).toBeUndefined();
  const rows = Array.isArray(reply['sessions']) ? reply['sessions'].filter(isObject) : [];
  const row = rows.find((r) => r['session'] === session);
  expect(row, `${name}: the live reply has a row for ${session}: ${shown(reply['sessions'])}`).toBeDefined();
  return row!;
}
export const issuesOf = (row: JsonObject): JsonObject[] => (Array.isArray(row['issues']) ? row['issues'].filter(isObject) : []);
const BODY_STEP = new RegExp(`(?:^|[^A-Za-z0-9_])(${CALL}__[A-Za-z0-9_]+)(?:$|[^A-Za-z0-9_])`);
export function bodyStepNamed(issue: JsonObject): string | null {
  for (const k of ['step', 'path', 'what', 'message']) {
    const v = issue[k];
    const m = typeof v === 'string' ? BODY_STEP.exec(v) : null;
    if (m) return m[1]!;
  }
  return null;
}

const sha256 = (bytes: Uint8Array): string => createHash('sha256').update(bytes).digest('hex');
export function unchanged(pins: Record<string, string>): string[] {
  return Object.entries(pins).flatMap(([path, want]) => {
    const file = join(REPO, path);
    if (!existsSync(file)) return [`${path} is gone; the base holds it (SHA-256 ${want})`];
    const got = sha256(readFileSync(file));
    return got === want ? [] : [`${path} changed: its SHA-256 is ${got}, the base's ${want}`];
  });
}

export interface Ran { file: string; name: string; status: string; message: string }
export interface SuiteRun { tests: Ran[]; fileErrors: string[]; missing: string[]; seconds: number }
export function runSuites(files: readonly string[]): SuiteRun {
  const dir = mkdtempSync(join(tmpdir(), 'deep-5610-suites-'));
  try {
    const report = join(dir, 'report.json');
    const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => !k.startsWith('VITEST') && k !== 'DEEP_PROOF_VITEST_REPORT')) as NodeJS.ProcessEnv;
    const started = Date.now();
    const run = spawnSync(process.execPath, [join(REPO, 'node_modules', 'vitest', 'vitest.mjs'), 'run', '--no-file-parallelism', '--reporter=json', `--outputFile.json=${report}`, ...files], {
      cwd: REPO, env, encoding: 'utf8', maxBuffer: 512 * MIB, timeout: 3 * 3_600_000, killSignal: 'SIGKILL',
    });
    const seconds = Math.round((Date.now() - started) / 1000);
    if ((run.error as NodeJS.ErrnoException | undefined)?.code === 'ETIMEDOUT') expect.fail(`INCONCLUSIVE: vitest on ${files.join(', ')} had not ended after 3 hours and was stopped; this is not a pass`);
    expect(existsSync(report), `vitest on ${files.join(', ')} wrote its JSON report (exit ${run.status}); its output ends:\n${(run.stdout ?? '').slice(-2000)}\n${(run.stderr ?? '').slice(-2000)}`).toBe(true);
    const json = JSON.parse(readFileSync(report, 'utf8')) as { testResults?: { name: string; status: string; message?: string; assertionResults?: { ancestorTitles: string[]; title: string; status: string; failureMessages?: string[] }[] }[] };
    const tests: Ran[] = []; const fileErrors: string[] = []; const seen = new Set<string>();
    for (const f of json.testResults ?? []) {
      const file = relative(realpathSync(REPO), realpathSync(f.name));
      seen.add(file);
      const results = f.assertionResults ?? [];
      if (f.status === 'failed' && !results.some((t) => t.status === 'failed')) fileErrors.push(`${file} failed outside its tests: ${(f.message ?? '').split('\n')[0]}`);
      for (const t of results) tests.push({ file, name: [...t.ancestorTitles, t.title].join(' › '), status: t.status, message: (t.failureMessages?.[0] ?? '').split('\n').filter(Boolean).slice(0, 3).join(' / ') });
    }
    return { tests, fileErrors, missing: files.filter((f) => !seen.has(f)), seconds };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}
