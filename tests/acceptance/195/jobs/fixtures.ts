// The #195 jobs suite's fixtures and its way into the asset-tools plug-in, with no test runner in them, so the budget
// script reads them too: RGBA PNGs written here, the 40 sprites, the base tiles, the rule sets' masks worked from the
// pack's rules, and the plug-in's tools registered through a stand-in `deep` and run from their own folder.
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { deflateSync } from 'node:zlib';

export type JsonObject = { [key: string]: unknown };
export type Rgb = [number, number, number];
export type Rgba = [number, number, number, number];

export const REPO = fileURLToPath(new URL('../../../../', import.meta.url));
export const PLUGIN = join(REPO, 'packages', 'jobs', 'asset-tools');
export const PIXEL_CHECKS = join(PLUGIN, 'check', 'pixel.mjs');
export const PLANT_ENV = 'DEEP_195_PLANT';
export const TRIPLE = `${process.arch}-${process.platform}`;

export const sha256 = (b: Uint8Array | string): string => createHash('sha256').update(b).digest('hex');
export const hex = ([r, g, b]: Rgb): string => `#${[r, g, b].map((v) => v.toString(16).padStart(2, '0')).join('')}`;
export const byCodePoint = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);

export function seeded(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const CRC = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
const crc32 = (b: Buffer): number => { let c = 0xffffffff; for (const x of b) c = CRC[(c ^ x) & 0xff]! ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
function chunk(type: string, data: Buffer): Buffer {
  const head = Buffer.alloc(4); head.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, 'latin1'), data]);
  const tail = Buffer.alloc(4); tail.writeUInt32BE(crc32(body));
  return Buffer.concat([head, body, tail]);
}
export function rgbaPng(width: number, height: number, pixel: (x: number, y: number) => Rgba): Buffer {
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(width, 0); ihdr.writeUInt32BE(height, 4); ihdr[8] = 8; ihdr[9] = 6;
  const raw = Buffer.alloc((width * 4 + 1) * height);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) raw.set(pixel(x, y), y * (width * 4 + 1) + 1 + x * 4);
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}

export const SPRITE_NAMES = [
  'barrel', 'bat', 'bones', 'book', 'bush', 'chest_closed', 'chest_open', 'coin', 'crate', 'door_closed',
  'door_open', 'flag', 'gem', 'grass', 'heart', 'key', 'ladder', 'lamp', 'lava', 'lever_off',
  'lever_on', 'mushroom', 'potion', 'rock', 'rope', 'sand', 'shield', 'sign', 'skull', 'slime',
  'spikes', 'stairs', 'stone', 'sword', 'torch', 'tree', 'wall', 'water', 'web', 'wood',
];
export const RIM: Rgb[] = [
  [26, 28, 44], [93, 39, 93], [177, 62, 83], [239, 125, 87], [255, 205, 117], [167, 240, 112], [56, 183, 100], [37, 113, 121],
  [41, 54, 111], [59, 93, 201], [65, 166, 246], [115, 239, 247], [244, 244, 244], [148, 176, 194], [86, 108, 134], [51, 60, 87],
];
export const signature = (k: number): Rgb => [(37 * k + 40) % 256, (91 * k + 60) % 256, (53 * k + 120) % 256];
export function spritePixel(k: number, x: number, y: number): Rgba {
  if (x >= 2 && x < 14 && y >= 2 && y < 14) return [...signature(k), 255];
  return [...RIM[(5 * k + 3 * x + 7 * y + (x ^ y)) % RIM.length]!, 255];
}
export const spritePng = (k: number): Buffer => rgbaPng(16, 16, (x, y) => spritePixel(k, x, y));
export const tileNames = (n: number): string[] => Array.from({ length: n }, (_, k) => (k < SPRITE_NAMES.length ? SPRITE_NAMES[k]! : `tile_${String(k).padStart(3, '0')}`));

export const CLASS_COLORS: Record<string, [Rgb, Rgb]> = {
  floor: [[143, 110, 76], [118, 88, 58]],
  wall: [[96, 96, 108], [70, 70, 84]],
  water: [[46, 112, 186], [34, 88, 158]],
  grass: [[82, 154, 68], [60, 126, 50]],
};
export const paletteOf = (classes: string[]): string[] => classes.flatMap((c) => CLASS_COLORS[c]!.map(hex));
export function basePixel(cls: string, seed: number, w: number): (x: number, y: number) => Rgba {
  const r = seeded(seed);
  const spots = Array.from({ length: w * 4 }, () => r());
  const [main, dot] = CLASS_COLORS[cls]!;
  return (x, y) => [...(spots[(x * 7 + y * 13) % spots.length]! < 0.3 ? dot : main), 255];
}
export const basePng = (cls: string, seed: number, w: number, h: number): Buffer => rgbaPng(w, h, basePixel(cls, seed, w));

export type RuleSet = 'sides' | 'corners_and_sides' | 'edges_6';
export const canonical = (m: number): number => {
  let c = m;
  if (m & (1 | 4)) c |= 2;
  if (m & (4 | 16)) c |= 8;
  if (m & (16 | 64)) c |= 32;
  if (m & (64 | 1)) c |= 128;
  return c;
};
const upTo = (n: number): number[] => Array.from({ length: n }, (_, m) => m);
export const MASKS: Record<RuleSet, number[]> = {
  sides: upTo(16),
  corners_and_sides: upTo(256).filter((m) => canonical(m) === m),
  edges_6: upTo(64),
};
export const FULL: Record<RuleSet, number> = { sides: 15, corners_and_sides: 255, edges_6: 63 };
export const T_JUNCTION = 234;

type CheckFn = (spec: unknown) => Promise<{ outcome?: string; failures?: { message?: string }[] }>;
export interface JobTool { kind: string; tool: string; dir: string; entry: string; qualification: JsonObject; outputs: string[]; checks: string[]; run: Record<string, CheckFn> }

let registered: Promise<{ jobs: { kind: string; d: JsonObject }[]; tools: { kind: string; d: JsonObject }[]; checks: Record<string, CheckFn> } | string> | undefined;
async function registerOnce(): Promise<{ jobs: { kind: string; d: JsonObject }[]; tools: { kind: string; d: JsonObject }[]; checks: Record<string, CheckFn> } | string> {
  const jobs: { kind: string; d: JsonObject }[] = [];
  const tools: { kind: string; d: JsonObject }[] = [];
  const checks: Record<string, CheckFn> = {};
  const deep = new Proxy({}, {
    get: (_t, name) => {
      if (name === 'then') return undefined;
      if (name === 'registerJob') return async (kind: unknown, d: unknown) => { jobs.push({ kind: String(kind), d: JSON.parse(JSON.stringify(d ?? {})) as JsonObject }); };
      if (name === 'registerJobTool') return async (kind: unknown, d: unknown) => { tools.push({ kind: String(kind), d: JSON.parse(JSON.stringify(d ?? {})) as JsonObject }); };
      if (name === 'registerCheck') return async (n: unknown, fn: unknown) => { if (typeof fn === 'function') checks[String(n)] = fn as CheckFn; };
      return async () => undefined;
    },
  });
  try {
    const plugin = (await import(pathToFileURL(join(PLUGIN, 'index.ts')).href)) as { default?: (d: unknown) => Promise<void> };
    await plugin.default?.(deep);
  } catch (e) {
    return `packages/jobs/asset-tools/index.ts couldn't register its kinds: ${e instanceof Error ? e.message : String(e)}`;
  }
  return { jobs, tools, checks };
}

export async function toolFor(kind: string): Promise<JobTool | string> {
  const r = await (registered ??= registerOnce());
  if (typeof r === 'string') return r;
  const job = r.jobs.find((j) => j.kind === kind);
  if (!job) return `packages/jobs/asset-tools registers no job kind ${kind}; it registers ${r.jobs.map((j) => j.kind).join(', ')}`;
  const mine = r.tools.filter((t) => t.kind === kind);
  if (mine.length !== 1) return `packages/jobs/asset-tools registers ${mine.length} tools for ${kind}, not one`;
  const d = mine[0]!.d;
  const run = d['run'] as JsonObject | undefined;
  if (typeof run?.['dir'] !== 'string' || typeof run['entry'] !== 'string') return `the ${kind} tool doesn't run as its own files (run {dir, entry}): ${JSON.stringify(run)}`;
  const names = Array.isArray(job.d['output_checks']) ? (job.d['output_checks'] as unknown[]).map(String) : [];
  const missing = names.filter((n) => !r.checks[n]);
  if (missing.length) return `${kind} names output checks no registerCheck registers: ${missing.join(', ')}`;
  return {
    kind, tool: String(d['tool']), dir: run['dir'], entry: run['entry'], qualification: (d['qualification'] ?? {}) as JsonObject,
    outputs: Object.keys((job.d['outputs'] ?? {}) as JsonObject), checks: names, run: Object.fromEntries(names.map((n) => [n, r.checks[n]!])),
  };
}

export type Inputs = Record<string, Buffer | Buffer[]>;
export const encodeInputs = (inputs: Inputs): Record<string, string | string[]> =>
  Object.fromEntries(Object.entries(inputs).map(([n, b]) => [n, Array.isArray(b) ? b.map((x) => x.toString('base64')) : b.toString('base64')]));

export interface Ran { status: number | null; stderr: string; outputs: Record<string, Buffer>; refused: string | null; ms: number }
export function runTool(t: JobTool, params: JsonObject, inputs: Inputs, plant?: string): Ran {
  const env: NodeJS.ProcessEnv = {};
  for (const [k, v] of Object.entries(process.env)) if (!k.startsWith('GIT_') && k !== PLANT_ENV) env[k] = v;
  env['DEEP_TARGET_TRIPLE'] = TRIPLE;
  if (plant) env[PLANT_ENV] = plant;
  const input = JSON.stringify({ params, inputs: encodeInputs(inputs) });
  const t0 = performance.now();
  const r = spawnSync(process.execPath, [join(PLUGIN, t.dir, t.entry)], { cwd: join(PLUGIN, t.dir), input, encoding: 'utf8', maxBuffer: 1 << 30, env, timeout: 1_800_000, killSignal: 'SIGKILL' });
  const ms = performance.now() - t0;
  let answer: JsonObject = {};
  try { answer = JSON.parse((r.stdout ?? '').trim().split('\n').pop() || '{}') as JsonObject; } catch { answer = {}; }
  const outputs = (answer['outputs'] ?? {}) as Record<string, string>;
  return {
    status: r.status, stderr: (r.stderr ?? '').slice(-2000), ms,
    refused: typeof answer['refused'] === 'string' ? answer['refused'] : null,
    outputs: Object.fromEntries(Object.entries(outputs).map(([n, b]) => [n, Buffer.from(b, 'base64')])),
  };
}

export function atlasJob(names: string[], pngs: Buffer[], cell: [number, number], size: number): { params: JsonObject; inputs: Inputs } {
  return { params: { inputs: Object.fromEntries(names.map((n, i) => [n, sha256(pngs[i]!)])), cell, padding: 1, size }, inputs: { tiles: pngs } };
}
export function transitionsJob(bases: Record<string, Buffer>, pairs: [string, string][], rules: RuleSet, seed: number): { params: JsonObject; inputs: Inputs } {
  return {
    params: { bases: Object.fromEntries(Object.entries(bases).map(([c, b]) => [c, sha256(b)])), pairs, rules, seed, palette: paletteOf(Object.keys(bases)) },
    inputs: { bases: Object.values(bases) },
  };
}
