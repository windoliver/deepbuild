import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { expect } from 'vitest';

export { frameNamed, naming, pixelAt } from '../195/sprites/helpers.ts';

export type Json = { [key: string]: any };
export type Palette = string | string[];
export interface Asset { name: string; bytes: Buffer }

export const REPO = fileURLToPath(new URL('../../../', import.meta.url));
export const PALETTE_TOOL = join(REPO, 'packages', 'jobs', 'import', 'palette', 'palette.mjs');
export const PROCEDURAL_TOOL = join(REPO, 'packages', 'jobs', 'asset-tools', 'pixel', 'run-procedural.mjs');
export const PIXEL_CHECKS = join(REPO, 'packages', 'jobs', 'asset-tools', 'check', 'pixel.mjs');
export const PLANT_ENV = 'DEEP_2376_PLANT';
export const TIMEOUT = 600_000;
export const AC = {
  1: 'AC1 #2376.5d19209c',
  2: 'AC2 #2376.fe9bd30a',
  3: 'AC3 #2376.9cdfa90e',
  4: 'AC4 #2376.4f81beaf',
  5: 'AC5 #2376.dbc17bca',
} as const;

export const sha256 = (b: Uint8Array | string): string => createHash('sha256').update(b).digest('hex');
const message = (e: unknown): string => (e instanceof Error ? e.message : String(e));
const shown = (v: unknown, n = 600): string => (JSON.stringify(v) ?? 'undefined').slice(0, n);

function envWithPlant(plant?: string): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = { ...process.env, DEEP_TARGET_TRIPLE: `${process.arch}-${process.platform}` };
  for (const k of Object.keys(env)) if (k.startsWith('GIT_') || /^DEEP_\d+_PLANT$/.test(k)) delete env[k];
  if (plant) env[PLANT_ENV] = plant;
  return env;
}

export interface Ran { outputs: Record<string, Buffer>; refused: string | null }
export function runTool(entry: string, params: Json, inputs: Json, plant?: string): Ran {
  const what = `${relative(REPO, entry)}${plant ? ` planted ${plant}` : ''} on ${shown(params, 200)}`;
  expect(existsSync(entry), `the tool ${relative(REPO, entry)} exists`).toBe(true);
  const r = spawnSync(process.execPath, [entry], {
    cwd: dirname(entry), input: `${JSON.stringify({ params, inputs })}\n`, encoding: 'utf8', maxBuffer: 1 << 28, env: envWithPlant(plant), timeout: 300_000, killSignal: 'SIGKILL',
  });
  expect(r.status, `${what} exits 0: ${(r.stderr ?? '').slice(-1500)}`).toBe(0);
  let answer: Json = {};
  try { answer = JSON.parse((r.stdout ?? '').trim().split('\n').pop() || '{}') as Json; } catch (e) { expect.fail(`${what} answers one JSON line: ${message(e)}: ${(r.stdout ?? '').slice(0, 600)}`); }
  const outputs = Object.fromEntries(Object.entries((answer['outputs'] ?? {}) as Record<string, string>).map(([n, b]) => [n, Buffer.from(b, 'base64')]));
  return { outputs, refused: typeof answer['refused'] === 'string' ? answer['refused'] : null };
}

export const runPalette = (params: Json, file: Buffer, plant?: string): Ran => runTool(PALETTE_TOOL, params, { file: file.toString('base64') }, plant);
export const runProcedural = (params: Json, palettes: Buffer[], plant?: string): Ran => runTool(PROCEDURAL_TOOL, params, { palette: palettes.map((p) => p.toString('base64')) }, plant);

export interface PaletteAsset { bytes: Buffer; id: string; json: Json; colors: string[] }
export function paletteFrom(ran: Ran, what: string): PaletteAsset {
  expect(ran.refused, `${what} isn't refused`).toBeNull();
  const bytes = ran.outputs['palette'];
  expect(bytes ? '' : `${what} writes no output palette; it wrote ${Object.keys(ran.outputs).join(', ') || 'nothing'}`).toBe('');
  let json: Json = {};
  try { json = JSON.parse(bytes!.toString('utf8')) as Json; } catch (e) { expect.fail(`${what}'s palette asset is JSON: ${message(e)}`); }
  return { bytes: bytes!, id: sha256(bytes!), json, colors: Array.isArray(json['colors']) ? json['colors'] : [] };
}
export function reportFrom(ran: Ran, what: string): Json {
  const bytes = ran.outputs['report'];
  expect(bytes ? '' : `${what} writes no output report; it wrote ${Object.keys(ran.outputs).join(', ') || 'nothing'}`).toBe('');
  return JSON.parse(bytes!.toString('utf8')) as Json;
}
export const paletteAssetOf = (colors: string[]): Buffer => Buffer.from(JSON.stringify({ colors }));

export function firstColorDiffering(want: string[], got: string[], from: string): string | null {
  for (let i = 0; i < Math.max(want.length, got.length); i++) {
    if (want[i] !== got[i]) return `color ${i + 1} is ${got[i] ?? 'missing'}, where ${from} gives ${want[i] ?? 'none'}`;
  }
  return null;
}

type GridHolds = (assets: Asset[], palette: Palette, cell: number, palettes?: Buffer[]) => string[] | Promise<string[]>;
export async function gridFailures(assets: Asset[], palette: Palette, cell: number, palettes: Buffer[]): Promise<string[]> {
  let m: Record<string, unknown> = {};
  try { m = (await import(pathToFileURL(PIXEL_CHECKS).href)) as Record<string, unknown>; } catch (e) { expect.fail(`packages/jobs/asset-tools/check/pixel.mjs can't be loaded: ${message(e)}`); }
  expect(typeof m['gridHolds'], 'packages/jobs/asset-tools/check/pixel.mjs exports gridHolds').toBe('function');
  try { return await (m['gridHolds'] as GridHolds)(assets, palette, cell, palettes); } catch (e) { return [`threw: ${message(e)}`]; }
}

const GRID_IN_CHILD = `
const chunks = [];
for await (const c of process.stdin) chunks.push(c);
const a = JSON.parse(Buffer.concat(chunks).toString('utf8'));
const { gridHolds } = await import(a.url);
let out;
try { out = await gridHolds(a.assets.map((x) => ({ name: x.name, bytes: Buffer.from(x.bytes, 'base64') })), a.palette, a.cell, a.palettes.map((p) => Buffer.from(p, 'base64'))); } catch (e) { out = ['threw: ' + e.message]; }
process.stdout.write(JSON.stringify(out));
`;
export function gridFailuresPlanted(plant: string, assets: Asset[], palette: Palette, cell: number, palettes: Buffer[]): string[] {
  const input = JSON.stringify({ url: pathToFileURL(PIXEL_CHECKS).href, assets: assets.map((a) => ({ name: a.name, bytes: a.bytes.toString('base64') })), palette, cell, palettes: palettes.map((p) => p.toString('base64')) });
  const r = spawnSync(process.execPath, ['--input-type=module', '-e', GRID_IN_CHILD], { cwd: REPO, input, encoding: 'utf8', maxBuffer: 1 << 28, env: envWithPlant(plant), timeout: 300_000, killSignal: 'SIGKILL' });
  expect(r.status, `pixel.grid planted ${plant} runs: ${(r.stderr ?? '').slice(-1500)}`).toBe(0);
  return JSON.parse(r.stdout) as string[];
}

export function withoutPaletteName(lines: string[], name: string): string[] {
  return lines.map((l) => l.split(JSON.stringify(name)).join('').split(name).join('').replace(/\s+/g, ' ').replace(/ ([,.;:)])/g, '$1').trim());
}
