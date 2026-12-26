import { spawnSync, type SpawnSyncReturns } from 'node:child_process';
import { createHash } from 'node:crypto';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, afterEach, beforeAll, beforeEach, expect } from 'vitest';
import type { Plane } from './lens.ts';

export type JsonValue = null | boolean | number | string | JsonValue[] | { [key: string]: JsonValue };
export type JsonObject = { [key: string]: JsonValue };
export type Size = [number, number];

export const REPO = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
export const AC = {
  1: 'AC1 #2757.c78726ae',
  2: 'AC2 #2757.53327f32',
  3: 'AC3 #2757.2c8609a6',
  4: 'AC4 #2757.3f5b9fd4',
  5: 'AC5 #2757.3b75c2e0',
  6: 'AC6 #2757.9855c1cb',
  7: 'AC7 #2757.39b9df62',
  8: 'AC8 #2757.3f3505e1',
  9: 'AC9 #2757.278f18a7',
  10: 'AC10 #2757.e570cd17',
  11: 'AC11 #2757.4ff20276',
} as const;
const TIMEOUT = 7_200_000;
const WAIT_MINUTES = '60';

export const isObject = (v: JsonValue | undefined): v is JsonObject => typeof v === 'object' && v !== null && !Array.isArray(v);
export const shown = (v: JsonValue | undefined, most = 1500): string => tilde((JSON.stringify(v) ?? 'undefined').slice(0, most));
const tilde = (text: string): string => text.split(homedir()).join('~').split(tmpdir()).join('<tmp>');
export function obj(v: JsonValue | undefined, what: string): JsonObject {
  expect(isObject(v), `${what} is an object: ${shown(v)}`).toBe(true);
  return v as JsonObject;
}
export function arr(v: JsonValue | undefined, what: string): JsonValue[] {
  expect(Array.isArray(v), `${what} is an array: ${shown(v)}`).toBe(true);
  return v as JsonValue[];
}
function str(v: JsonValue | undefined, what: string): string {
  expect(typeof v, `${what} is a string: ${shown(v)}`).toBe('string');
  return v as string;
}
export const sha256 = (bytes: Uint8Array | string): string => createHash('sha256').update(bytes).digest('hex');

export function inconclusive(reason: string): never {
  expect.fail(`INCONCLUSIVE: ${tilde(reason)}; this is not a pass`);
}
export function blocked(reason: string): never {
  expect.fail(`BLOCKED: ${tilde(reason)}; this is not a pass`);
}
export function requireMetal(): void {
  if (process.platform !== 'darwin') inconclusive(`these frames draw on macOS's Metal device; this is ${process.platform}`);
}
export function none(failures: readonly string[], what: string): void {
  expect(failures, `${what}:\n  ${failures.slice(0, 40).join('\n  ')}`).toEqual([]);
}
export function failsNaming(failures: readonly string[], name: string, what: string): void {
  expect(failures.length, `${what} fails the check, but the check found nothing wrong`).toBeGreaterThan(0);
  expect(failures.some((f) => f.includes(name)), `${what}: a failure names ${name}; the failures were:\n  ${failures.slice(0, 40).join('\n  ')}`).toBe(true);
}

const RUSTUP_BIN = '/opt/homebrew/opt/rustup/bin';
function cleanEnv(extra: NodeJS.ProcessEnv = {}): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = {};
  for (const [k, v] of Object.entries(process.env)) if (!k.startsWith('GIT_')) env[k] = v;
  return {
    ...env, CARGO_INCREMENTAL: '0', CARGO_PROFILE_DEV_DEBUG: '0', DEEP_LEASE_WAIT: process.env['DEEP_LEASE_WAIT'] ?? WAIT_MINUTES,
    ...(existsSync(RUSTUP_BIN) ? { PATH: `${RUSTUP_BIN}:${process.env['PATH'] ?? ''}` } : {}), ...extra,
  };
}

type Program = 'deep-gpu' | 'deep-show';
const BUILD: Record<Program, readonly string[]> = {
  'deep-gpu': ['cargo', 'build', '--locked', '-p', 'deep-gpu-layer', '--bin', 'deep-gpu', '--features', 'test-seam'],
  'deep-show': ['cargo', 'build', '--locked', '--bin', 'deep-show', '--no-default-features', '--features', 'full'],
};
const TARGET = resolve(REPO, process.env['CARGO_TARGET_DIR'] ?? 'target');
const said = (r: SpawnSyncReturns<string>): string =>
  tilde(`${r.error?.message ?? ''}\n${r.stdout ?? ''}\n${r.stderr ?? ''}`.split('\n').filter((l) => !/Blocking waiting|Compiling|Downloaded|Downloading/.test(l)).join('\n')).slice(-4000);
function leasedBuild(program: Program, tree: string, target: string, into: string): string {
  const args = BUILD[program];
  const r = spawnSync(join(REPO, 'scripts', 'lease'), [...args], { cwd: tree, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024, env: cleanEnv({ CARGO_TARGET_DIR: target }) });
  if (r.status !== 0 && /no grant/i.test(said(r))) return `INCONCLUSIVE: the build of ${program} never started, with no build grant within ${WAIT_MINUTES} minutes: ${said(r)}`;
  if (r.status !== 0) return `scripts/lease ${args.join(' ')} failed: ${said(r)}`;
  copyFileSync(join(target, 'debug', program), into);
  return '';
}
export function useBin(program: Program): () => string {
  let dir = ''; let error = 'not built';
  beforeAll(() => {
    dir = mkdtempSync(join(tmpdir(), 'deep-2757-bin-'));
    error = leasedBuild(program, REPO, TARGET, join(dir, program));
  }, TIMEOUT);
  afterAll(() => { if (dir) rmSync(dir, { recursive: true, force: true }); dir = ''; });
  return () => { expect(error, `${program} builds`).toBe(''); return join(dir, program); };
}
function succeeded(r: SpawnSyncReturns<string>, what: string): string {
  if (r.status !== 0) throw Error(`INCONCLUSIVE: ${what}: ${said(r)}`);
  return r.stdout;
}
function exportedMergeBase(): { sha: string; tree: string } {
  const git = (...args: string[]): string => succeeded(spawnSync('git', args, { cwd: REPO, encoding: 'utf8', env: cleanEnv() }), `git ${args.join(' ')}`);
  const sha = git('merge-base', 'HEAD', 'origin/main').trim();
  const tree = join(REPO, 'target', 'acceptance-2757-base', sha.slice(0, 12)); const whole = join(tree, '.exported');
  if (!existsSync(whole)) {
    rmSync(tree, { recursive: true, force: true });
    mkdirSync(tree, { recursive: true });
    const tar = `${tree}.tar`;
    git('archive', '--format=tar', '-o', tar, sha);
    succeeded(spawnSync('tar', ['-xf', tar, '-C', tree], { encoding: 'utf8' }), 'the merge base unpacks');
    rmSync(tar, { force: true });
    writeFileSync(whole, sha);
  }
  return { sha, tree };
}
export function useMergeBaseGpu(): () => { sha: string; bin: string } {
  let dir = ''; let sha = ''; let error = 'not built';
  beforeAll(() => {
    dir = mkdtempSync(join(tmpdir(), 'deep-2757-base-'));
    try {
      const base = exportedMergeBase();
      sha = base.sha;
      error = leasedBuild('deep-gpu', base.tree, join(base.tree, 'target'), join(dir, 'deep-gpu'));
    } catch (e) { error = (e as Error).message; }
  }, TIMEOUT);
  afterAll(() => { if (dir) rmSync(dir, { recursive: true, force: true }); dir = ''; });
  return () => { expect(error, `the merge base ${sha.slice(0, 12)}'s deep-gpu builds`).toBe(''); return { sha, bin: join(dir, 'deep-gpu') }; };
}
export function useDir(): () => string {
  let dir = '';
  beforeEach(() => { dir = mkdtempSync(join(tmpdir(), 'deep-2757-')); });
  afterEach(() => { if (dir) rmSync(dir, { recursive: true, force: true }); dir = ''; });
  return () => dir;
}
export function writeJson(dir: string, name: string, value: JsonValue): string {
  const path = join(dir, `${name}.json`);
  writeFileSync(path, JSON.stringify(value));
  return path;
}

function answerOf(bin: string, args: readonly string[], line: JsonObject, calls: number): JsonObject[] {
  const name = tilde(`${bin.split('/').at(-1)} ${args.join(' ')}${isObject(line) && line['planted'] ? ` planted ${String(line['planted'])}` : ''}`);
  const r = spawnSync(bin, [...args], { cwd: REPO, input: `${JSON.stringify(line)}\n`, encoding: 'utf8', maxBuffer: 2 ** 31, timeout: 3_000_000, killSignal: 'SIGKILL', env: cleanEnv() });
  expect(r.status, `${name} exits 0: ${said(r)}`).toBe(0);
  const lines = (r.stdout ?? '').split('\n').filter((l) => l !== '');
  expect(lines.length, `${name} answers one line`).toBe(1);
  const answer = obj(JSON.parse(lines[0]!) as JsonValue, `${name}: the answer`);
  expect(answer['ok'], `${name} answered the run: ${shown(answer)}`).toBe(true);
  const replies = arr(answer['replies'], `${name}: replies`).map((x, i) => obj(x, `${name}: replies[${i}]`));
  expect(replies.length, `${name}: one reply per call`).toBe(calls);
  return replies;
}
type GpuPlanted = 'lens_maps_equidistant' | 'lens_blooms_flat_view' | 'lens_dof_along_axis' | 'lens_overlay_by_flat_view' | 'final_traces_flat_view';
export function runGpu(bin: string, out: string, calls: readonly JsonObject[], planted?: GpuPlanted): JsonObject[] {
  return answerOf(bin, ['run', ...(planted ? ['--planted', planted] : [])], { out, calls: [...calls] }, calls.length);
}
const HARDWARE_YES = { hardware: 'yes', emulated: 'no' };
export function runWithRays(bin: string, out: string, calls: readonly JsonObject[], planted?: GpuPlanted): JsonObject[] {
  const args = ['run', '--ray-verdicts', writeJson(out, 'verdicts', HARDWARE_YES), ...(planted ? ['--planted', planted] : [])];
  const [adapter, ...rest] = answerOf(bin, args, { out, calls: [{ call: 'adapter' }, ...calls] }, calls.length + 1);
  const granted = Array.isArray(adapter!['granted']) ? adapter!['granted'] : [];
  if (!granted.includes('ray_query')) blocked(`this Mac's adapter grants no ray queries (granted ${shown(granted)}, ray class ${shown(adapter!['ray_class'])}), so traced light can't be drawn here`);
  return rest;
}

export function frameOf(reply: JsonObject, what: string): JsonObject {
  if (reply['code'] === 'unsupported_platform') inconclusive(`${what} reports unsupported_platform`);
  expect(reply['code'], `${what} was drawn, not refused: ${shown(reply)}`).toBeUndefined();
  return obj(arr(reply['frames'], `${what}: frames`).at(-1), `${what}: its frame`);
}
export function pickAt(reply: JsonObject, what: string): string | null {
  const click = obj(arr(frameOf(reply, what)['clicks'], `${what}: clicks`)[0], `${what}: its click`);
  return click['pick'] === null || click['pick'] === undefined ? null : str(click['pick'], `${what}: the click's pick`).split('#')[0]!;
}

function readNamed(out: string, hash: JsonValue | undefined, ext: string, what: string): Buffer {
  expect(hash, `${what} is written, named by a SHA-256`).toMatch(/^[0-9a-f]{64}$/);
  const file = readFileSync(join(out, `${String(hash)}.${ext}`));
  expect(sha256(file), `${what}'s file hashes to its name`).toBe(hash);
  return file;
}
export const finalPng = (out: string, frame: JsonObject, what: string): Buffer => readNamed(out, frame['final'], 'png', `${what}: the final target`);
export function linearPlane(out: string, reply: JsonObject, [width, height]: Size, what: string): Plane {
  const file = readNamed(out, frameOf(reply, what)['linear'], 'f32', `${what}: the linear target`);
  expect(file.length, `${what}: the linear target holds ${width} × ${height} RGBA pixels`).toBe(width * height * 16);
  const light = new Float32Array(width * height);
  for (let p = 0; p < light.length; p++) light[p] = 0.2126 * file.readFloatLE(p * 16) + 0.7152 * file.readFloatLE(p * 16 + 4) + 0.0722 * file.readFloatLE(p * 16 + 8);
  return { width, height, light };
}

const PROCESSES: JsonObject[] = [
  { pid: 1, ppid: 0, start: 0 }, { pid: 3000, ppid: 1, start: 100 }, { pid: 3001, ppid: 3000, start: 110 }, { pid: 4100, ppid: 3001, start: 1000 },
];
const SESSION = 'sess-alpha';
const ulid = (kind: string, n: number): string => `01JB2757${kind}${String(n).padStart(17, '0')}`;
function runShow(bin: string, dir: string, fields: JsonObject, calls: readonly JsonObject[], args: readonly string[] = []): JsonObject[] {
  return answerOf(bin, ['run', ...args], {
    evidence: mkdtempSync(join(dir, 'evidence-')), sessions: { [SESSION]: { thread: 'thread-alpha', name: 'Claude Code: the walker', process: { pid: 4100, start: 1000 } } },
    processes: PROCESSES, panels: { main: { rect: [0, 0, 1280, 720] } }, ...fields, calls: [...calls],
  }, calls.length);
}
const idsIn = (v: JsonValue | undefined): string[] => (Array.isArray(v) ? v.map((x) => String(x).split('#')[0]!) : []);
export interface Focus { row: JsonObject; readings: { item: string; value: number }[]; failed: string[] }
export function focusCheck(bin: string, dir: string, document: JsonObject, keep: readonly string[]): Focus {
  const [doc, claim, req] = [ulid('D', 1), `claim:${ulid('C', 1)}`, `req:${ulid('Q', 1)}`];
  const what = `camera.framing on ${String(document['title'])}`;
  const [verdict] = runShow(bin, dir, {
    docs: { [doc]: { panel: 'main', document } },
    claims: { [claim]: { session: SESSION, deliverables: [doc], requirements: [{ id: req, check: { kind: 'camera.framing', keep: [...keep], focus_coc_max: 1.5 } }] } },
  }, [{ call: 'verdict', claim }]);
  const row = obj(arr(verdict!['requirements'], `${what}: the verdict's requirements`)[0], `${what}: its row`);
  const listed = (v: JsonValue | undefined): JsonObject[] => (Array.isArray(v) ? v.filter(isObject) : []);
  const measured = (i: JsonObject): JsonValue | undefined => i['measure'] ?? (isObject(i['actual']) ? i['actual']['measure'] : undefined);
  return {
    row,
    readings: listed(row['results']).flatMap((r) => listed(r['paths'])).filter((p) => p['measure'] === 'focus_coc_max').map((p) => ({ item: String(p['item']).split('#')[0]!, value: Number(p['value']) })),
    failed: listed(row['issues']).filter((i) => i['severity'] === 'error' && measured(i) === 'focus_coc_max').flatMap((i) => idsIn(i['ids'])),
  };
}
interface Shown { outcome: string; errors: { code: string; ids: string[]; said: string; actual: JsonValue }[]; reply: JsonObject }
const withoutStoredFields = (document: JsonObject): JsonObject => {
  const payload = JSON.parse(JSON.stringify(document)) as JsonObject;
  delete payload['id']; delete payload['layers'];
  for (const item of Object.values(obj(payload['items'], 'items'))) delete (item as JsonObject)['layer'];
  return payload;
};
const shownFrom = (reply: JsonObject): Shown => ({
  outcome: String(reply['outcome']), reply,
  errors: (Array.isArray(reply['issues']) ? reply['issues'] : []).filter(isObject).filter((i) => i['severity'] === 'error')
    .map((i) => ({ code: String(i['code']), ids: idsIn(i['ids']), said: JSON.stringify([i['path'], i['ids'], i['what'], i['actual']] as JsonValue), actual: i['actual'] ?? null })),
});
export function presented(bin: string, dir: string, document: JsonObject): Shown {
  const doc = ulid('D', 1);
  const [reply] = runShow(bin, dir, { docs: { [doc]: { panel: 'main' } } }, [{ call: 'deep_show', session: SESSION, doc, document: withoutStoredFields(document), include: ['issues'] }]);
  return shownFrom(reply!);
}
const COEFFICIENTS = join(REPO, 'crates', 'deep-canvas', 'costs.json');
export function pricedByGeometryPixels(dir: string, nsPerPx: number): string {
  const file = JSON.parse(readFileSync(COEFFICIENTS, 'utf8')) as JsonObject;
  file['terms'] = { ...obj(file['terms'], 'the coefficients\' terms'), 'scene3d.geometry': { ns_per_px: nsPerPx, bytes_per_px: 8 } };
  return writeJson(dir, 'coefficients', file);
}
export function estimated(bin: string, dir: string, document: JsonObject, coefficients: string): Shown & { gpuMs: number } {
  const doc = ulid('D', 1);
  const [reply, cost] = runShow(bin, dir, { docs: { [doc]: { panel: 'main' } } }, [
    { call: 'deep_show', session: SESSION, doc, document: withoutStoredFields(document), include: ['issues'] }, { call: 'deep_query', session: SESSION, doc, what: 'cost', t: '0s', by: 'gpu_ms', cap: 1000 },
  ], ['--costs', coefficients]);
  const totals = cost!['totals'];
  return { ...shownFrom(reply!), gpuMs: isObject(totals) && typeof totals['gpu_ms'] === 'number' ? totals['gpu_ms'] : Number.NaN };
}
