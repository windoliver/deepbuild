import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { expect } from 'vitest';
import { encodedInputs, fixtureInputs, paramsOf } from '../../../../packages/extension-host/src/index.ts';
import { decodePng, encodePng, type Image } from '../../161/helpers.ts';

export type { Image };
export type Json = { [key: string]: any };

export const REPO = fileURLToPath(new URL('../../../../', import.meta.url));
export const ASSET_TOOLS = join(REPO, 'packages', 'jobs', 'asset-tools');
export const PIXEL_CHECKS = join(ASSET_TOOLS, 'check', 'pixel.mjs');
export const PLANT_ENV = 'DEEP_195_PLANT';
export const TIMEOUT = 3_600_000;
export const TRIPLE = `${process.arch}-${process.platform}`;
export const AC = { 1: 'AC1 #195.536be21b', 4: 'AC4 #195.07f1a349', 5: 'AC5 #195.0fb61206', 7: 'AC7 #195.b7455caa' } as const;
export const SPRITE_KIND = 'sprite.procedural';
export const SPRITE_TOOL = 'deep-sprite@1.0.0';
export const DETERMINISM_FIXTURE = 'seed-195';

export const sha256 = (b: Uint8Array | string): string => createHash('sha256').update(b).digest('hex');
export const show = (v: unknown, n = 1500): string => (JSON.stringify(v) ?? 'undefined').slice(0, n);
const message = (e: unknown): string => (e instanceof Error ? e.message : String(e));

export type Palette = string | string[];
export interface PixelChecks {
  gridHolds(assets: { name: string; bytes: Buffer }[], palette: Palette, cell: number): string[] | Promise<string[]>;
  framesHold(sprite: Buffer, palette: Palette, o?: { drift?: number; loop?: boolean }): string[] | Promise<string[]>;
}
export async function pixelChecks(): Promise<PixelChecks> {
  let m: Record<string, unknown> = {};
  try { m = (await import(pathToFileURL(PIXEL_CHECKS).href)) as Record<string, unknown>; } catch (e) { expect.fail(`packages/jobs/asset-tools/check/pixel.mjs can't be loaded: ${message(e)}`); }
  const missing = ['gridHolds', 'framesHold'].filter((n) => typeof m[n] !== 'function');
  expect(missing, 'packages/jobs/asset-tools/check/pixel.mjs exports gridHolds and framesHold as functions').toEqual([]);
  return m as unknown as PixelChecks;
}

type CheckFn = (spec: unknown) => Promise<unknown>;
export interface AssetTools { jobs: Record<string, Json>; tools: { kind: string; d: Json }[]; checks: Record<string, CheckFn> }
let registered: Promise<AssetTools | string> | undefined;
async function registerOnce(): Promise<AssetTools | string> {
  const out: AssetTools = { jobs: {}, tools: [], checks: {} };
  const deep = new Proxy({}, {
    get: (_t, name) => {
      if (name === 'then') return undefined;
      if (name === 'registerJob') return async (kind: unknown, d: unknown) => { out.jobs[String(kind)] = JSON.parse(JSON.stringify(d ?? {})) as Json; };
      if (name === 'registerJobTool') return async (kind: unknown, d: unknown) => { out.tools.push({ kind: String(kind), d: JSON.parse(JSON.stringify(d ?? {})) as Json }); };
      if (name === 'registerCheck') return async (n: unknown, fn: unknown) => { if (typeof fn === 'function') out.checks[String(n)] = fn as CheckFn; };
      return async () => undefined;
    },
  });
  try {
    const plugin = (await import(pathToFileURL(join(ASSET_TOOLS, 'index.ts')).href)) as { default?: (d: unknown) => Promise<void> };
    await plugin.default?.(deep);
  } catch (e) {
    return `packages/jobs/asset-tools/index.ts couldn't register its kinds: ${message(e)}`;
  }
  return out;
}
export async function assetTools(): Promise<AssetTools> {
  const t = await (registered ??= registerOnce());
  expect(typeof t === 'string' ? t : '', 'the asset-tools plug-in registers its kinds, tools and checks').toBe('');
  return t as AssetTools;
}
export async function registersPixelGrid(): Promise<void> {
  const a = await assetTools();
  expect(Object.keys(a.checks), 'the asset-tools plug-in registers the check pixel.grid, which a drawing with pixel runs').toContain('pixel.grid');
}

export interface SpriteTool { dir: string; entry: string; kind: Json }
export async function spriteTool(): Promise<SpriteTool> {
  const a = await assetTools();
  const kind = a.jobs[SPRITE_KIND];
  expect(kind ? '' : `the asset-tools plug-in registers no job kind ${SPRITE_KIND}; it registers ${Object.keys(a.jobs).join(', ')}`).toBe('');
  const tool = a.tools.find((t) => t.kind === SPRITE_KIND && t.d['tool'] === SPRITE_TOOL);
  expect(tool ? '' : `the asset-tools plug-in registers no tool ${SPRITE_TOOL} for ${SPRITE_KIND}: ${show(a.tools.filter((t) => t.kind === SPRITE_KIND).map((t) => t.d['tool']))}`).toBe('');
  const run = tool!.d['run'] as Json | undefined;
  expect(typeof run?.['dir'] === 'string' && typeof run['entry'] === 'string', `${SPRITE_TOOL} runs as its own files (run {dir, entry}): ${show(run)}`).toBe(true);
  return { dir: String(run!['dir']), entry: String(run!['entry']), kind: kind! };
}

export interface Ran { outputs: Record<string, Buffer>; refused: string | null }
export function runSprite(t: SpriteTool, params: Json, inputs: Json = {}, plant?: string): Ran {
  const env: NodeJS.ProcessEnv = { ...process.env, DEEP_TARGET_TRIPLE: TRIPLE };
  for (const k of Object.keys(env)) if (k.startsWith('GIT_') || k === PLANT_ENV) delete env[k];
  if (plant) env[PLANT_ENV] = plant;
  const r = spawnSync(process.execPath, [join(ASSET_TOOLS, t.dir, t.entry)], {
    cwd: join(ASSET_TOOLS, t.dir), input: JSON.stringify({ params, inputs }), encoding: 'utf8', maxBuffer: 1 << 28, env, timeout: 600_000, killSignal: 'SIGKILL',
  });
  const what = `${SPRITE_TOOL}${plant ? ` planted ${plant}` : ''} on ${show(params, 300)}`;
  expect(r.status, `${what} exits 0: ${(r.stderr ?? '').slice(-1500)}`).toBe(0);
  const answer = JSON.parse((r.stdout ?? '').trim().split('\n').pop() || '{}') as Json;
  if (typeof answer['refused'] === 'string') return { outputs: {}, refused: answer['refused'] };
  const outputs = (answer['outputs'] ?? {}) as Record<string, string>;
  return { outputs: Object.fromEntries(Object.entries(outputs).map(([n, b]) => [n, Buffer.from(b, 'base64')])), refused: null };
}
export function spriteOf(ran: Ran, what: string): Buffer {
  expect(ran.refused, `${what} isn't refused`).toBeNull();
  expect(ran.outputs['sprite']?.length ?? 0, `${what} writes the output sprite; it wrote ${Object.keys(ran.outputs).join(', ') || 'nothing'}`).toBeGreaterThan(0);
  return ran.outputs['sprite']!;
}

const expectedBytes = (want: unknown): Buffer => (typeof want === 'string' ? Buffer.from(want, 'utf8') : Buffer.from(String((want as Json)?.['base64'] ?? ''), 'base64'));
export function determinismFixtureDiffers(t: SpriteTool, plant?: string): string[] {
  const fixtures = ((t.kind['qualification'] as Json | undefined)?.['fixtures'] ?? []) as Json[];
  const f = fixtures.find((x) => x['name'] === DETERMINISM_FIXTURE);
  expect(f ? '' : `${SPRITE_KIND} declares no qualification fixture ${DETERMINISM_FIXTURE}; it declares ${fixtures.map((x) => String(x['name'])).join(', ') || 'none'}`).toBe('');
  const expectations = (f!['expect'] ?? {}) as Json;
  expect(Object.keys(expectations), `the fixture ${DETERMINISM_FIXTURE} expects the sprite's bytes`).toContain('sprite');
  const schema = t.kind['schema'] as Json;
  const ran = runSprite(t, paramsOf(schema['params'], f!['params']), encodedInputs(fixtureInputs(schema['inputs'] ?? {}, f!['inputs'] ?? {})), plant);
  if (ran.refused !== null) return [`refused: ${ran.refused}`];
  return Object.entries(expectations).filter(([n, want]) => !ran.outputs[n]?.equals(expectedBytes(want))).map(([n, want]) => `${n} is ${ran.outputs[n] ? sha256(ran.outputs[n]!) : 'missing'} where ${DETERMINISM_FIXTURE} expects ${sha256(expectedBytes(want))}`);
}

export const rgbOf = (hex: string): [number, number, number] => [parseInt(hex.slice(1, 3), 16), parseInt(hex.slice(3, 5), 16), parseInt(hex.slice(5, 7), 16)];
export const hexOf = (r: number, g: number, b: number): string => `#${[r, g, b].map((c) => c.toString(16).padStart(2, '0')).join('')}`;
export const blank = (width: number, height: number): Image => ({ width, height, rgba: new Uint8Array(width * height * 4) });
export function put(img: Image, x: number, y: number, rgb: readonly number[], alpha = 255): void {
  const o = (y * img.width + x) * 4;
  img.rgba[o] = rgb[0]!; img.rgba[o + 1] = rgb[1]!; img.rgba[o + 2] = rgb[2]!; img.rgba[o + 3] = alpha;
}
export function rect(img: Image, x0: number, y0: number, w: number, h: number, hex: string): Image {
  for (let y = y0; y < y0 + h; y++) for (let x = x0; x < x0 + w; x++) put(img, x, y, rgbOf(hex));
  return img;
}
export function strip(frames: Image[]): Image {
  const h = frames[0]!.height;
  const out = blank(frames.reduce((s, f) => s + f.width, 0), h);
  let left = 0;
  for (const f of frames) {
    for (let y = 0; y < h; y++) out.rgba.set(f.rgba.subarray(y * f.width * 4, (y + 1) * f.width * 4), (y * out.width + left) * 4);
    left += f.width;
  }
  return out;
}
export const png = (img: Image): Buffer => encodePng(img.width, img.height, img.rgba);
export const unpng = (bytes: Buffer): Image => decodePng(bytes);
export function firstWhere(img: Image, off: (rgba: Uint8Array) => boolean): [number, number] | null {
  for (let y = 0; y < img.height; y++) for (let x = 0; x < img.width; x++) {
    const o = (y * img.width + x) * 4;
    if (off(img.rgba.subarray(o, o + 4))) return [x, y];
  }
  return null;
}
export const inPalette = (palette: string[]) => (p: Uint8Array): boolean => palette.includes(hexOf(p[0]!, p[1]!, p[2]!));
export function offGrid(img: Image, palette: string[]): string[] {
  const out: string[] = [];
  const ok = inPalette(palette);
  for (let y = 0; y < img.height; y++) for (let x = 0; x < img.width; x++) {
    const o = (y * img.width + x) * 4;
    const a = img.rgba[o + 3]!;
    if (a !== 0 && a !== 255) out.push(`(${x}, ${y}) has alpha ${a}`);
    else if (a === 255 && !ok(img.rgba.subarray(o, o + 4))) out.push(`(${x}, ${y}) is ${hexOf(img.rgba[o]!, img.rgba[o + 1]!, img.rgba[o + 2]!)}, outside the palette`);
  }
  return out;
}
export const naming = (failures: string[], code: string, ...parts: RegExp[]): string[] => failures.filter((f) => f.startsWith(code) && parts.every((p) => p.test(f)));
export const pixelAt = (x: number, y: number): RegExp => new RegExp(`\\(${x}, ${y}\\)`);
export const frameNamed = (n: number): RegExp => new RegExp(`\\bframe ${n}\\b`);
