import { spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { loadavg, tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterAll, beforeAll, expect } from 'vitest';
import { DARK_SKY, PLAIN_LOOK, REPO, TIMEOUT, arr, isObject, linear, num, obj, runGpu, sessionDoc, shown, writeJson, type JsonObject, type JsonValue, type Size } from '../1634/helpers.ts';
import { AC as AC3257, drawCall, frameOf, gitEnv, squareDoc, type Asset } from '../3257/helpers.ts';

export const AC = { 4: 'AC4 #3395.aaac5cfc', 7: 'AC7 #3395.35011c5a' } as const;
export const BASE = '2a80f9215503b7f0f1b6c4f3b46b7c67e44e67bd';
export const SUITE_3257 = 'tests/acceptance/3257';

export const targetDir = (): string => { const t = process.env['CARGO_TARGET_DIR']; return t ? resolve(REPO, t) : join(REPO, 'target'); };
const baseHome = (): string => join(targetDir(), 'acceptance-3395-base');
export const baseTree = (): string => join(baseHome(), `src-${BASE.slice(0, 12)}`);
export const baseTarget = (): string => join(baseHome(), 'target');

function exportBase(): string {
  const src = baseTree();
  if (existsSync(join(src, '.exported'))) return '';
  rmSync(src, { recursive: true, force: true });
  mkdirSync(src, { recursive: true });
  const tar = `${src}.tar`;
  const archived = spawnSync('git', ['archive', '--format=tar', '-o', tar, BASE], { cwd: REPO, encoding: 'utf8', env: gitEnv() });
  if (archived.status !== 0) return `git archive ${BASE} failed: ${archived.stderr}`;
  const unpacked = spawnSync('tar', ['-xf', tar, '-C', src], { encoding: 'utf8' });
  rmSync(tar, { force: true });
  if (unpacked.status !== 0) return `unpacking the merge base ${BASE} failed: ${unpacked.stderr}`;
  writeFileSync(join(src, '.exported'), BASE);
  return '';
}

export function buildBase(dir: string, release: boolean): { bin: string; error: string } {
  const bin = join(dir, release ? 'deep-gpu-base-release' : 'deep-gpu-base');
  const exported = exportBase();
  if (exported) return { bin, error: exported };
  const env = { ...gitEnv(), CARGO_TARGET_DIR: baseTarget(), CARGO_INCREMENTAL: process.env['CARGO_INCREMENTAL'] ?? '0', CARGO_PROFILE_DEV_DEBUG: process.env['CARGO_PROFILE_DEV_DEBUG'] ?? '0' };
  const args = ['build', '--locked', ...(release ? ['--release'] : []), '--bin', 'deep-gpu'];
  const built = spawnSync('cargo', args, { cwd: baseTree(), encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, env });
  if (built.status !== 0) return { bin, error: `cargo ${args.join(' ')} at the merge base ${BASE} failed: ${built.error?.message ?? ''}${(built.stderr ?? '').slice(-4000)}` };
  copyFileSync(join(baseTarget(), release ? 'release' : 'debug', 'deep-gpu'), bin);
  return { bin, error: '' };
}

export function useBase(): () => string {
  let dir = ''; let built = { bin: '', error: 'the build did not run' };
  beforeAll(() => { dir = mkdtempSync(join(tmpdir(), 'deep-3395-base-')); built = buildBase(dir, false); }, 3 * TIMEOUT);
  afterAll(() => { if (dir) rmSync(dir, { recursive: true, force: true }); dir = ''; });
  return () => { expect(built.error, `the merge base ${BASE.slice(0, 12)} builds: cargo build --locked --bin deep-gpu`).toBe(''); return built.bin; };
}

export interface Drawn { name: string; final: string | null; ids: string | null }
export function drawnHashes(bin: string, out: string, docs: { name: string; doc: JsonObject }[], assets: Asset[], targets: ('final' | 'ids')[]): Drawn[] {
  const replies = runGpu(bin, out, docs.map(({ name, doc }) => drawCall(out, name, doc, assets, targets)));
  return replies.map((reply, i) => {
    const { name, doc } = docs[i]!;
    const frame = frameOf(out, reply, doc['size'] as Size, name);
    return { name, final: typeof frame.raw['final'] === 'string' ? frame.raw['final'] : null, ids: typeof frame.raw['ids'] === 'string' ? frame.raw['ids'] : null };
  });
}

export const MINIFIED_PX = 256 * 2 ** (-24 / 16);
export const fenceAt = (sha: string, px: number): { name: string; doc: JsonObject } => ({ name: `fence-${px.toFixed(2)}px`, doc: squareDoc(`fence-${px.toFixed(2)}px`, sha, 512 / px) });

export function sameAsTheMergeBase(bin: string, base: string, out: string, fence: Asset): string {
  const [after] = drawnHashes(bin, out, [fenceAt(fence.sha, MINIFIED_PX)], [fence], ['ids']);
  const [before] = drawnHashes(base, out, [fenceAt(fence.sha, MINIFIED_PX)], [fence], ['ids']);
  return after!.ids === before!.ids
    ? `this checkout draws the fence square's IDs at ${MINIFIED_PX.toFixed(1)} px across, where the merge base keeps about 11%, byte for byte as the merge base ${BASE.slice(0, 12)} does: it carries no spread cutoff, so comparing it with the merge base shows nothing`
    : '';
}

export function unchangedFaults(): string[] {
  const git = (args: string[]): { out: string; error: string } => {
    const r = spawnSync('git', args, { cwd: REPO, encoding: 'utf8', env: gitEnv(), maxBuffer: 1 << 26 });
    return { out: r.stdout ?? '', error: r.status === 0 ? '' : `git ${args.join(' ')} failed: ${r.stderr}` };
  };
  const changed = git(['diff', '--name-status', BASE, '--', SUITE_3257]);
  const added = git(['ls-files', '--others', '--exclude-standard', '--', SUITE_3257]);
  return [
    ...[changed.error, added.error].filter((e) => e !== ''),
    ...changed.out.split('\n').filter((l) => l !== '').map((l) => `${l.replace('\t', ' ')} differs from the merge base's`),
    ...added.out.split('\n').filter((l) => l !== '').map((l) => `${l} is added to the merge base's suite`),
  ];
}

export type SuiteResults = Map<string, string[]>;
const CRITERION_3257 = /^(AC\d+ #3257\.[0-9a-f]{8})/;

export function runSuite3257(tree: string, cargoTarget: string | null, what: string): SuiteResults {
  const scratch = mkdtempSync(join(tmpdir(), 'deep-3395-suite-'));
  const report = join(scratch, 'report.json');
  try {
    const env = Object.fromEntries(Object.entries(gitEnv()).filter(([k]) => !k.startsWith('VITEST') && k !== 'DEEP_PROOF_VITEST_REPORT'));
    if (cargoTarget) env['CARGO_TARGET_DIR'] = cargoTarget;
    const args = [join(REPO, 'node_modules', 'vitest', 'vitest.mjs'), 'run', '--root', join(tree, SUITE_3257), '--no-file-parallelism', '--testTimeout=3600000', '--hookTimeout=3600000', '--reporter=json', `--outputFile=${report}`];
    const run = spawnSync(process.execPath, args, { cwd: tree, env, encoding: 'utf8', maxBuffer: 1 << 28, timeout: 6_000_000, killSignal: 'SIGKILL' });
    expect(existsSync(report), `${what}: #3257's suite ran and wrote its report (${run.error?.message ?? `exit ${String(run.status)}`}): ${(run.stderr ?? '').slice(-3000)}`).toBe(true);
    const results: SuiteResults = new Map();
    for (const file of arr(obj(JSON.parse(readFileSync(report, 'utf8')) as JsonValue, `${what}: the report`)['testResults'], `${what}: testResults`)) {
      for (const test of arr(obj(file, `${what}: a file's results`)['assertionResults'], `${what}: assertionResults`)) {
        const t = obj(test, `${what}: a test's result`);
        const id = CRITERION_3257.exec(String(t['title']))?.[1];
        if (!id) continue;
        const failures = results.get(id) ?? [];
        if (t['status'] !== 'passed') failures.push(`${String(t['status'])}: ${String(arr(t['failureMessages'] ?? [], 'failureMessages')[0] ?? '').split('\n')[0]!.slice(0, 400)}`);
        results.set(id, failures);
      }
    }
    return results;
  } finally {
    rmSync(scratch, { recursive: true, force: true });
  }
}

export const listedResults = (results: SuiteResults): string =>
  Object.values(AC3257).map((id) => `  ${id}: ${!results.has(id) ? 'no test ran' : results.get(id)!.length === 0 ? 'PASS' : results.get(id)!.join(' | ')}`).join('\n');

export function unranFaults(results: SuiteResults, what: string): string[] {
  return Object.values(AC3257).filter((id) => !results.has(id)).map((id) => `${what}: no test of ${id} ran`);
}

export function linkBaseTreeToSuiteNeeds(): void {
  const modules = join(baseTree(), 'node_modules');
  if (!lstatSync(modules, { throwIfNoEntry: false })) symlinkSync(join(REPO, 'node_modules'), modules, 'dir');
  const pinOf3257 = join(baseTarget(), 'acceptance-3257-base');
  mkdirSync(join(targetDir(), 'acceptance-3257-base'), { recursive: true });
  mkdirSync(baseTarget(), { recursive: true });
  if (!lstatSync(pinOf3257, { throwIfNoEntry: false })) symlinkSync(join(targetDir(), 'acceptance-3257-base'), pinOf3257, 'dir');
}

export const HD: Size = [1920, 1080];
export const CARD_COUNT = 1000;
export const MOVE = { fps: 60, frames: 240, from: 30, to: 26 } as const;
const THICK = 0.002;
const card = (x: number, y: number, z: number): JsonObject =>
  ({ kind: 'slab@1', params: { size: [1, 1, THICK], uv0: { planar: { axis: 'z' } }, uv_scale: 1 }, at: { pos: [x, y - 0.5, z - THICK / 2] }, material: 'mat' });

export function cardsDoc(id: string, sha: string, alphaMode: 'mask' | 'opaque'): JsonObject {
  const items: Record<string, JsonObject> = {
    cam: { kind: 'camera@1', params: { projection: 'perspective', target: [0, 0, -18], orbit: { azimuth: 0, elevation: 0, distance: MOVE.from }, fov: 60, near: 0.1 } },
    sky: DARK_SKY,
    mat: { kind: 'material@1', params: { base_color: [1, 1, 1, 1], unlit: true, alpha_mode: alphaMode, maps: { base_color: sha } } },
  };
  for (let k = 0; k < CARD_COUNT; k++) {
    const [column, row, layer] = [k % 10, Math.floor(k / 10) % 10, Math.floor(k / 100)];
    const shift = layer % 2 ? 0.75 : 0;
    items[`card_${String(k).padStart(4, '0')}`] = card(-6.75 + 1.5 * column + shift, -4.05 + 0.9 * row + shift / 2, -4 * layer);
  }
  return sessionDoc(id, HD, 'work_product', items, { channels: { dolly: linear('items/cam/params/orbit/distance', [[0, MOVE.from], [MOVE.frames / MOVE.fps, MOVE.to]]) } });
}

export function timedCall(out: string, name: string, doc: JsonObject, map: Asset): JsonObject {
  return { call: 'view3d', doc: writeJson(out, name, doc), look: PLAIN_LOOK, size: HD, fps: MOVE.fps, frames: MOVE.frames, capture: [], timings: true, assets: { [map.sha]: map.path } };
}

export function gpuMsOf(reply: JsonObject, what: string): number[] {
  if (reply['code'] !== undefined) expect.fail(`${what}: view3d was refused: ${shown(reply)}`);
  const frames = arr(reply['frames'], `${what}: frames`);
  expect(frames.length, `${what}: one timing a frame`).toBe(MOVE.frames);
  return frames.map((f, i) => {
    const ms = num(isObject(f) ? f['gpu_ms'] : undefined, `${what}: frame ${i}: gpu_ms`);
    expect(ms, `${what}: frame ${i} is drawn and timed, the camera moving every frame`).toBeGreaterThan(0);
    return ms;
  });
}

interface Bench {
  fingerprint: () => JsonObject;
  idleMark: () => unknown;
  idleSince: (mark: unknown) => number | null;
  judgeLimit: (o: { limit: number; runs: number[]; fingerprint: JsonObject; loads: Load[]; idle: (number | null)[] }) => JsonObject;
}
export interface Load { start: number; end: number }
export const bench = async (): Promise<Bench> => (await import(join(REPO, 'scripts', 'benchmark.mjs'))) as Bench;
export const load = (): number => loadavg()[0]!;

export async function judge(limit: number, runs: number[], loads: Load[], idle: (number | null)[]): Promise<JsonObject> {
  const b = await bench();
  return b.judgeLimit({ limit, runs, fingerprint: { ...b.fingerprint(), power: 'ac' }, loads, idle });
}

export async function timingProblem(): Promise<string> {
  const b = await bench();
  const mark = b.idleMark();
  const start = load();
  await new Promise((done) => setTimeout(done, 1000));
  const idle = b.idleSince(mark);
  const v = await judge(1, [0, 0, 0, 0, 0], Array.from({ length: 5 }, () => ({ start, end: load() })), Array.from({ length: 5 }, () => idle));
  return v['status'] === 'PASS' ? '' : String(v['reason'] ?? v['status']);
}
