import { spawnSync } from 'node:child_process';
import { copyFileSync, mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterAll, beforeAll, expect } from 'vitest';
import {
  arr, check, describeErrors, encodeRgbaPng, inconclusive, item, layersCall, num, obj, px, REPO, requireMetal, runGpu, sha256, shown,
  sideOf, type Image, type Issue, type JsonObject, type JsonValue,
} from '../467/helpers.ts';
import { putAssets } from '../1653/helpers.ts';

export { useDir } from '../467/helpers.ts';

export const AC = {
  1: 'AC1 #3989.87f39e2a',
  2: 'AC2 #3989.64356ff3',
  3: 'AC3 #3989.72f7887e',
} as const;

export type Bin = 'deep-layout' | 'deep-gpu' | 'deep-canvas-render';
const TARGET = process.env['CARGO_TARGET_DIR'] ? resolve(REPO, process.env['CARGO_TARGET_DIR']) : join(REPO, 'target');
const MIB = 1024 * 1024;

export function useBins(...names: Bin[]): (name: Bin) => string {
  let dir = ''; let error = ''; let blocked = ''; let unrun = '';
  const args = ['cargo', 'build', '--locked', ...names.flatMap((n) => ['--bin', n])];
  beforeAll(() => {
    const run = spawnSync(join(REPO, 'scripts', 'lease'), args, {
      cwd: REPO, encoding: 'utf8', maxBuffer: 64 * MIB,
      env: { ...process.env, CARGO_TARGET_DIR: TARGET, CARGO_INCREMENTAL: process.env['CARGO_INCREMENTAL'] ?? '0', CARGO_PROFILE_DEV_DEBUG: process.env['CARGO_PROFILE_DEV_DEBUG'] ?? '0' },
    });
    const said = `${run.stdout ?? ''}\n${run.stderr ?? ''}`;
    const tail = said.split('\n').filter((l) => !/Compiling|Blocking waiting|Downloaded|Downloading|Finished|^warning/.test(l)).join('\n').slice(-3000);
    if (run.error) { blocked = `scripts/lease could not run: ${run.error.message}`; return; }
    if (/cargo: (command )?not found/.test(said)) { blocked = 'this machine has no cargo'; return; }
    if (/INCONCLUSIVE no grant/.test(said)) { unrun = tail; return; }
    if (run.status !== 0) { error = `scripts/lease ${args.join(' ')} exited ${run.status}: ${tail}`; return; }
    dir = mkdtempSync(join(tmpdir(), 'deep-3989-oracle-bin-'));
    for (const n of names) copyFileSync(join(TARGET, 'debug', n), join(dir, n));
  }, 3_600_000);
  afterAll(() => { if (dir) rmSync(dir, { recursive: true, force: true }); dir = ''; });
  return (name) => {
    if (blocked) expect.fail(`BLOCKED: ${blocked}; this is not a pass`);
    if (unrun) inconclusive(`the build got no grant: ${unrun}`);
    expect(error, `scripts/lease ${args.join(' ')} builds`).toBe('');
    return join(dir, name);
  };
}

export type Rgba = [number, number, number, number];
export interface Texture { width: number; height: number; at: (x: number, y: number) => Rgba; png: Buffer }
const texture = (width: number, height: number, at: (x: number, y: number) => Rgba): Texture => ({ width, height, at, png: encodeRgbaPng(width, height, at) });
export const GRID = texture(64, 64, (x, y) => [4 * x, 4 * y, 128, 255]);
export const OTHER = texture(64, 64, (x, y) => [252 - 4 * x, 4 * y, 32, 255]);
export const WIDE = texture(80, 80, (x, y) => [3 * x, 3 * y, 224, 255]);

export const SIZE: [number, number] = [320, 180];
export type Side = 'left' | 'top' | 'right' | 'bottom';
export type Margins = Partial<Record<Side, number>>;
export type Mode = 'stretch' | 'tile' | 'tile_fit';
export interface Patch { texture: Texture; region?: [number, number, number, number]; margins?: Margins; drawCenter?: boolean; axisH?: Mode; axisV?: Mode }

const json = (m: Margins): JsonObject => Object.fromEntries(Object.entries(m));
export function doc(id: string, items: JsonObject[]): JsonObject {
  return {
    format: 1, id, profile: 'figure', title: `#3989 oracle ${id}`, description: `The #3989 Oracle lane's document ${id}.`, size: SIZE,
    budget: { class: 'figure' }, layers: { main: { writer: 'agent-a', title: 'Main', order: 'a0' } },
    items: Object.fromEntries(items.map((i) => [String(i['id']), i])),
  };
}
export function fieldsOf(p: Omit<Patch, 'texture'>): JsonObject {
  return {
    ...(p.region ? { region: p.region } : {}),
    ...(p.margins ? { margins: json(p.margins) } : {}),
    ...(p.drawCenter === undefined ? {} : { draw_center: p.drawCenter }),
    ...(p.axisH ? { axis_h: p.axisH } : {}),
    ...(p.axisV ? { axis_v: p.axisV } : {}),
  };
}
export const patchDoc = (id: string, asset: string, fields: JsonObject): JsonObject =>
  doc(id, [item('patch', 'nine_patch@1', 'a1', { asset, box: [0, 0, SIZE[0], SIZE[1]], ...fields })]);
export const layoutDoc = (id: string, margins?: Margins): JsonObject => doc(id, [
  item('frame', 'frame@1', 'a0', { layout: 'row' }),
  item('patch', 'nine_patch@1', 'a0', { asset: sha256(GRID.png), box: [0, 0, 0, 0], ...(margins ? { margins: json(margins) } : {}) }, { parent: 'frame' }),
]);

export function solveAll(bin: string, docs: JsonObject[], what: string): Record<string, number[]>[] {
  const r = spawnSync(bin, ['solve'], { cwd: REPO, input: `${docs.map((d) => JSON.stringify({ doc: d })).join('\n')}\n`, encoding: 'utf8', maxBuffer: 64 * MIB });
  expect(r.status, `${what}: deep-layout solve exits 0; stderr: ${(r.stderr ?? '').slice(-2000)}`).toBe(0);
  const lines = (r.stdout ?? '').split('\n').filter((l) => l !== '');
  expect(lines.length, `${what}: one answer line per document`).toBe(docs.length);
  return lines.map((l, i) => {
    const out = obj(JSON.parse(l) as JsonValue, `${what} [${i}]: the answer`);
    expect(out['ok'], `${what} [${i}]: deep-layout solve lays it out: ${shown(out)}`).toBe(true);
    const boxes = obj(out['boxes'], `${what} [${i}]: boxes`);
    return Object.fromEntries(Object.entries(boxes).map(([id, b]) => [id, arr(b, `${what} [${i}]: boxes.${id}`).map((v, k) => num(v, `${what} [${i}]: boxes.${id}[${k}]`))]));
  });
}
export const sizesOf = (boxes: Record<string, number[]>): JsonObject => ({ patch: boxes['patch']?.slice(2) ?? null, frame: boxes['frame']?.slice(2) ?? null });

export interface Bench { store: string; out: string; assets: string[] }
export function bench(dir: string, textures: Texture[]): Bench {
  const store = join(dir, 'store'); const out = join(dir, 'out');
  mkdirSync(store); mkdirSync(out);
  return { store, out, assets: putAssets(store, textures.map((t) => t.png)) };
}

export function marginCheck(bin: string, store: string, d: JsonObject): { ok: JsonValue | undefined; refusals: Issue[]; listed: string } {
  const { answer, errors } = check(bin, d, { store });
  const refusals = errors.filter((e) => e.code === 'ui.nine_patch_margins' && e.path === 'items/patch/params/margins' && JSON.stringify(e.ids) === '["patch"]');
  return { ok: answer['ok'], refusals, listed: describeErrors(errors) };
}
export function expectPassed(bin: string, store: string, d: JsonObject, what: string): void {
  const c = marginCheck(bin, store, d);
  expect(c.ok, `${what} passes the check; its errors: ${c.listed}`).toBe(true);
}
export function expectRefused(bin: string, store: string, d: JsonObject, what: string): void {
  const c = marginCheck(bin, store, d);
  expect(c.ok, `${what} is refused at check; its errors: ${c.listed}`).toBe(false);
  expect(c.refusals.length, `${what}: an error ui.nine_patch_margins at items/patch/params/margins with ids [patch]; its errors: ${c.listed}`).toBeGreaterThan(0);
}

const EPS = 1e-6;
interface Spot { zone: 0 | 1 | 2; source: number | null }
function along(k: number, size: number, lo: number, hi: number, at: number, length: number, mode: Mode): Spot {
  if (k < lo) return { zone: 0, source: at + k };
  if (k >= size - hi) return { zone: 2, source: at + length - (size - k) };
  const run = size - lo - hi; const part = length - lo - hi; const t = k - lo;
  if (mode === 'tile') return { zone: 1, source: at + lo + (t % part) };
  const copy = run / (mode === 'tile_fit' ? Math.max(1, Math.round(run / part)) : 1);
  const c = Math.floor(t / copy + EPS);
  if (t + 1 > (c + 1) * copy + EPS) return { zone: 1, source: null };
  const a = ((t - c * copy) * part) / copy; const b = ((t + 1 - c * copy) * part) / copy;
  const n = Math.floor(a + EPS);
  return { zone: 1, source: b <= n + 1 + EPS ? at + lo + n : null };
}
const ZONES = [['top-left corner', 'top edge', 'top-right corner'], ['left edge', 'centre', 'right edge'], ['bottom-left corner', 'bottom edge', 'bottom-right corner']];

export function pictureFailures(im: Image, p: Patch, who: string): string[] {
  const [W, H] = SIZE;
  if (im.width !== W || im.height !== H) return [`${who}: the picture is ${im.width} × ${im.height}, not ${W} × ${H}`];
  const m = { left: 0, top: 0, right: 0, bottom: 0, ...p.margins };
  const [rx, ry, rw, rh] = p.region ?? [0, 0, p.texture.width, p.texture.height];
  const failures: string[] = [];
  const judged = [[0, 0, 0], [0, 0, 0], [0, 0, 0]];
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const sx = along(x, W, m.left, m.right, rx, rw, p.axisH ?? 'stretch');
    const sy = along(y, H, m.top, m.bottom, ry, rh, p.axisV ?? 'stretch');
    const got = px(im, x, y);
    if (sx.zone === 1 && sy.zone === 1 && p.drawCenter === false) {
      judged[1]![1]! += 1;
      if (got[3] !== 0) failures.push(`${who}: pixel (${x}, ${y}) inside the centre rect reads alpha ${got[3]}, not 0`);
      continue;
    }
    if (sx.source === null || sy.source === null) continue;
    judged[sy.zone]![sx.zone]! += 1;
    const want = p.texture.at(sx.source, sy.source);
    if (got.some((v, i) => v !== want[i])) failures.push(`${who}: pixel (${x}, ${y}) is [${got.join(', ')}], not source pixel (${sx.source}, ${sy.source}) [${want.join(', ')}]`);
  }
  const widths = [m.left, W - m.left - m.right, m.right]; const heights = [m.top, H - m.top - m.bottom, m.bottom];
  for (let zy = 0; zy < 3; zy++) for (let zx = 0; zx < 3; zx++) {
    if (widths[zx]! > 0 && heights[zy]! > 0 && judged[zy]![zx] === 0) failures.push(`${who}: no pixel of the ${ZONES[zy]![zx]} could be judged`);
  }
  return failures;
}

export const RENDERERS = ['vello_cpu', 'gpu_layer'] as const;
export interface Case { name: string; patch: Patch }
export function drawFailures(bin: string, dir: string, cases: Case[], what: string): string[] {
  requireMetal();
  const textures = [...new Set(cases.map((c) => c.patch.texture))];
  const b = bench(dir, textures);
  const assetOf = new Map(textures.map((t, i) => [t, b.assets[i]!]));
  const calls = cases.map((c, i) => ({ ...layersCall(patchDoc(`nine-patch-${i}`, assetOf.get(c.patch.texture)!, fieldsOf(c.patch)), [...RENDERERS]), store: b.store }));
  const replies = runGpu(bin, b.out, calls);
  return cases.flatMap((c, i) => RENDERERS.flatMap((r) => pictureFailures(sideOf(b.out, replies[i]!, r, `${what}: ${c.name} by ${r}`).image, c.patch, `${c.name} by ${r}`)));
}
export function clean(failures: string[], what: string): void {
  expect(failures.length, `${what}: ${failures.length} failures, the first:\n  ${failures.slice(0, 30).join('\n  ')}`).toBe(0);
}
