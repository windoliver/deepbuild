import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { decodePng, encodeRgbaPng, type Image } from '../467/helpers.ts';

export const ID = '#195.c9dd6e81';
export const REPO = fileURLToPath(new URL('../../../', import.meta.url));
export const PLUGIN = join(REPO, 'packages', 'jobs', 'asset-tools');
export const SIDE = 16;
export const SIZE = 512;
export const PADDING = 1;
export const PLANT = 'atlas_padding_empty';
const PER_ROW = Math.floor((SIZE + PADDING) / (SIDE + 2 * PADDING));

export const NAMES = [
  'altar', 'anvil', 'arrow', 'axe', 'banner', 'barrel', 'bed', 'bell', 'bench', 'book',
  'bones', 'boots', 'bottle', 'bow', 'box', 'bridge', 'bucket', 'candle', 'cart', 'chest',
  'coin', 'crate', 'crown', 'door_closed', 'door_open', 'fence', 'flag', 'gem', 'grass', 'helmet',
  'key', 'ladder', 'lamp', 'lever', 'map', 'potion', 'ring', 'rope', 'shield', 'sword',
];

export type Rgba = [number, number, number, number];
export const sha256 = (bytes: Uint8Array | string): string => createHash('sha256').update(bytes).digest('hex');

function hue(k: number): [number, number, number] {
  const h = (k * 9) / 60;
  const x = Math.round(255 * (1 - Math.abs((h % 2) - 1)));
  const sector = Math.floor(h) % 6;
  return ([[255, x, 0], [x, 255, 0], [0, 255, x], [0, x, 255], [x, 0, 255], [255, 0, x]] as [number, number, number][])[sector]!;
}

export function spritePixel(k: number, x: number, y: number): Rgba {
  const [r, g, b] = hue(k);
  if (y === 0) return [r >> 1, g >> 1, b >> 1, 255];
  if (y === SIDE - 1) return [255 - r, 255 - g, 255 - b, 255];
  if (x === 0) return [b, r, g, 255];
  if (x === SIDE - 1) return [g, b, r, 255];
  return [r, g, b, 255];
}

export const spritePng = (k: number): Buffer => encodeRgbaPng(SIDE, SIDE, (x, y) => spritePixel(k, x, y));
export const SPRITES: Buffer[] = NAMES.map((_, k) => spritePng(k));

export const cellOrigin = (k: number): [number, number] => [PADDING + (k % PER_ROW) * (SIDE + 2 * PADDING), PADDING + Math.floor(k / PER_ROW) * (SIDE + 2 * PADDING)];

export interface Packed { atlas: Buffer; index: Buffer; image: Image; numbers: Record<string, number>; fields: Record<string, unknown> }
export interface Job { params: Record<string, unknown>; tiles: Buffer[] }

export function packJob(order: number[] = NAMES.map((_, k) => k)): Job {
  return {
    params: { inputs: Object.fromEntries(order.map((k) => [NAMES[k]!, sha256(SPRITES[k]!)])), cell: [SIDE, SIDE], padding: PADDING, size: SIZE },
    tiles: order.map((k) => SPRITES[k]!),
  };
}

export interface Registered { checks: Map<string, (spec: unknown) => Promise<any>>; tools: Map<string, { run: { dir: string; entry: string } }> }
export async function loadAssetTools(): Promise<Registered> {
  const mod = (await import(join(PLUGIN, 'index.ts'))) as { default: (deep: unknown) => Promise<void> };
  const checks = new Map<string, (spec: unknown) => Promise<any>>();
  const tools = new Map<string, { run: { dir: string; entry: string } }>();
  await mod.default({
    registerCheck: async (name: string, run: (spec: unknown) => Promise<any>) => { checks.set(name, run); },
    registerJob: async () => undefined,
    registerJobTool: async (kind: string, t: { run: { dir: string; entry: string } }) => { tools.set(kind, t); },
  });
  return { checks, tools };
}

export async function runAtlasPack(reg: Registered, job: Job, env: Record<string, string> = {}): Promise<{ outputs?: Record<string, string>; refused?: string }> {
  const tool = reg.tools.get('atlas.pack');
  if (!tool) throw Error('asset-tools registers no tool for atlas.pack');
  const entry = join(PLUGIN, tool.run.dir, tool.run.entry);
  const input = JSON.stringify({ params: job.params, inputs: { tiles: job.tiles.map((b) => b.toString('base64')) } });
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [entry], { cwd: join(PLUGIN, tool.run.dir), env: { PATH: process.env['PATH'] ?? '', ...env }, stdio: ['pipe', 'pipe', 'pipe'] });
    let out = '';
    let err = '';
    child.stdout.on('data', (d) => { out += String(d); });
    child.stderr.on('data', (d) => { err += String(d); });
    child.on('error', reject);
    child.on('close', (code) => {
      if (code !== 0) { reject(Error(`${entry} exited ${code}: ${err.slice(-2000)}`)); return; }
      resolve(JSON.parse(out));
    });
    child.stdin.end(input);
  });
}

export function packedOf(answer: { outputs?: Record<string, string>; refused?: string }): Packed {
  if (!answer.outputs) throw Error(`atlas.pack refused: ${answer.refused}`);
  const atlas = Buffer.from(answer.outputs['atlas'] ?? '', 'base64');
  const index = Buffer.from(answer.outputs['index'] ?? '', 'base64');
  const fields = JSON.parse(index.toString('utf8')) as Record<string, unknown>;
  const numbers = Object.fromEntries(Object.entries(fields).filter(([, v]) => typeof v === 'number')) as Record<string, number>;
  return { atlas, index, image: decodePng(atlas), numbers, fields };
}

export const at = (im: Image, x: number, y: number): Rgba => {
  const o = (y * im.width + x) * 4;
  return [im.rgba[o]!, im.rgba[o + 1]!, im.rgba[o + 2]!, im.rgba[o + 3]!];
};

export function cellProblems(im: Image, k: number, n: number): string[] {
  const [x0, y0] = cellOrigin(n);
  const found: string[] = [];
  for (let y = -PADDING; y < SIDE + PADDING; y++) {
    for (let x = -PADDING; x < SIDE + PADDING; x++) {
      const want = spritePixel(k, Math.min(SIDE - 1, Math.max(0, x)), Math.min(SIDE - 1, Math.max(0, y)));
      const got = at(im, x0 + x, y0 + y);
      if (got.join() !== want.join()) found.push(`${NAMES[k]} (number ${n}) at atlas (${x0 + x}, ${y0 + y}) is ${got.join(',')}, not ${want.join(',')}`);
    }
  }
  return found;
}

export const pixelSpec = (job: Job, packed: Packed): unknown => ({
  job: { params: job.params, inputs: { tiles: job.tiles.map((b) => b.toString('base64')) } },
  outputs: { atlas: packed.atlas.toString('base64'), index: packed.index.toString('base64') },
});
