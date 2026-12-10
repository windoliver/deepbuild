import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { beforeAll, expect } from 'vitest';
import {
  DARK_SKY, PLAIN_LOOK, REPO, isObject, runGpu, sessionDoc, view3dCall, writeJson, type Frame, type JsonObject, type JsonValue, type Size,
} from '../1634/helpers.ts';
import { camera, cutout, drawCall, frameOf, gitEnv, square, type Asset } from '../3257/helpers.ts';

export const AC4 = 'AC4 #3395.aaac5cfc';
export const AC7 = 'AC7 #3395.35011c5a';
export const BASE = '2a80f9215503b7f0f1b6c4f3b46b7c67e44e67bd';
export const TIMEOUT = 3_600_000;
export const HERE = dirname(fileURLToPath(import.meta.url));
export const SUITE_3257 = 'tests/acceptance/3257';

const targetDir = (): string => resolve(REPO, process.env['CARGO_TARGET_DIR'] ?? 'target');
const baseHome = (): string => join(targetDir(), 'acceptance-3395-base');
export const baseSource = (): string => join(baseHome(), `src-${BASE.slice(0, 12)}`);
export const quietEnv = (): NodeJS.ProcessEnv => Object.fromEntries(Object.entries(gitEnv()).filter(([k]) => !k.startsWith('VITEST')));

export type Profile = 'debug' | 'release';
export interface Built { bin: string; error: string }

function leasedBuild(cwd: string, target: string, profile: Profile, what: string): Built {
  const args = ['cargo', 'build', '--locked', ...(profile === 'release' ? ['--release'] : []), '--bin', 'deep-gpu'];
  const env = {
    ...quietEnv(), CARGO_TARGET_DIR: target, CARGO_INCREMENTAL: process.env['CARGO_INCREMENTAL'] ?? '0',
    CARGO_PROFILE_DEV_DEBUG: process.env['CARGO_PROFILE_DEV_DEBUG'] ?? '0', DEEP_LEASE_WAIT: process.env['DEEP_LEASE_WAIT'] ?? '60',
  };
  const r = spawnSync(join(REPO, 'scripts', 'lease'), args, { cwd, env, encoding: 'utf8', maxBuffer: 1 << 28, timeout: 2 * TIMEOUT, killSignal: 'SIGKILL' });
  const said = `${r.error?.message ?? ''}${(r.stdout ?? '').slice(-1000)}${(r.stderr ?? '').split('\n').filter((l) => !/Blocking waiting|Compiling|Finished|Downloaded|Downloading/.test(l)).join('\n').slice(-3000)}`;
  return { bin: join(target, profile, 'deep-gpu'), error: r.status === 0 ? '' : `scripts/lease ${args.join(' ')} for ${what} failed: ${said}` };
}

function exportBase(): string {
  const src = baseSource();
  if (existsSync(join(src, '.exported'))) return '';
  rmSync(src, { recursive: true, force: true });
  mkdirSync(src, { recursive: true });
  const tar = `${src}.tar`;
  const a = spawnSync('git', ['archive', '--format=tar', '-o', tar, BASE], { cwd: REPO, encoding: 'utf8', env: gitEnv() });
  if (a.status !== 0) return `git archive ${BASE} failed: ${a.stderr}`;
  const x = spawnSync('tar', ['-xf', tar, '-C', src], { encoding: 'utf8' });
  rmSync(tar, { force: true });
  if (x.status !== 0) return `unpacking the merge base ${BASE} failed: ${x.stderr}`;
  writeFileSync(join(src, '.exported'), BASE);
  return '';
}

export const buildThis = (profile: Profile): Built => leasedBuild(REPO, targetDir(), profile, `this checkout (${profile})`);
export function buildBase(profile: Profile): Built {
  const error = exportBase();
  return error ? { bin: '', error } : leasedBuild(baseSource(), join(baseHome(), 'target'), profile, `the merge base ${BASE.slice(0, 12)} (${profile})`);
}

export function useBuilds(): { now: () => string; base: () => string } {
  let now: Built = { bin: '', error: 'the build did not run' };
  let base: Built = { bin: '', error: 'the build did not run' };
  beforeAll(() => { now = buildThis('debug'); base = buildBase('debug'); }, 4 * TIMEOUT);
  return {
    now: () => { expect(now.error, 'this checkout\'s deep-gpu builds').toBe(''); return now.bin; },
    base: () => { expect(base.error, `the merge base ${BASE.slice(0, 12)}'s deep-gpu builds`).toBe(''); return base.bin; },
  };
}

export const NEAR_FRAME: Size = [1024, 1024];
export const NEAR_PX: readonly number[] = Array.from({ length: 33 }, (_, k) => 256 * 2 ** (k / 16));
export const FAR_PX = 90;
export const across = (px: number): string => `${px.toFixed(1)} px across`;
export const fenceDoc = (id: string, sha: string, px: number): JsonObject =>
  sessionDoc(id, NEAR_FRAME, 'work_product', { cam: camera(NEAR_FRAME[0] / px), sky: DARK_SKY, mat: cutout(sha), fence: square('mat') });

export function drawFence(bin: string, out: string, map: Asset, pxs: readonly number[]): Frame[] {
  const names = pxs.map((px) => `fence-${px.toFixed(3)}`);
  const replies = runGpu(bin, out, pxs.map((px, i) => drawCall(out, names[i]!, fenceDoc(names[i]!, map.sha, px), [map], ['final', 'ids'])));
  return replies.map((r, i) => frameOf(out, r, NEAR_FRAME, `the fence square at ${across(pxs[i]!)}`));
}

export function pixelsWhere(frame: Frame, named: (id: string) => boolean): number {
  expect(frame.ids, 'the object-ID pass is in the reply').not.toBeNull();
  let n = 0;
  for (let y = 0; y < frame.ids!.height; y++) for (let x = 0; x < frame.ids!.width; x++) { const id = frame.ids!.at(x, y); if (id !== null && named(id)) n++; }
  return n;
}
export const fencePixels = (frame: Frame): number => pixelsWhere(frame, (id) => id === 'fence');

export function expectSpreadIn(now: string, base: string, out: string, map: Asset): void {
  const [mine] = drawFence(now, out, map, [FAR_PX]);
  const [theirs] = drawFence(base, out, map, [FAR_PX]);
  console.log(`${AC4}: at ${across(FAR_PX)} the fence keeps ${fencePixels(mine!)} px here and ${fencePixels(theirs!)} px on the merge base`);
  expect(mine!.raw['ids'], `the spread is in this checkout: at ${across(FAR_PX)}, farther than 256 px, the fence's IDs are not the merge base's`).not.toBe(theirs!.raw['ids']);
}

function filesUnder(root: string): string[] {
  if (!existsSync(root)) return [];
  return readdirSync(root, { recursive: true, withFileTypes: true })
    .filter((e) => e.isFile() && e.name.endsWith('.ts') && !relative(root, join(e.parentPath, e.name)).split('/').includes('node_modules'))
    .map((e) => relative(root, join(e.parentPath, e.name))).sort();
}
export function changedFiles(here: string, there: string): string[] {
  const [mine, theirs] = [filesUnder(here), filesUnder(there)];
  return [
    ...theirs.filter((f) => !mine.includes(f)).map((f) => `${f} is gone`),
    ...mine.filter((f) => !theirs.includes(f)).map((f) => `${f} is new`),
    ...mine.filter((f) => theirs.includes(f) && !readFileSync(join(here, f)).equals(readFileSync(join(there, f)))).map((f) => `${f} differs`),
  ];
}

export function run3257(out: string): Map<string, string> {
  const report = join(out, '3257-report.json');
  const args = [join(REPO, 'node_modules', 'vitest', 'vitest.mjs'), 'run', '--root', SUITE_3257, '--no-file-parallelism', '--testTimeout=3600000', '--hookTimeout=3600000', '--reporter=json', `--outputFile=${report}`];
  const r = spawnSync(process.execPath, args, { cwd: REPO, env: { ...quietEnv(), NO_COLOR: '1' }, encoding: 'utf8', maxBuffer: 1 << 28, timeout: 3 * TIMEOUT, killSignal: 'SIGKILL' });
  expect(existsSync(report), `#3257's suite ran and wrote its report (exit ${String(r.status)}): ${(r.stderr ?? '').slice(-2000)}`).toBe(true);
  const parsed = JSON.parse(readFileSync(report, 'utf8')) as JsonValue;
  const results = new Map<string, string>();
  const files = isObject(parsed) && Array.isArray(parsed['testResults']) ? parsed['testResults'] : [];
  for (const file of files) for (const t of isObject(file) && Array.isArray(file['assertionResults']) ? file['assertionResults'] : []) {
    if (isObject(t) && typeof t['title'] === 'string') results.set(t['title'], String(t['status']));
  }
  return results;
}

export const HD: Size = [1920, 1080];
export const FPS = 60;
export const FRAMES = 120;
export type Cards = 'mask' | 'plain';
const ROWS = 25;
const COLUMNS = 40;
const unlit = (params: JsonObject): JsonObject => ({ kind: 'material@1', params: { base_color: [1, 1, 1, 1], unlit: true, ...params } });
export function cardsDoc(id: string, sha: string, cards: Cards): JsonObject {
  const materials: Record<string, JsonObject> = cards === 'mask'
    ? { mask: cutout(sha) }
    : { opaque: unlit({ alpha_mode: 'opaque', maps: { base_color: sha } }), bare: unlit({ alpha_mode: 'mask' }) };
  const items: Record<string, JsonObject> = {
    cam: { kind: 'camera@1', params: { projection: 'perspective', position: [0, 0, 0], target: [0, 0, -1000], fov: 60, near: 0.1 } }, sky: DARK_SKY, ...materials,
  };
  for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLUMNS; c++) {
    const d = 6 + 4 * r;
    const x = ((c + 0.5) / COLUMNS - 0.5) * 2 * d * Math.tan(Math.PI / 6) * 0.9;
    items[`card_${r}_${c}`] = square(cards === 'mask' ? 'mask' : (r * COLUMNS + c) % 2 ? 'bare' : 'opaque', x, -(d + 0.02 * c));
  }
  const dolly: JsonObject = { target: 'items/cam/params/position/2', type: 'f32', keys: { k0: { t: '0s', value: 0, interp: 'linear' }, k1: { t: `${FRAMES / FPS}s`, value: -2, interp: 'linear' } } };
  return sessionDoc(id, HD, 'work_product', items, { channels: { dolly } });
}

export function timedCall(out: string, name: string, map: Asset, cards: Cards): JsonObject {
  const doc = cardsDoc(name, map.sha, cards);
  return { ...view3dCall({ doc: writeJson(out, name, doc), look: PLAIN_LOOK, size: HD, frames: FRAMES, fps: FPS, capture: [], timings: true }), assets: { [map.sha]: map.path } };
}
export function idsAtFrameZero(bin: string, out: string, map: Asset): string {
  const doc = cardsDoc('cards-mask-ids', map.sha, 'mask');
  const [reply] = runGpu(bin, out, [drawCall(out, 'cards-mask-ids', doc, [map], ['ids'])]);
  const frame = frameOf(out, reply!, HD, 'the 1,000 mask cards, frame 0');
  expect(pixelsWhere(frame, (id) => id.startsWith('card_')), 'the mask cards are drawn').toBeGreaterThan(0);
  return String(frame.raw['ids']);
}
