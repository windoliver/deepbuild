import { spawnSync, type SpawnSyncReturns } from 'node:child_process';
import { copyFileSync, existsSync, mkdtempSync, rmSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, afterEach, beforeAll, beforeEach, expect } from 'vitest';
import { isObject, readingOf, type Reading } from './reading.ts';
import type { Checked, JsonObject, JsonValue } from './scene.ts';

const REPO = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const TARGET = resolve(REPO, process.env['CARGO_TARGET_DIR'] ?? 'target');
const RUSTUP_BIN = '/opt/homebrew/opt/rustup/bin';
const WAIT_MINUTES = '60';
const BUILD = ['cargo', 'build', '--locked', '--bin', 'deep-show', '--no-default-features', '--features', 'full'];

const tilde = (text: string): string => text.split(homedir()).join('~').split(tmpdir()).join('<tmp>');
const shown = (v: JsonValue | undefined): string => tilde((JSON.stringify(v) ?? 'undefined').slice(0, 1500));
const said = (r: SpawnSyncReturns<string>): string =>
  tilde(`${r.error?.message ?? ''}\n${r.stdout ?? ''}\n${r.stderr ?? ''}`.split('\n').filter((l) => !/Blocking waiting|Compiling|Downloaded|Downloading/.test(l)).join('\n')).slice(-4000);
function obj(v: JsonValue | undefined, what: string): JsonObject {
  expect(isObject(v), `${what} is an object: ${shown(v)}`).toBe(true);
  return v as JsonObject;
}
function first(v: JsonValue | undefined, what: string): JsonObject {
  expect(Array.isArray(v) && v.length === 1, `${what} lists one: ${shown(v)}`).toBe(true);
  return obj((v as JsonValue[])[0], what);
}

function cleanEnv(extra: NodeJS.ProcessEnv = {}): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = {};
  for (const [k, v] of Object.entries(process.env)) if (!k.startsWith('GIT_')) env[k] = v;
  return {
    ...env, CARGO_INCREMENTAL: '0', CARGO_PROFILE_DEV_DEBUG: '0', DEEP_LEASE_WAIT: process.env['DEEP_LEASE_WAIT'] ?? WAIT_MINUTES,
    ...(existsSync(RUSTUP_BIN) ? { PATH: `${RUSTUP_BIN}:${process.env['PATH'] ?? ''}` } : {}), ...extra,
  };
}
function leasedBuild(into: string): string {
  const r = spawnSync(join(REPO, 'scripts', 'lease'), BUILD, { cwd: REPO, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024, env: cleanEnv({ CARGO_TARGET_DIR: TARGET }) });
  if (r.status !== 0 && /no grant/i.test(said(r))) return `INCONCLUSIVE: the build of deep-show never started, with no build grant within ${WAIT_MINUTES} minutes: ${said(r)}`;
  if (r.status !== 0) return `scripts/lease ${BUILD.join(' ')} failed: ${said(r)}`;
  copyFileSync(join(TARGET, 'debug', 'deep-show'), into);
  return '';
}
export function useDeepShow(): () => string {
  let dir = ''; let error = 'not built';
  beforeAll(() => {
    dir = mkdtempSync(join(tmpdir(), 'deep-6000-ac6-bin-'));
    error = leasedBuild(join(dir, 'deep-show'));
  }, 7_200_000);
  afterAll(() => { if (dir) rmSync(dir, { recursive: true, force: true }); dir = ''; });
  return () => { expect(error, 'deep-show builds').toBe(''); return join(dir, 'deep-show'); };
}
export function useDir(): () => string {
  let dir = '';
  beforeEach(() => { dir = mkdtempSync(join(tmpdir(), 'deep-6000-ac6-')); });
  afterEach(() => { if (dir) rmSync(dir, { recursive: true, force: true }); dir = ''; });
  return () => dir;
}

const SESSION = 'sess-alpha';
const AGENT = { pid: 4100, start: 1000 };
const PROCESSES: JsonObject[] = [{ pid: 1, ppid: 0, start: 0 }, { pid: 3000, ppid: 1, start: 100 }, { pid: 3001, ppid: 3000, start: 110 }, { ...AGENT, ppid: 3001 }];
const ulid = (kind: string): string => `01JB6000${kind}${'1'.padStart(17, '0')}`;
export interface Framed { reading: Reading; row: string }
export type Planted = 'framing_counts_held_items';
export function framing(bin: string, dir: string, { document, check }: Checked, planted?: Planted): Framed {
  const [doc, claim, req] = [ulid('D'), `claim:${ulid('C')}`, `req:${ulid('Q')}`];
  const what = `camera.framing on ${String(document['id'])}${planted ? `, planted ${planted}` : ''}`;
  const run: JsonObject = {
    evidence: mkdtempSync(join(dir, 'evidence-')), sessions: { [SESSION]: { thread: 'thread-alpha', name: 'Claude Code: the held item', process: AGENT } }, processes: PROCESSES,
    panels: { main: { rect: [0, 0, 1280, 720] } }, docs: { [doc]: { panel: 'main', document } }, ...(planted ? { planted } : {}),
    claims: { [claim]: { session: SESSION, deliverables: [doc], requirements: [{ id: req, check: { kind: 'camera.framing', ...check } }] } },
    calls: [{ call: 'verdict', claim }],
  };
  const r = spawnSync(bin, ['run'], { cwd: REPO, input: `${JSON.stringify(run)}\n`, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024, timeout: 300_000, killSignal: 'SIGKILL', env: cleanEnv() });
  expect(r.status, `${what}: deep-show run exits 0: ${said(r)}`).toBe(0);
  const answer = obj(JSON.parse(r.stdout) as JsonValue, `${what}: the answer`);
  expect(answer['ok'], `${what}: deep-show answered the run: ${shown(answer)}`).toBe(true);
  const row = first(first(answer['replies'], `${what}: replies`)['requirements'], `${what}: the verdict's requirements`);
  return { reading: readingOf(row), row: `${what}: ${shown(row)}` };
}
