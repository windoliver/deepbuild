import { spawnSync } from 'node:child_process';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect } from 'vitest';
import { isCheckResult } from '../../../packages/conformance/src/index.ts';
import { MASKS, PIXEL_CHECKS, PLUGIN, atlasJob, encodeInputs, rgbaPng, sha256, toolFor, type Inputs, type JsonObject, type Rgba } from '../195/jobs/fixtures.ts';
import { decodePng, px, type Image } from '../467/helpers.ts';

export { MASKS, decodePng, px, sha256, type Image, type Inputs, type JsonObject };

export const PLANT_ENV = 'DEEP_2374_PLANT';
export const PLANTS = {
  corner: 'seams_corner_pixels_only',
  failsSuspect: 'seams_fails_suspect',
  noNotice: 'seams_no_notice',
  oneAxis: 'seams_x_axis_only',
  ragged: 'transitions_ragged_into_edge',
  skips: 'transitions_skip_seams',
  linear: 'seams_evidence_linear',
} as const;
export type Plant = (typeof PLANTS)[keyof typeof PLANTS];

export const TIMEOUT = 600_000;
const CHILD = fileURLToPath(new URL('./check-child.mjs', import.meta.url));
const TRIPLE = `${process.arch}-${process.platform}`;
export const CELL = 16;
export const SCALE = 4;
export const EVIDENCE = CELL * 3 * SCALE;

export const show = (v: unknown, n = 1500): string => (JSON.stringify(v) ?? 'undefined').slice(0, n);
const message = (e: unknown): string => (e instanceof Error ? e.message : String(e));

export const COLORS = {
  dark: '#3d6b34', light: '#74a84a',
  greys: ['#101418', '#2b2f3a', '#4f5563', '#8a919e', '#e8e6df'],
  floor: ['#c98a6b', '#e58a4e'], water: ['#2e4f86', '#4f8ccf'],
} as const;

const rgb = (hex: string): [number, number, number] => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)) as [number, number, number];
export const tilePng = (color: (x: number, y: number) => string): Buffer => rgbaPng(CELL, CELL, (x, y) => [...rgb(color(x, y)), 255] as Rgba);

const GRASS_TUFTS = new Set(['15,5', '0,6', '3,2', '4,3', '4,4', '9,9', '10,10', '10,11', '11,12', '6,13', '7,14', '12,0', '13,15', '2,9', '2,10', '8,5', '14,8']);
export const TILES = {
  grass: tilePng((x, y) => (GRASS_TUFTS.has(`${x},${y}`) ? COLORS.dark : COLORS.light)),
  flat: tilePng(() => COLORS.dark),
  shaded: tilePng((x, y) => (y < x ? COLORS.light : COLORS.dark)),
  suspect: tilePng((x, y) => ((x === 0 && y >= 4 && y <= 6) || (x === 1 && y === 5) ? COLORS.dark : COLORS.light)),
  wall: tilePng((x, y) => (x === 3 || x === 11 ? COLORS.greys[0] : COLORS.greys[Math.floor((y * 5) / CELL)]!)),
  floor: tilePng((x, y) => ((3 * x + 5 * y) % 16 === 0 || (x === 7 && y >= 2 && y <= 4) ? COLORS.floor[1] : COLORS.floor[0])),
  water: tilePng((x, y) => ((5 * x + 3 * y + 4) % 16 === 0 || (x === 10 && y >= 8 && y <= 10) ? COLORS.water[1] : COLORS.water[0])),
  waterSeam: tilePng((x, y) => (y >= 8 - Math.ceil(x / 2) && y < 8 + Math.floor(x / 2) ? COLORS.water[1] : COLORS.water[0])),
};

const linear = (c: number): number => { const v = c / 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
export function oklab(hex: string): [number, number, number] {
  const [r, g, b] = rgb(hex).map(linear) as [number, number, number];
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s];
}
export const oklabDistance = (p: string, q: string): number => { const a = oklab(p); const b = oklab(q); return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]); };
export const ROW = oklabDistance(COLORS.dark, COLORS.light);

function cleanEnv(plant?: Plant): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = {};
  for (const [k, v] of Object.entries(process.env)) if (!k.startsWith('GIT_') && !/^DEEP_\d+_PLANT$/.test(k)) env[k] = v;
  env['DEEP_TARGET_TRIPLE'] = TRIPLE;
  if (plant) env[PLANT_ENV] = plant;
  return env;
}

type Call = { op: 'kinds' } | { op: 'check'; name: string; spec: JsonObject } | { op: 'outputs'; kind: string; spec: JsonObject } | { op: 'hold'; tiles: Record<string, string>; options: JsonObject };
function child(calls: Call[], plant?: Plant): any[] {
  const input = JSON.stringify({ plugin: join(PLUGIN, 'index.ts'), pixel: PIXEL_CHECKS, calls });
  const r = spawnSync(process.execPath, [CHILD], { cwd: PLUGIN, input, encoding: 'utf8', maxBuffer: 1 << 30, env: cleanEnv(plant), timeout: 300_000, killSignal: 'SIGKILL' });
  expect(r.status, `the plug-in's checks run in a child${plant ? ` with ${PLANT_ENV}=${plant}` : ''}: ${(r.stderr ?? '').slice(-1500)}`).toBe(0);
  return JSON.parse(r.stdout) as any[];
}
const answered = (a: any, what: string): any => { expect(a?.error ?? '', what).toBe(''); return a; };

export async function registersSeams(): Promise<void> {
  const [k] = child([{ op: 'kinds' }]);
  answered(k, 'the asset-tools plug-in registers its kinds');
  expect(k.checks, 'the asset-tools plug-in registers the check kind tiles.seams beside tiles.coverage').toEqual(expect.arrayContaining(['tiles.coverage', 'tiles.seams']));
}

export interface Verdict { outcome: string; failures: { message: string }[]; evidence: string[]; readings?: Record<string, number>; readout?: string[] }
export const failuresOf = (v: Verdict): string[] => v.failures.map((f) => String(f.message));
export const noticesOf = (v: Verdict): string[] => (v.readout ?? []).filter((l) => /^tiles\.seam_suspect(?![A-Za-z0-9_])/.test(l));
export function seamsCheck(spec: JsonObject, plant?: Plant): Verdict {
  const [a] = child([{ op: 'check', name: 'tiles.seams', spec }], plant);
  const v = answered(a, `tiles.seams runs${plant ? ` planted ${plant}` : ''}`).verdict as Verdict;
  expect(isCheckResult(v) ? '' : show(v), 'tiles.seams answers a well-formed check result').toBe('');
  return v;
}

export interface Hold { failures: string[]; notices: string[]; readings: Record<string, number>; evidence: Record<string, Buffer> }
export function seamsHold(tiles: Record<string, Buffer>, options: JsonObject, plant?: Plant): Hold {
  const [a] = child([{ op: 'hold', tiles: Object.fromEntries(Object.entries(tiles).map(([n, b]) => [n, b.toString('base64')])), options }], plant);
  const h = answered(a, `check/pixel.mjs's seamsHold runs${plant ? ` planted ${plant}` : ''}`).hold as { failures: string[]; notices: string[]; readings: Record<string, number>; evidence: Record<string, string> };
  return { ...h, evidence: Object.fromEntries(Object.entries(h.evidence).map(([k, b]) => [k, Buffer.from(b, 'base64')])) };
}

export interface Ran { refused: string | null; outputs: Record<string, Buffer> }
export async function runJob(kind: string, job: { params: JsonObject; inputs: Inputs }, plant?: Plant): Promise<Ran> {
  const t = await toolFor(kind);
  expect(typeof t === 'string' ? t : '', `the asset-tools plug-in registers ${kind} and its tool`).toBe('');
  if (typeof t === 'string') return { refused: t, outputs: {} };
  const r = spawnSync(process.execPath, [join(PLUGIN, t.dir, t.entry)], { cwd: join(PLUGIN, t.dir), input: JSON.stringify({ params: job.params, inputs: encodeInputs(job.inputs) }), encoding: 'utf8', maxBuffer: 1 << 30, env: cleanEnv(plant), timeout: 300_000, killSignal: 'SIGKILL' });
  expect(r.status, `${t.tool}${plant ? ` planted ${plant}` : ''} exits 0: ${(r.stderr ?? '').slice(-1500)}`).toBe(0);
  let answer: JsonObject = {};
  try { answer = JSON.parse((r.stdout ?? '').trim().split('\n').pop() || '{}') as JsonObject; } catch (e) { expect.fail(`${t.tool} answers no JSON: ${message(e)}`); }
  if (typeof answer['refused'] === 'string') return { refused: answer['refused'], outputs: {} };
  const outputs = (answer['outputs'] ?? {}) as Record<string, string>;
  return { refused: null, outputs: Object.fromEntries(Object.entries(outputs).map(([n, b]) => [n, Buffer.from(b, 'base64')])) };
}

export interface Report { stored: boolean; refused: string | null; outputs: Record<string, Buffer>; checks: string[]; verdicts: Record<string, Verdict>; lines: string[] }
export async function jobReport(kind: string, job: { params: JsonObject; inputs: Inputs }, plant?: Plant): Promise<Report> {
  const ran = await runJob(kind, job, plant);
  if (ran.refused !== null) return { stored: false, refused: ran.refused, outputs: {}, checks: [], verdicts: {}, lines: [ran.refused.replace(new RegExp(`^${esc(kind)}:\\s*`), '')] };
  const t = await toolFor(kind);
  const tool = typeof t === 'string' ? kind : t.tool;
  const spec = { kind, runner: tool, inputs: [], depth: 'job', oracle: 'code', contract: null, outputs: Object.fromEntries(Object.entries(ran.outputs).map(([n, b]) => [n, b.toString('base64')])), job: { params: job.params, inputs: encodeInputs(job.inputs) } };
  const [a] = child([{ op: 'outputs', kind, spec }], plant);
  const { names, verdicts } = answered(a, `${kind}'s output checks run${plant ? ` planted ${plant}` : ''}`) as { names: string[]; verdicts: Record<string, Verdict> };
  const failed = names.filter((n) => verdicts[n]?.outcome !== 'passed');
  return { stored: failed.length === 0, refused: null, outputs: ran.outputs, checks: names, verdicts, lines: failed.flatMap((n) => (verdicts[n]?.failures ?? []).map((f) => String(f.message))) };
}

export const PAIR: [string, string] = ['floor', 'water'];
export function transitions(bases: Record<string, Buffer>): { params: JsonObject; inputs: Inputs } {
  return { params: { bases: Object.fromEntries(Object.entries(bases).map(([c, b]) => [c, sha256(b)])), pairs: [PAIR], rules: 'corners_and_sides', seed: 2374, palette: 'dawn16' }, inputs: { bases: Object.values(bases) } };
}

export interface Packed { atlas: Buffer; index: Buffer }
export async function pack(tiles: Record<string, Buffer>): Promise<Packed> {
  const names = Object.keys(tiles);
  const side = Math.ceil(Math.sqrt(names.length));
  const ran = await runJob('atlas.pack', atlasJob(names, names.map((n) => tiles[n]!), [CELL, CELL], side * (CELL + 2) - 1));
  expect(ran.refused, 'atlas.pack packs the fixture tiles').toBeNull();
  return { atlas: ran.outputs['atlas']!, index: ran.outputs['index']! };
}
export function seamsSpec(p: Packed, fields: JsonObject): JsonObject {
  return {
    kind: 'tiles.seams', runner: 'deepbuild/asset-tools', inputs: [], depth: 'job', oracle: 'code', contract: null, outputs: {},
    job: { params: { atlas: sha256(p.atlas), index: sha256(p.index), ...fields, cell: [CELL, CELL], padding: 1 }, inputs: { atlas: p.atlas.toString('base64'), index: p.index.toString('base64') } },
  };
}
export async function seamsOn(tiles: Record<string, Buffer>, fields: JsonObject, plant?: Plant): Promise<Verdict> {
  return seamsCheck(seamsSpec(await pack(tiles), fields), plant);
}

const esc = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
export const hasCode = (text: string, code: string): boolean => new RegExp(`^${esc(code)}(?![A-Za-z0-9_])`).test(text);
export const namesWord = (text: string, w: string): boolean => new RegExp(`(^|[^A-Za-z0-9_])${esc(w)}([^A-Za-z0-9_]|$)`).test(text);
export const numbersIn = (text: string): number[] => (text.match(/-?\d+(?:\.\d+)?(?:e-?\d+)?/gi) ?? []).map(Number);
export const namesNumber = (text: string, v: number): boolean => numbersIn(text).some((n) => Math.abs(n - v) <= 0.005 + 0.01 * Math.abs(v));
export const hashesIn = (text: string): string[] => text.match(/(?<![0-9a-f])[0-9a-f]{64}(?![0-9a-f])/g) ?? [];

export function evidenceProblems(png: Buffer, tile: Buffer): string[] {
  let im: Image;
  try { im = decodePng(png); } catch (e) { return [`the evidence image doesn't read as an 8-bit RGB or RGBA PNG: ${message(e)}`]; }
  if (im.width !== EVIDENCE || im.height !== EVIDENCE) return [`the evidence image is ${im.width} × ${im.height} px, not ${EVIDENCE} × ${EVIDENCE}`];
  const t = decodePng(tile);
  const out: string[] = [];
  for (let by = 0; by < EVIDENCE / SCALE; by++) for (let bx = 0; bx < EVIDENCE / SCALE; bx++) {
    const colors = new Set<string>();
    for (let y = 0; y < SCALE; y++) for (let x = 0; x < SCALE; x++) colors.add(px(im, bx * SCALE + x, by * SCALE + y).join(','));
    const want = px(t, bx % CELL, by % CELL).join(',');
    if (colors.size > 1) out.push(`block (${bx}, ${by}), pixels (${bx * SCALE}, ${by * SCALE}) to (${bx * SCALE + SCALE - 1}, ${by * SCALE + SCALE - 1}), holds ${colors.size} colors: ${[...colors].join(' | ')}`);
    else if (![...colors].includes(want)) out.push(`block (${bx}, ${by}) is [${[...colors][0]}] where the tile's pixel (${bx % CELL}, ${by % CELL}) is [${want}]`);
  }
  return out;
}

export type Side = 'above' | 'right' | 'below' | 'left';
const SIDES: Record<Side, { bit: number; ends: [number, number] }> = {
  above: { bit: 1, ends: [128, 2] }, right: { bit: 4, ends: [2, 8] }, below: { bit: 16, ends: [8, 32] }, left: { bit: 64, ends: [32, 128] },
};
export const SIDE_WORDS: Record<string, Side> = { above: 'above', top: 'above', north: 'above', right: 'right', east: 'right', below: 'below', bottom: 'below', south: 'below', left: 'left', west: 'left' };
export const along = (side: Side): [number, number][] => Array.from({ length: CELL }, (_, i): [number, number] =>
  side === 'above' ? [i, 0] : side === 'below' ? [i, CELL - 1] : side === 'left' ? [0, i] : [CELL - 1, i]);
export function wholeSides(mask: number): { side: Side; whole: 'a' | 'b' }[] {
  return (Object.entries(SIDES) as [Side, { bit: number; ends: [number, number] }][]).flatMap(([side, s]): { side: Side; whole: 'a' | 'b' }[] =>
    mask & s.bit ? [{ side, whole: 'b' }] : mask & (s.ends[0] | s.ends[1]) ? [] : [{ side, whole: 'a' }]);
}
export interface EdgeOff { mask: number; side: Side; x: number; y: number }
export function edgesOff(tiles: Record<number, Image>, a: Image, b: Image): EdgeOff[] {
  const out: EdgeOff[] = [];
  for (const [m, t] of Object.entries(tiles)) for (const { side, whole } of wholeSides(Number(m))) {
    const base = whole === 'a' ? a : b;
    for (const [x, y] of along(side)) if (px(t, x, y).join(',') !== px(base, x, y).join(',')) out.push({ mask: Number(m), side, x, y });
  }
  return out;
}
