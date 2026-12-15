import { spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { delimiter, join, resolve } from 'node:path';
import { afterAll, beforeAll, expect } from 'vitest';
import {
  DARK_SKY, PLAIN_LOOK, REPO, TIMEOUT, decodePng, framesOf, runGpu, sessionDoc, sha256, view3dCall, writeJson,
  type Frame, type JsonObject, type Planted, type Size, type Target,
} from '../1634/helpers.ts';
import { FENCE_SHARE, boxChain, fence, type Level } from '../3257/chains.ts';
import { cutout, gitEnv, square, type Asset } from '../3257/helpers.ts';
import { ktx } from '../1914/images.ts';
import { encodePng } from '../423/helpers.ts';

export const AC = {
  1: 'AC1 #3395.eb3a8586', 2: 'AC2 #3395.4a3d0416', 3: 'AC3 #3395.1a223ff7', 4: 'AC4 #3395.aaac5cfc',
  5: 'AC5 #3395.b8a07ef1', 6: 'AC6 #3395.7af5609b', 7: 'AC7 #3395.35011c5a', 8: 'AC8 #3395.93515142',
} as const;

export const BASE = '2a80f9215503b7f0f1b6c4f3b46b7c67e44e67bd';
const targetDir = (): string => { const t = process.env['CARGO_TARGET_DIR']; return t ? resolve(REPO, t) : join(REPO, 'target'); };
export function buildBase(scratch: string, release = false): { bin: string; error: string } {
  const own = join(targetDir(), 'acceptance-3395-base');
  const src = join(own, `src-${BASE.slice(0, 12)}`);
  const bin = join(scratch, release ? 'deep-gpu-base-release' : 'deep-gpu-base');
  if (!existsSync(join(src, '.exported'))) {
    rmSync(src, { recursive: true, force: true });
    mkdirSync(src, { recursive: true });
    const tar = `${src}.tar`;
    const a = spawnSync('git', ['archive', '--format=tar', '-o', tar, BASE], { cwd: REPO, encoding: 'utf8', env: gitEnv() });
    if (a.status !== 0) return { bin, error: `git archive ${BASE} failed: ${a.stderr}` };
    const x = spawnSync('tar', ['-xf', tar, '-C', src], { encoding: 'utf8' });
    rmSync(tar, { force: true });
    if (x.status !== 0) return { bin, error: `unpacking the merge base ${BASE} failed: ${x.stderr}` };
    writeFileSync(join(src, '.exported'), BASE);
  }
  const pinned = join(homedir(), '.rustup', 'toolchains', '1.99.1-aarch64-apple-darwin', 'bin');
  const env = {
    ...gitEnv(), PATH: existsSync(pinned) ? `${process.env['PATH'] ?? ''}${delimiter}${pinned}` : (process.env['PATH'] ?? ''),
    CARGO_TARGET_DIR: join(own, 'target'), CARGO_INCREMENTAL: process.env['CARGO_INCREMENTAL'] ?? '0', CARGO_PROFILE_DEV_DEBUG: process.env['CARGO_PROFILE_DEV_DEBUG'] ?? '0',
  };
  const args = ['build', '--locked', ...(release ? ['--release'] : []), '--bin', 'deep-gpu'];
  const b = spawnSync('cargo', args, { cwd: src, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, env });
  if (b.status !== 0) return { bin, error: `cargo ${args.join(' ')} at the merge base ${BASE} failed: ${b.error?.message ?? ''}${(b.stderr ?? '').split('\n').filter((l) => !/Blocking waiting|Compiling|Finished|Downloaded|Downloading/.test(l)).join('\n').slice(-4000)}` };
  copyFileSync(join(own, 'target', release ? 'release' : 'debug', 'deep-gpu'), bin);
  return { bin, error: '' };
}
export function useBase(): () => string {
  let dir = ''; let built = { bin: '', error: 'the build did not run' };
  beforeAll(() => { dir = mkdtempSync(join(tmpdir(), 'deep-3395-base-')); built = buildBase(dir); }, 3 * TIMEOUT);
  afterAll(() => { if (dir) rmSync(dir, { recursive: true, force: true }); dir = ''; });
  return () => { expect(built.error, `the merge base ${BASE.slice(0, 12)} builds: cargo build --locked --bin deep-gpu`).toBe(''); return built.bin; };
}

export type Twin = 'mask_cutoff_fixed' | 'mask_spread_by_level' | 'mask_hash_by_pixel';
export const draw = (bin: string, out: string, calls: JsonObject[], twin?: Twin): JsonObject[] =>
  runGpu(bin, out, calls, twin ? { planted: twin as unknown as Planted } : {});

export const FRAME: Size = [512, 512];
export const metresAt = (px: number): number => 512 / px;
export const pixelAt = (px: number): number => metresAt(px) / 256;
type V3 = [number, number, number];
export interface Pose { position: V3; target: V3 }
export const lookAt = ({ position, target }: Pose, fov = 90): JsonObject =>
  ({ kind: 'camera@1', params: { projection: 'perspective', position, target, fov, near: 0.1 } });
export const headOn = (px: number, shift: [number, number] = [0, 0]): Pose => {
  const [x, y] = [shift[0] * pixelAt(px), shift[1] * pixelAt(px)];
  return { position: [x, y, metresAt(px)], target: [x, y, 0] };
};
export const tiltedBy = (px: number, deg: number): Pose => {
  const r = (deg * Math.PI) / 180;
  return { position: [0, metresAt(px) * Math.sin(r), metresAt(px) * Math.cos(r)], target: [0, 0, 0] };
};

export const OPAQUE: JsonObject = { kind: 'material@1', params: { base_color: [1, 1, 1, 1], unlit: true } };
const BLACK: JsonObject = { kind: 'material@1', params: { base_color: [0, 0, 0, 1], unlit: true } };
const GROUND: JsonObject = { kind: 'slab@1', params: { size: [100, 100, 0.002] }, at: { pos: [0, -50, -0.501] }, material: 'ground_mat' };
interface FenceOptions { ground?: boolean; squareLast?: boolean; extra?: JsonObject }
export function fenceDoc(id: string, sha: string | null, pose: Pose, o: FenceOptions = {}): JsonObject {
  const fenceItems = { mat: sha === null ? OPAQUE : cutout(sha), fence: square('mat') };
  const groundItems = o.ground ? { ground_mat: BLACK, ground: GROUND } : {};
  const items = o.squareLast ? { cam: lookAt(pose), sky: DARK_SKY, ...groundItems, ...fenceItems } : { cam: lookAt(pose), sky: DARK_SKY, ...fenceItems, ...groundItems };
  return sessionDoc(id, FRAME, 'work_product', items, o.extra ?? {});
}

export interface Timing { fps?: number; from?: number; frames?: number; capture?: number[]; seeks?: { after: number; to: number }[]; timings?: boolean }
export const viewCall = (out: string, name: string, doc: JsonObject, assets: Asset[], targets: Target[], t: Timing = {}): JsonObject => ({
  ...view3dCall({ doc: writeJson(out, name, doc), look: PLAIN_LOOK, size: doc['size'] as Size, targets, ...t }),
  assets: Object.fromEntries(assets.map((a) => [a.sha, a.path])),
});
export const onlyFrame = (out: string, reply: JsonObject, size: Size, what: string): Frame => {
  const frames = framesOf(out, reply, size, what);
  expect(frames.length, `${what}: one frame captured`).toBe(1);
  return frames[0]!;
};

export function countOf(frame: Frame, id: string, what: string): number {
  expect(frame.ids, `${what}: the object-ID pass is in the reply`).not.toBeNull();
  let n = 0;
  for (let y = 0; y < frame.ids!.height; y++) for (let x = 0; x < frame.ids!.width; x++) if (frame.ids!.at(x, y) === id) n++;
  return n;
}
export interface View { name: string; pose: Pose }
export function fenceCounts(bin: string, out: string, map: Asset | null, views: readonly View[], twin?: Twin): number[] {
  const assets = map ? [map] : [];
  const calls = views.map((v, i) => viewCall(out, `${map ? 'fence' : 'opaque'}-${i}`, fenceDoc(`view-${i}`, map?.sha ?? null, v.pose), assets, ['ids']));
  return draw(bin, out, calls, twin).map((r, i) => countOf(onlyFrame(out, r, FRAME, views[i]!.name), 'fence', views[i]!.name));
}
export function sharesOver(bin: string, out: string, map: Asset, views: readonly View[], opaque: readonly number[], twin?: Twin): number[] {
  return fenceCounts(bin, out, map, views, twin).map((n, i) => {
    expect(opaque[i], `${views[i]!.name}: the opaque square covers some px`).toBeGreaterThan(0);
    return n / opaque[i]!;
  });
}

export const SHARE = FENCE_SHARE;
export const points = (v: number): string => `${(100 * v).toFixed(2)}%`;
export const off = (share: number, want: number, within: number): boolean => Math.abs(share - want) > within + 1e-9;

export function writeAsset(dir: string, name: string, bytes: Buffer): Asset {
  const path = join(dir, name);
  writeFileSync(path, bytes);
  return { sha: sha256(bytes), path };
}
const pngOf = (l: Level): Buffer => encodePng(l.w, l.h, (x, y) => [...l.px.subarray(4 * (y * l.w + x), 4 * (y * l.w + x) + 4)]);
export async function ktx2BoxFence(): Promise<{ bytes: Buffer; chain: Level[] }> {
  const chain = boxChain(fence());
  const given = Object.fromEntries(chain.map((l, i) => [`/l${i}.png`, pngOf(l)]));
  const made = await ktx(['create', '--format', 'R8G8B8A8_SRGB', '--assign-tf', 'srgb', '--assign-primaries', 'bt709', '--encode', 'uastc', '--uastc-quality', '4', '--levels', String(chain.length), ...chain.map((_, i) => `/l${i}.png`), '/fence.ktx2'], given, ['/fence.ktx2']);
  expect(made.code, `ktx create --encode uastc --levels ${chain.length} writes the box chain: ${made.out.slice(0, 1500)}`).toBe(0);
  return { bytes: made.files['/fence.ktx2']!, chain };
}
export async function ktx2Level(bytes: Buffer, level: number, w: number, h: number): Promise<Level> {
  const got = await ktx(['extract', '--level', String(level), '--transcode', 'rgba8', '--raw', '/a.ktx2', '/a.raw'], { '/a.ktx2': bytes }, ['/a.raw']);
  expect(got.code, `ktx extract --level ${level}: ${got.out.slice(0, 1500)}`).toBe(0);
  const px = new Uint8Array(got.files['/a.raw']!);
  expect(px.length, `level ${level} of the KTX2 holds ${w} × ${h} RGBA8 texels`).toBe(w * h * 4);
  return { w, h, px };
}

export const MOVE = { fps: 30, frames: 61, near: 128, far: 64 } as const;
const moveExtra = (): JsonObject => ({ channels: { dolly: { target: 'items/cam/params/position/2', type: 'f32', keys: { k0: { t: '0s', value: metresAt(MOVE.far), interp: 'linear' }, k1: { t: `${(MOVE.frames - 1) / MOVE.fps}s`, value: metresAt(MOVE.near), interp: 'linear' } } } } });
export const moveDoc = (id: string, sha: string | null, o: Omit<FenceOptions, 'extra'> = {}): JsonObject => fenceDoc(id, sha, headOn(MOVE.far), { ...o, extra: moveExtra() });
export const everyFrame = (): number[] => Array.from({ length: MOVE.frames }, (_, i) => i);

export const showsLight = (png: Buffer): (x: number, y: number) => boolean => {
  const im = decodePng(png);
  return (x, y) => { const o = 4 * (y * im.width + x); return im.rgba[o]! + im.rgba[o + 1]! + im.rgba[o + 2]! > 0; };
};
