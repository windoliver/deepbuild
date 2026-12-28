import { spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, expect } from 'vitest';
import { AT, FPS, FRAME, SEED, TARGET, VIEW, type Feature, type Fixture, type JsonObject, type JsonValue } from './fixture.ts';

export const REPO = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const BIN = 'deep-gpu';
export const TIMEOUT = 3_600_000;
export const RECT_SUITE = 'tests/acceptance/458/views/rect';

export const AC = {
  1: 'AC1 #5824.6ceecef4',
  2: 'AC2 #5824.3686892b',
} as const;

export type Planted = 'unplaced_guard_passes_local_tone' | 'unplaced_guard_refuses_dof';

const TARGETS = ['final', 'linear', 'ids', 'normal', 'depth', 'velocity'] as const;
const DRAWS = ['alone', 'seeded', 'rectangle'] as const;

const isObject = (v: JsonValue | undefined): v is JsonObject => typeof v === 'object' && v !== null && !Array.isArray(v);
const show = (v: unknown, n = 400): string => (JSON.stringify(v) ?? 'undefined').slice(0, n);

export function blocked(reason: string): never {
  return expect.fail(`BLOCKED: ${reason}; this is not a pass`);
}
export function requireGpu(): void {
  if (process.platform !== 'darwin') blocked(`view_rectangle draws on the reference Mac's Metal GPU; this is ${process.platform}`);
}
export function none(failures: readonly string[], what: string): void {
  expect(failures, `${what}:\n  ${failures.join('\n  ')}`).toEqual([]);
}
export function failsNaming(failures: readonly string[], named: RegExp, what: string): void {
  expect(failures.length, `${what}: the check fails the planted program`).toBeGreaterThan(0);
  expect(failures.some((f) => named.test(f)), `${what}: a failure reads ${named}; the failures:\n  ${failures.join('\n  ')}`).toBe(true);
}

function cargoBuild(to: string): string {
  const args = ['build', '--locked', '--bin', BIN];
  const env = { ...process.env, CARGO_INCREMENTAL: '0', CARGO_PROFILE_DEV_DEBUG: '0' };
  const r = spawnSync('cargo', args, { cwd: REPO, env, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  if (r.error) return `cargo could not run: ${r.error.message}`;
  if (r.status !== 0) return `cargo ${args.join(' ')} failed:\n${r.stderr.slice(-4000)}`;
  const target = process.env['CARGO_TARGET_DIR'] ? resolve(REPO, process.env['CARGO_TARGET_DIR']) : join(REPO, 'target');
  copyFileSync(join(target, 'debug', BIN), to);
  return '';
}
export function useGpu(): () => string {
  let dir = '';
  let error = 'the build did not run';
  beforeAll(() => {
    dir = mkdtempSync(join(tmpdir(), 'deep-5824-bin-'));
    error = cargoBuild(join(dir, BIN));
  }, TIMEOUT);
  afterAll(() => { if (dir) rmSync(dir, { recursive: true, force: true }); });
  return () => {
    expect(error, `the binary builds: cargo build --locked --bin ${BIN}`).toBe('');
    return join(dir, BIN);
  };
}

export interface Drawn { what: string; said: string; reply: JsonObject | null; written: string[] }

function parsed(line: string): JsonValue | null {
  try {
    return JSON.parse(line) as JsonValue;
  } catch {
    return null;
  }
}

export function drawIntoRectangle(bin: string, fixture: Fixture, planted?: Planted): Drawn {
  const dir = mkdtempSync(join(tmpdir(), 'deep-5824-'));
  try {
    const doc = join(dir, 'doc.json');
    writeFileSync(doc, JSON.stringify(fixture.doc));
    const out = join(dir, 'out');
    mkdirSync(out);
    const call = { call: 'view_rectangle', doc, look: fixture.look, size: [...VIEW], fps: FPS, from: FRAME, target: [...TARGET], at: [...AT], seed: SEED };
    const args = ['run', ...(planted ? ['--planted', planted] : [])];
    const r = spawnSync(bin, args, { cwd: REPO, input: `${JSON.stringify({ out, calls: [call] })}\n`, encoding: 'utf8', maxBuffer: 1024 * 1024 * 1024, timeout: TIMEOUT, killSignal: 'SIGKILL' });
    const what = `${fixture.what}${planted ? ` (--planted ${planted})` : ''}`;
    const lines = (r.stdout ?? '').split('\n').filter((l) => l !== '');
    const answer = lines.length === 1 ? parsed(lines[0]!) : null;
    const replies = isObject(answer) && answer['ok'] === true && Array.isArray(answer['replies']) ? answer['replies'] : [];
    const reply = replies.length === 1 && isObject(replies[0]) ? replies[0] : null;
    if (isObject(answer) && ['no_device', 'unsupported_platform'].includes(answer['code'] as string)) blocked(`${what}: no GPU to draw on here: ${show(answer)}`);
    if (reply?.['code'] === 'unsupported_platform') blocked(`${what}: no GPU to draw on here: ${show(reply)}`);
    const said = `deep-gpu ${args.join(' ')} exited ${r.status ?? r.signal}, answering ${show(answer ?? r.stdout)}${r.status === 0 ? '' : `; stderr: ${(r.stderr ?? '').slice(-600)}`}`;
    return { what, said, reply, written: readdirSync(out) };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

function answerOf(reply: JsonObject): string {
  if (reply['code'] === undefined) return `answered with ${Object.keys(reply).join(', ')}`;
  return `refused with ${show(reply['code'])}${reply['pass'] === undefined ? '' : ` naming ${show(reply['pass'])}`}: ${show(reply['reason'], 300)}`;
}

export function refusalFailures(drawn: Drawn, feature: Feature): string[] {
  const wanted = `refused with "unplaced_pass" naming "${feature.pass}"`;
  if (drawn.reply === null) return [`${drawn.what}: ${drawn.said}; it should be ${wanted}`];
  const failures: string[] = [];
  const r = drawn.reply;
  if (r['code'] !== 'unplaced_pass' || r['pass'] !== feature.pass) failures.push(`${drawn.what}: ${answerOf(r)}; it should be ${wanted}`);
  else if (typeof r['reason'] !== 'string' || r['reason'] === '') failures.push(`${drawn.what}: refused naming "${feature.pass}" with no reason text: ${show(r)}`);
  if (drawn.written.length > 0) failures.push(`${drawn.what}: wrote ${drawn.written.length} files into out (${drawn.written.slice(0, 3).join(', ')}…); a refusal naming "${feature.pass}" writes none`);
  return failures;
}

export function answerFailures(drawn: Drawn): string[] {
  if (drawn.reply === null) return [`${drawn.what}: ${drawn.said}; it should answer`];
  if (drawn.reply['code'] !== undefined) return [`${drawn.what}: ${answerOf(drawn.reply)}; it should answer`];
  const failures: string[] = [];
  for (const draw of DRAWS) {
    const targets = drawn.reply[draw];
    for (const name of TARGETS) {
      const sha = isObject(targets) ? targets[name] : undefined;
      if (typeof sha !== 'string' || !drawn.written.some((f) => f.startsWith(`${sha}.`))) failures.push(`${drawn.what}: ${draw}.${name} names no file the call wrote: ${show(sha)}`);
    }
  }
  return failures;
}

export interface SuiteRun { passed: number; total: number; failed: string[]; said: string }

export function runRectSuite(): SuiteRun {
  const dir = mkdtempSync(join(tmpdir(), 'deep-5824-458-'));
  try {
    const report = join(dir, 'report.json');
    const r = spawnSync('npx', ['vitest', 'run', '--root', RECT_SUITE, '--no-file-parallelism', '--reporter=json', `--outputFile=${report}`], {
      cwd: REPO, encoding: 'utf8', env: { ...process.env, NO_COLOR: '1', CARGO_INCREMENTAL: '0', CARGO_PROFILE_DEV_DEBUG: '0' }, maxBuffer: 256 * 1024 * 1024, timeout: TIMEOUT, killSignal: 'SIGKILL',
    });
    const said = `npx vitest run --root ${RECT_SUITE} exited ${r.status ?? r.signal}: ${(r.stderr ?? '').slice(-1500)}`;
    if (!existsSync(report)) return { passed: 0, total: 0, failed: [], said };
    const json = JSON.parse(readFileSync(report, 'utf8')) as { numPassedTests: number; numTotalTests: number; testResults: { assertionResults: { fullName: string; status: string; failureMessages: string[] }[] }[] };
    const failed = json.testResults.flatMap((f) => f.assertionResults.filter((t) => t.status !== 'passed').map((t) => `${t.status}: ${t.fullName}: ${t.failureMessages.join(' ').slice(0, 600)}`));
    return { passed: json.numPassedTests, total: json.numTotalTests, failed, said };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}
