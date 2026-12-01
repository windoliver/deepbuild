import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { delimiter, dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, afterEach, beforeAll, expect, vi } from 'vitest';
import type { GpuPlanted } from './fixtures.ts';
import { brief, isObject, listOf, pipelinesOf, proveJudges, type JsonObject, type JsonValue, type Keys, type LaneFixture, type Listed } from './judges.ts';

export * from './judges.ts';
export * from './fixtures.ts';

vi.setConfig({ testTimeout: 3_600_000, hookTimeout: 3_600_000 });
proveJudges();

const HERE = dirname(fileURLToPath(import.meta.url));
export const REPO = join(HERE, '..', '..', '..');
export const TIMEOUT = 3_600_000;

export const ID = {
  1: '#1398.ea167053',
  2: '#1398.28f6c584',
  3: '#1398.1f84b290',
  4: '#1398.4550df48',
  5: '#1398.8a3a463b',
  6: '#1398.981d646e',
  7: '#1398.fe72677b',
  8: '#1398.dc223adb',
  9: '#1398.8a8df449',
} as const;

export function obj(v: JsonValue | undefined, what: string): JsonObject {
  expect(isObject(v), `${what} is an object, got ${brief(v, 600)}`).toBe(true);
  return v as JsonObject;
}
export function arr(v: JsonValue | undefined, what: string): JsonValue[] {
  expect(Array.isArray(v), `${what} is an array, got ${brief(v, 600)}`).toBe(true);
  return v as JsonValue[];
}
export function str(v: JsonValue | undefined, what: string): string {
  expect(typeof v, `${what} is a string, got ${brief(v, 600)}`).toBe('string');
  return v as string;
}
export function none(failures: readonly string[], what: string): void {
  expect(failures, `${what}:\n  ${failures.slice(0, 20).join('\n  ')}`).toEqual([]);
}
export function failsNaming(failures: readonly string[], names: readonly string[], what: string): void {
  expect(failures.length, `${what} fails the check its clean twin passes`).toBeGreaterThan(0);
  const text = failures.join('\n');
  for (const n of names) expect(text, `${what}'s failure names ${n}`).toContain(n);
}
export function inconclusive(reason: string): never {
  return expect.fail(`INCONCLUSIVE: ${reason}; this is not a pass`);
}
export function blocked(reason: string): never {
  return expect.fail(`BLOCKED: ${reason}; this is not a pass`);
}
export function proof(label: string, value: JsonValue): void {
  console.log(`PROOF #1398 ${label}: ${JSON.stringify(value)}`);
}
export const sha256 = (bytes: Uint8Array | string): string => createHash('sha256').update(bytes).digest('hex');

export function requireGpu(what: string): void {
  if (process.platform !== 'darwin') blocked(`${what} draws on macOS's GPU device, and this is ${process.platform}`);
}
export function referenceMacProblem(): string {
  if (process.platform !== 'darwin') return `this is ${process.platform}, not a reference Mac`;
  const script = `import * as b from ${JSON.stringify(join(REPO, 'scripts', 'benchmark.mjs'))};\nprocess.stdout.write(JSON.stringify({ model: b.fingerprint().model, models: b.references.map((r) => r.model) }));`;
  const r = spawnSync(process.execPath, ['--input-type=module', '-e', script], { cwd: REPO, encoding: 'utf8', timeout: 120_000 });
  if (r.status !== 0) return `this machine's model couldn't be read through scripts/benchmark.mjs: ${(r.stderr ?? '').slice(-400)}`;
  const read = JSON.parse(r.stdout) as { model: string | null; models: string[] };
  return read.model !== null && read.models.includes(read.model) ? '' : `this machine is ${String(read.model)}, not a reference Mac (${read.models.join(', ')})`;
}
export function requireReferenceMac(what: string): void {
  const problem = referenceMacProblem();
  if (problem) inconclusive(`${what} holds on the reference Mac alone: ${problem}`);
}

export type Bin = 'deep-show' | 'deep-gpu';
const FEATURES: Record<Bin, string[]> = { 'deep-show': ['--no-default-features', '--features', 'full'], 'deep-gpu': ['--features', 'test-seam'] };
const cargoArgs = (bin: Bin): string[] => ['build', '--locked', '--bin', bin, ...FEATURES[bin]];
const TOOLCHAIN = join(homedir(), '.rustup', 'toolchains', '1.99.1-aarch64-apple-darwin', 'bin');
const targetDir = (): string => (process.env['CARGO_TARGET_DIR'] ? resolve(REPO, process.env['CARGO_TARGET_DIR']) : join(REPO, 'target'));

function childEnv(): NodeJS.ProcessEnv {
  const path = [...(existsSync(TOOLCHAIN) ? [TOOLCHAIN] : []), ...(existsSync('/opt/homebrew/opt/rustup/bin') ? ['/opt/homebrew/opt/rustup/bin'] : []), process.env['PATH'] ?? ''].join(delimiter);
  const env: NodeJS.ProcessEnv = { ...process.env, PATH: path, CARGO_INCREMENTAL: process.env['CARGO_INCREMENTAL'] ?? '0', CARGO_PROFILE_DEV_DEBUG: process.env['CARGO_PROFILE_DEV_DEBUG'] ?? '0' };
  delete env['GIT_DIR'];
  delete env['GIT_WORK_TREE'];
  return env;
}

export function useBins(bins: readonly Bin[]): (bin: Bin) => string {
  let dir = '';
  const made = new Map<Bin, { path: string; error: string; missing: boolean }>();
  beforeAll(() => {
    dir = mkdtempSync(join(tmpdir(), 'deep-1398-bin-'));
    for (const bin of bins) {
      const args = cargoArgs(bin);
      const r = spawnSync('cargo', args, { cwd: REPO, env: childEnv(), encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
      if (r.error) { made.set(bin, { path: '', error: `cargo could not run: ${r.error.message}`, missing: true }); continue; }
      if (r.status !== 0) {
        const lines = (r.stderr ?? '').split('\n').filter((l) => !/Blocking waiting|Compiling|Finished|Downloaded|Downloading/.test(l));
        made.set(bin, { path: '', error: `cargo ${args.join(' ')} failed:\n${lines.join('\n').slice(-4000)}`, missing: false });
        continue;
      }
      const path = join(dir, bin);
      copyFileSync(join(targetDir(), 'debug', bin), path);
      made.set(bin, { path, error: '', missing: false });
    }
  }, 2 * TIMEOUT);
  afterAll(() => { if (dir) rmSync(dir, { recursive: true, force: true }); dir = ''; });
  return (bin: Bin): string => {
    const entry = made.get(bin);
    if (!entry) throw Error(`the file didn't list ${bin} in useBins`);
    if (entry.missing) blocked(entry.error);
    expect(entry.error, `the binary builds: cargo ${cargoArgs(bin).join(' ')}`).toBe('');
    return entry.path;
  };
}

export function useFolders(): () => string {
  const made: string[] = [];
  afterEach(() => { for (const d of made.splice(0)) rmSync(d, { recursive: true, force: true }); });
  return () => { const d = mkdtempSync(join(tmpdir(), 'deep-1398-')); made.push(d); return d; };
}
export function sub(root: string, name: string): string {
  const dir = join(root, name);
  mkdirSync(dir, { recursive: true });
  return dir;
}
export function writeJson(dir: string, name: string, value: JsonValue): string {
  const path = join(dir, name);
  writeFileSync(path, `${JSON.stringify(value)}\n`);
  return path;
}
export function putEvidence(evidence: string, bytes: Uint8Array): string {
  const h = sha256(bytes);
  mkdirSync(join(evidence, h.slice(0, 2)), { recursive: true });
  writeFileSync(join(evidence, h.slice(0, 2), h.slice(2)), bytes);
  return h;
}
export function filesUnder(dir: string): string[] {
  if (!existsSync(dir)) return [];
  if (!statSync(dir).isDirectory()) return [relative(dirname(dir), dir)];
  const out: string[] = [];
  const walk = (d: string): void => { for (const e of readdirSync(d)) { const p = join(d, e); if (statSync(p).isDirectory()) walk(p); else out.push(relative(dir, p)); } };
  walk(dir);
  return out.sort();
}

interface Started { status: number | null; signal: string | null; timedOut: boolean; stdout: string; stderr: string }
function start(bin: string, args: string[], line: JsonObject): Started {
  const r = spawnSync(bin, args, { cwd: REPO, env: childEnv(), input: `${JSON.stringify(line)}\n`, encoding: 'utf8', maxBuffer: 1024 * 1024 * 1024, timeout: 3_000_000, killSignal: 'SIGKILL' });
  const code = r.error === undefined ? '' : (r.error as NodeJS.ErrnoException).code;
  if (r.error && code !== 'ETIMEDOUT' && code !== 'EPIPE') throw Error(`${bin} ${args.join(' ')}: ${r.error.message}`);
  return { status: r.status, signal: r.signal, timedOut: code === 'ETIMEDOUT', stdout: r.stdout ?? '', stderr: r.stderr ?? '' };
}
function repliesOf(s: Started, named: string, calls: number): JsonObject[] {
  expect(s.timedOut, `${named} finished within its timeout`).toBe(false);
  expect(s.status, `${named} starts and exits 0 (${s.signal ?? 'no signal'}); stdout: ${s.stdout.slice(0, 1200)}; stderr: ${s.stderr.slice(-2000)}`).toBe(0);
  const lines = s.stdout.split('\n').filter((l) => l !== '');
  expect(lines.length, `${named}: one output line per input line`).toBe(1);
  const out = obj(JSON.parse(lines[0]!) as JsonValue, `${named}: the answer`);
  expect(out['ok'], `${named} accepts the scenario: ${brief(out, 2000)}`).toBe(true);
  const replies = arr(out['replies'], `${named}: replies`).map((v, i) => obj(v, `${named}: replies[${i}]`));
  expect(replies.length, `${named}: one reply per call`).toBe(calls);
  return replies;
}

export interface ShowStartup { withhold?: string[] }
export const showArgs = (s: ShowStartup = {}): string[] => ['run', ...(s.withhold ?? []).flatMap((f) => ['--withhold', f])];
export function runShow(bin: string, scenario: JsonObject, startup: ShowStartup = {}): JsonObject[] {
  const args = showArgs(startup);
  const planted = typeof scenario['planted'] === 'string' ? ` (planted ${scenario['planted']})` : '';
  return repliesOf(start(bin, args, scenario), `deep-show ${args.join(' ')}${planted}`, arr(scenario['calls'], 'the scenario\'s calls').length);
}

export interface GpuStartup { withhold?: string[]; adapters?: string; planted?: GpuPlanted }
export const gpuArgs = (s: GpuStartup = {}): string[] => [
  'run', ...(s.adapters ? ['--adapters', s.adapters] : []), ...(s.withhold ?? []).flatMap((f) => ['--withhold', f]), ...(s.planted ? ['--planted', s.planted] : []),
];
export function runGpu(bin: string, out: string, calls: JsonObject[], startup: GpuStartup = {}): JsonObject[] {
  const args = gpuArgs(startup);
  const replies = repliesOf(start(bin, args, { out, calls }), `deep-gpu ${args.join(' ')}`, calls.length);
  replies.forEach((r, i) => {
    if (r['code'] === 'unsupported_platform') blocked(`deep-gpu ${args.join(' ')}: ${brief(calls[i], 200)} reports unsupported_platform`);
  });
  return replies;
}

export function presentedOf(reply: JsonObject, what: string): void {
  expect(reply['outcome'], `${what} is presented: ${brief(reply, 1500)}`).toBe('presented');
}

export interface Shown { reply: JsonObject; list: Listed; pipelines: Keys }
export function shownOf(reply: JsonObject, what: string): Shown {
  if (reply['code'] === 'unsupported_platform') blocked(`${what} reports unsupported_platform: no GPU to draw a 3D revision on`);
  expect(reply['outcome'], `${what} is presented: ${brief(reply, 1500)}`).toBe('presented');
  const snapshots = arr(reply['snapshots'], `${what}: snapshots`).filter(isObject).filter((s) => typeof s['sha256'] === 'string');
  expect(snapshots.length, `${what} returns its frame's snapshot: ${brief(reply, 800)}`).toBe(1);
  const notices = Array.isArray(reply['notices']) ? reply['notices'].filter(isObject) : [];
  expect(notices.filter((n) => n['code'] === 'snapshot_blank'), `${what} drew a frame that isn't blank`).toEqual([]);
  expect(arr(reply['visible'], `${what}: visible`).length, `${what} drew its items: ${brief(reply['visible'], 400)}`).toBeGreaterThan(0);
  return { reply, list: listOf(reply, what), pipelines: pipelinesOf(reply, what) };
}

export interface Exported { reply: JsonObject; receipt: JsonObject; frames: number; hashes: string[]; handoff: string; encoder: string; list: Listed; pipelines: Keys }
export function why(reply: JsonObject | undefined): string {
  if (!reply) return 'no reply';
  const list = Array.isArray(reply['issues']) ? reply['issues'].filter(isObject) : [];
  const head = `${String(reply['outcome'])}${reply['code'] === undefined ? '' : ` ${String(reply['code'])}`}`;
  return list.length === 0 ? `${head}: ${brief(reply, 800)}` : `${head}: ${list.map((i) => `${String(i['check'] ?? i['code'] ?? 'issue')}: ${JSON.stringify(i).slice(0, 400)}`).join(' | ')}`;
}
export function exportedOf(reply: JsonObject, what: string): Exported {
  expect(reply['outcome'], `${what} is exported: ${why(reply)}`).toBe('exported');
  const receipt = obj(reply['receipt'], `${what}: receipt`);
  const frames = receipt['frames'];
  expect(typeof frames === 'number' && Number.isSafeInteger(frames) && frames > 0, `${what}: receipt.frames counts the frames, got ${brief(frames)}`).toBe(true);
  const hashes = arr(receipt['frame_hashes'], `${what}: receipt.frame_hashes`).map((h, i) => str(h, `${what}: receipt.frame_hashes[${i}]`));
  expect(hashes.length, `${what}: one frame hash a frame`).toBe(frames);
  const encoder = obj(receipt['encoder'], `${what}: receipt.encoder`);
  return {
    reply, receipt, frames: frames as number, hashes, handoff: str(receipt['handoff'], `${what}: receipt.handoff`),
    encoder: `${str(encoder['name'], `${what}: receipt.encoder.name`)}@${str(encoder['version'], `${what}: receipt.encoder.version`)}`,
    list: listOf(receipt, `${what}: the receipt`), pipelines: pipelinesOf(receipt, `${what}: the receipt`),
  };
}
export function drawsOf(reply: JsonObject, what: string): { draws: number; reused: number } {
  const work = obj(reply['work'], `${what}: work`);
  const receipt = obj(reply['receipt'], `${what}: receipt`);
  const [draws, reused] = [work['draws'], receipt['reused_frames']];
  expect(typeof draws === 'number' && typeof reused === 'number', `${what}: work.draws and receipt.reused_frames are counts, got ${brief(draws)} and ${brief(reused)}`).toBe(true);
  return { draws: draws as number, reused: reused as number };
}

export function laneOf(reply: JsonObject, what: string): { adapter: { name: string; type: string }; fixtures: LaneFixture[] } {
  expect(reply['code'], `${what} was answered: ${brief(reply, 800)}`).toBeUndefined();
  const adapter = obj(reply['adapter'], `${what}: adapter`);
  const fixtures = arr(reply['fixtures'], `${what}: fixtures`).map((v, i) => {
    const f = obj(v, `${what}: fixtures[${i}]`);
    return { fixture: str(f['fixture'], `${what}: fixtures[${i}].fixture`), result: str(f['result'], `${what}: fixtures[${i}].result`), reason: typeof f['reason'] === 'string' ? f['reason'] : '' };
  });
  return { adapter: { name: str(adapter['name'], `${what}: adapter.name`), type: str(adapter['type'], `${what}: adapter.type`) }, fixtures };
}
