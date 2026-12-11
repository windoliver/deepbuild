// Test-side tools for #195's text-and-pictures acceptance tests (README: Surfaces). The indexed look, the frame and
// index-target readers come from ../../464/helpers.ts, `deep-show run` from ../../161/helpers.ts, raster, atlas sets and
// the asset store from ../../1653/helpers.ts, PNG writing and the seeded generator from ../../467/helpers.ts, and the
// asset-tools plug-in's folder from ../../969/helpers.ts, all read only. This file adds the lazy builds, the shipped
// pixel@1 pack read as data, the text fixture and its expected cells, the two-GPU record, the pixel jobs run as their
// tools, and the fixtures the pictures draw. Nothing here stands in for the renderer, the pack check or a job.

import { spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { afterAll, expect } from 'vitest';
import {
  blocked, frameAt, indexedLook, readIndices, sha256, shown, thisFamily, FRAME_SIZE, SCALE, TARGET,
  type Frame, type Indices, type JsonObject,
} from '../../464/helpers.ts';
import { encodeRgbaPng, seeded } from '../../467/helpers.ts';
import { PLUGIN, TRIPLE } from '../../969/helpers.ts';

for (const k of Object.keys(process.env)) if (k.startsWith('GIT_')) delete process.env[k];

export const AC9 = 'AC9 #195.ad1ad2e5';
export const AC10 = 'AC10 #195.b3a91ed0';
export const TIMEOUT = 3_600_000;
export const REPO = resolve(PLUGIN, '..', '..', '..');
export const PIXEL_DIR = join(REPO, 'packs', 'pixel-1.0.0');
export const PIXEL_ID = 'deepbuild/pixel';
export const PIXEL_REF = 'deepbuild/pixel@1.0.0';
export const PLANT_ENV = 'DEEP_195_PLANT';
export const SECOND_GPU_ENV = 'DEEPBUILD_SECOND_GPU_RECORD_195';

export type Bin = 'deep-gpu' | 'deep-show' | 'deep-canvas-render';
const BUILD: Record<Bin, string[]> = {
  'deep-gpu': ['build', '--locked', '--bin', 'deep-gpu'],
  'deep-show': ['build', '--locked', '--bin', 'deep-show', '--no-default-features', '--features', 'full'],
  'deep-canvas-render': ['build', '--locked', '--bin', 'deep-canvas-render'],
};
const RUSTUP_BIN = '/opt/homebrew/opt/rustup/bin';
const targetDir = (): string => (process.env['CARGO_TARGET_DIR'] ? resolve(REPO, process.env['CARGO_TARGET_DIR']) : join(REPO, 'target'));
export function useBuilds(): (b: Bin) => string {
  let dir = '';
  const made = new Map<Bin, string>();
  afterAll(() => { if (dir) rmSync(dir, { recursive: true, force: true }); dir = ''; });
  return (b) => {
    const kept = made.get(b);
    if (kept) return kept;
    const env: NodeJS.ProcessEnv = {
      ...process.env, CARGO_INCREMENTAL: process.env['CARGO_INCREMENTAL'] ?? '0', CARGO_PROFILE_DEV_DEBUG: process.env['CARGO_PROFILE_DEV_DEBUG'] ?? '0',
      ...(existsSync(RUSTUP_BIN) ? { PATH: `${RUSTUP_BIN}:${process.env['PATH'] ?? ''}` } : {}),
    };
    const r = spawnSync('cargo', BUILD[b], { cwd: REPO, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, env });
    if (r.error) blocked(`cargo could not run (${r.error.message}); put Homebrew's rustup on PATH`);
    const said = (r.stderr ?? '').split('\n').filter((l) => !/Blocking waiting|Compiling|Finished|Downloaded|Downloading/.test(l)).join('\n').slice(-4000);
    expect(r.status, `${b} builds: cargo ${BUILD[b].join(' ')}\n${said}`).toBe(0);
    dir ||= mkdtempSync(join(tmpdir(), 'deep-195-text-bin-'));
    copyFileSync(join(targetDir(), 'debug', b), join(dir, b));
    made.set(b, join(dir, b));
    return join(dir, b);
  };
}

export function shippedPack(): JsonObject {
  const path = join(PIXEL_DIR, 'pack.json');
  expect(existsSync(path), `the pixel@1 pack ships at packs/pixel-1.0.0/pack.json`).toBe(true);
  return JSON.parse(readFileSync(path, 'utf8')) as JsonObject;
}
export interface PixelFont { cell: [number, number]; advance: number; baseline: number; glyphs: Record<string, string[]> }
export function shippedFont(name: string): PixelFont {
  const fonts = (shippedPack()['fonts'] ?? {}) as unknown as Record<string, PixelFont>;
  const font = fonts[name];
  expect(font, `the shipped pack's fonts hold ${name}: ${shown(Object.keys(fonts))}`).toBeDefined();
  return font!;
}

export const TEXT = '128';
export const TEXT_SCALE = 2;
export const GLYPH_STEP = 8;
export const TEXT_AT: [number, number] = [40, 30];
export const GLYPH_INDEX = 1;
export const GLYPH_COLOR = '#f2d14b';
export function textDoc(): JsonObject {
  const label: JsonObject = {
    id: 'label', kind: 'text@1', layer: 'main', name: 'label', order: 'a0',
    params: { text: TEXT, font: 'pixel@1/3x5', scale: TEXT_SCALE, paint: { fill: { role: 'glyph' } } },
    at: { pos: [TEXT_AT[0] * SCALE, TEXT_AT[1] * SCALE, 0] },
  };
  return {
    format: 1, id: 'text-195', profile: 'figure', title: 'Text 128 in the 3 × 5 pixel font', description: 'The #195 acceptance fixture: "128" in pixel@1/3x5 at scale 2.',
    size: [...FRAME_SIZE], seed: 195, transport: { span: '1s' }, requires: { modules: { effects: '^1' } }, budget: { class: 'figure' },
    packs: [PIXEL_REF], layers: { main: { writer: 'agent-a', title: 'Main', order: 'a1' } }, items: { label },
  };
}
export const textLook = (): JsonObject => ({ ...indexedLook('text-195', { glyph: GLYPH_COLOR }, ['glyph']), description: 'The #195 acceptance look: 320 × 180 indexed, ground and glyph.' });
export const textCall = (): JsonObject => ({ call: 'film2d', doc: textDoc(), look: textLook(), hash: true, frames: 1, capture: [0], targets: ['indices'], packs: [PIXEL_DIR] });

export type Planted = 'pixel_font_outlined';
export function drawText(bin: string, out: string, planted?: Planted): { frame: Frame; indices: Indices } {
  const args = ['run', ...(planted ? ['--planted', planted] : [])];
  const label = `deep-gpu ${args.join(' ')}`;
  const r = spawnSync(bin, args, { cwd: REPO, input: `${JSON.stringify({ out, calls: [textCall()] })}\n`, encoding: 'utf8', maxBuffer: 1024 * 1024 * 1024, timeout: 3_000_000, killSignal: 'SIGKILL' });
  if (r.error) throw Error(`${label}: ${r.error.message}`);
  expect(r.status, `${label} exits 0; stdout: ${(r.stdout ?? '').slice(0, 1500)}; stderr: ${(r.stderr ?? '').slice(-3000)}`).toBe(0);
  const answer = JSON.parse((r.stdout ?? '').trim().split('\n').pop() || '{}') as JsonObject;
  expect(answer['ok'], `${label} accepted the scenario: ${shown(answer)}`).toBe(true);
  const reply = (answer['replies'] as JsonObject[] | undefined)?.[0];
  expect(reply, `${label} answered the film2d call`).toBeDefined();
  const frame = frameAt(reply!, 0, `"128" in pixel@1/3x5${planted ? ` planted ${planted}` : ''}`);
  return { frame, indices: readIndices(out, frame, TARGET, 'the text\'s index target') };
}

export interface Cell { glyph: string; row: number; col: number }
export function wantedPixels(font: PixelFont): Map<string, Cell> {
  const want = new Map<string, Cell>();
  [...TEXT].forEach((glyph, g) => {
    const rows = font.glyphs[glyph] ?? [];
    rows.forEach((line, row) => [...line].forEach((c, col) => {
      if (c !== '#') return;
      for (let dy = 0; dy < TEXT_SCALE; dy++) for (let dx = 0; dx < TEXT_SCALE; dx++) {
        want.set(`${TEXT_AT[0] + g * GLYPH_STEP + col * TEXT_SCALE + dx},${TEXT_AT[1] + row * TEXT_SCALE + dy}`, { glyph, row, col });
      }
    }));
  });
  return want;
}
export function coverageFailures(idx: Indices, want: Map<string, Cell>): string[] {
  const problems: string[] = [];
  for (let y = 0; y < idx.height; y++) for (let x = 0; x < idx.width; x++) {
    const cell = want.get(`${x},${y}`);
    const got = idx.at(x, y);
    if (cell && got !== GLYPH_INDEX) problems.push(`pixel (${x}, ${y}) holds index ${got}, not the glyph's ${GLYPH_INDEX}: glyph '${cell.glyph}' row ${cell.row} lists a cell at column ${cell.col}`);
    if (!cell && got === GLYPH_INDEX) problems.push(`pixel (${x}, ${y}) holds the glyph's index ${GLYPH_INDEX}, but no glyph row of "${TEXT}" lists a cell there`);
  }
  return problems;
}

export function evidenceDir(): string {
  const dir = process.env['DEEPBUILD_EVIDENCE_DIR'] ?? join(tmpdir(), 'deep-195-evidence');
  mkdirSync(dir, { recursive: true });
  return dir;
}
export function sameOnTwoGpus(name: string, indices: Record<string, string>, what: string): void {
  const family = thisFamily();
  const path = join(evidenceDir(), `index-record-195-${name}-${family}.json`);
  writeFileSync(path, `${JSON.stringify({ issue: 195, gpu: { family }, indices }, null, 1)}\n`);
  console.log(`${what}: this GPU's index record: ${path}`);
  const ask = `one unblock ask: on a Mac whose GPU is another family than ${family}, at this tree, run \`npx vitest run --root tests/acceptance/195/text --no-file-parallelism -t "same indices on two GPUs"\` and name the record it writes (index-record-195-${name}-<family>.json in its DEEPBUILD_EVIDENCE_DIR) in ${SECOND_GPU_ENV}`;
  const other = process.env[SECOND_GPU_ENV];
  if (!other || !existsSync(other)) blocked(`${what} needs a second GPU and this machine has one (${family}); ${ask}`);
  const second = JSON.parse(readFileSync(other, 'utf8')) as { gpu?: { family?: string }; indices?: Record<string, string> };
  if (second.gpu?.family === undefined || second.gpu.family === family) blocked(`${what}: the record in ${SECOND_GPU_ENV} is from ${second.gpu?.family ?? 'no named GPU'}, not another family than ${family}; ${ask}`);
  for (const [k, h] of Object.entries(indices)) expect(second.indices?.[k], `${what}: ${k}'s indices on ${family} and on ${second.gpu.family} are the same bytes`).toBe(h);
}

export interface Installed { outcome: string; version: string; issues: JsonObject[]; problem: string }
export function readInstall(ran: { replies: JsonObject[]; problem: string }): Installed {
  if (ran.problem) return { outcome: '', version: '', issues: [], problem: ran.problem };
  const reply = ran.replies[0]!;
  return { outcome: String(reply['outcome']), version: String(reply['version']), issues: Array.isArray(reply['issues']) ? reply['issues'] as JsonObject[] : [], problem: '' };
}

type JobKind = 'atlas.pack' | 'tiles.transitions';
interface PixelTool { tool: string; dir: string; entry: string }
let registered: Promise<Record<JobKind, PixelTool> | string> | undefined;
async function register(): Promise<Record<JobKind, PixelTool> | string> {
  const tools: { kind: string; d: JsonObject }[] = [];
  const deep = new Proxy({}, {
    get: (_t, name) => {
      if (name === 'then') return undefined;
      if (name === 'registerJobTool') return async (kind: unknown, d: unknown) => { tools.push({ kind: String(kind), d: JSON.parse(JSON.stringify(d ?? {})) as JsonObject }); };
      return async () => undefined;
    },
  });
  try {
    const plugin = (await import(pathToFileURL(join(PLUGIN, 'index.ts')).href)) as { default?: (d: unknown) => Promise<void> };
    await plugin.default?.(deep);
  } catch (e) {
    return `packages/jobs/asset-tools/index.ts couldn't register its kinds: ${e instanceof Error ? e.message : String(e)}`;
  }
  const found: Partial<Record<JobKind, PixelTool>> = {};
  for (const kind of ['atlas.pack', 'tiles.transitions'] as const) {
    const mine = tools.filter((t) => t.kind === kind);
    if (mine.length !== 1) return `packages/jobs/asset-tools registers ${mine.length} tools for ${kind}, not one; it registers tools for ${[...new Set(tools.map((t) => t.kind))].join(', ')}`;
    const run = (mine[0]!.d['run'] ?? {}) as JsonObject;
    if (typeof run['dir'] !== 'string' || typeof run['entry'] !== 'string') return `the ${kind} tool doesn't run as its own files (run {dir, entry}): ${shown(run)}`;
    found[kind] = { tool: String(mine[0]!.d['tool']), dir: run['dir'], entry: run['entry'] };
  }
  return found as Record<JobKind, PixelTool>;
}
export async function runJob(kind: JobKind, params: JsonObject, inputs: Record<string, string[]>): Promise<Record<string, Buffer>> {
  const tools = await (registered ??= register());
  expect(typeof tools === 'string' ? tools : '', 'the asset-tools plug-in registers atlas.pack and tiles.transitions, each with one tool run by Node from its own folder').toBe('');
  const t = (tools as Record<JobKind, PixelTool>)[kind];
  const env: NodeJS.ProcessEnv = { ...process.env, DEEP_TARGET_TRIPLE: TRIPLE };
  delete env[PLANT_ENV];
  const r = spawnSync(process.execPath, [join(PLUGIN, t.dir, t.entry)], { cwd: join(PLUGIN, t.dir), input: JSON.stringify({ params, inputs }), encoding: 'utf8', maxBuffer: 1 << 30, env, timeout: 1_800_000, killSignal: 'SIGKILL' });
  const what = `the ${kind} tool ${t.tool}`;
  expect(r.status, `${what} exits 0: ${(r.stderr ?? '').slice(-1500)}`).toBe(0);
  const answer = JSON.parse((r.stdout ?? '').trim().split('\n').pop() || '{}') as JsonObject;
  expect(answer['refused'], `${what} answers, not refuses`).toBeUndefined();
  return Object.fromEntries(Object.entries((answer['outputs'] ?? {}) as Record<string, string>).map(([n, b]) => [n, Buffer.from(b, 'base64')]));
}
export const b64 = (b: Buffer): string => b.toString('base64');

export const PALETTE = [
  '#101820', '#3a2f4b', '#7a3b47', '#c8553d', '#f2a65a', '#f7e1a1', '#8fbf58', '#3e8a4f',
  '#2a5b5e', '#2f4f8f', '#5b8fd9', '#a6d6f0', '#f5f5f0', '#a3a8b0', '#5f6670', '#8a5a3c',
];
type Rgba = [number, number, number, number];
const color = (i: number): Rgba => { const h = PALETTE[i]!; return [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16), 255]; };
const CLEAR: Rgba = [0, 0, 0, 0];

export const SPRITE_NAMES = [
  'anvil', 'apple', 'arrow', 'axe', 'barrel', 'bat', 'bell', 'bomb', 'book', 'boots', 'bow', 'bread', 'chest', 'coin',
  'crown', 'door_closed', 'door_open', 'egg', 'fish', 'flag', 'gem', 'heart', 'helmet', 'key', 'ladder', 'lamp', 'leaf',
  'map', 'mushroom', 'potion', 'ring', 'rock', 'rope', 'scroll', 'shield', 'skull', 'slime', 'star', 'sword', 'torch',
];
const BODIES = [2, 3, 4, 6, 7, 9, 10, 15, 13, 8];
export function spritePng(k: number): Buffer {
  const next = seeded(195_000 + k);
  const on = Array.from({ length: 16 }, () => new Array<boolean>(16).fill(false));
  for (let y = 2; y < 14; y++) for (let x = 2; x < 8; x++) {
    const near = 1 - (Math.abs(y - 7.5) / 6 + (7.5 - x) / 6) / 2;
    if (next() < near * 0.95) { on[y]![x] = true; on[y]![15 - x] = true; }
  }
  const body = BODIES[k % BODIES.length]!;
  const at = (x: number, y: number): boolean => x >= 0 && y >= 0 && x < 16 && y < 16 && on[y]![x]!;
  return encodeRgbaPng(16, 16, (x, y) => {
    if (at(x, y)) return color(at(x, y - 1) ? body : 12);
    return at(x - 1, y) || at(x + 1, y) || at(x, y - 1) || at(x, y + 1) ? color(0) : CLEAR;
  });
}

export const CLASSES = ['floor', 'wall', 'water'] as const;
export const PAIRS: [string, string][] = [['floor', 'wall'], ['floor', 'water'], ['wall', 'water']];
export function basePng(cls: (typeof CLASSES)[number]): Buffer {
  return encodeRgbaPng(16, 16, (x, y) => {
    if (cls === 'floor') return color((x * 7 + y * 13) % 11 === 0 ? 15 : 4);
    if (cls === 'wall') return color(y % 4 === 3 || (x + (Math.floor(y / 4) % 2) * 4) % 8 === 7 ? 14 : 13);
    return color((x + 2 * y) % 9 === 0 ? 11 : (x + 2 * y) % 9 === 1 ? 10 : 9);
  });
}

export const writePictures = (dir: string, files: Record<string, Buffer>): Record<string, string> => {
  mkdirSync(dir, { recursive: true });
  return Object.fromEntries(Object.entries(files).map(([n, b]) => { writeFileSync(join(dir, n), b); return [n, sha256(b)]; }));
};
