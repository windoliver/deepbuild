import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { decodePng, encodeRgbaPng, sha256, type Image } from '../467/helpers.ts';

export { decodePng, sha256, type Image };

export const ID = '#195.c9dd6e81';
export const REPO = fileURLToPath(new URL('../../../', import.meta.url));
export const PACKER = fileURLToPath(new URL('../../../packages/jobs/asset-tools/pixel/run-atlas.mjs', import.meta.url));
export const CELL = 16;
export const PADDING = 1;
export const SIZE = 512;

export type Rgba = [number, number, number, number];
export const NAMES: string[] = ['door_open', ...Array.from({ length: 39 }, (_, k) => `sprite_${String(k).padStart(2, '0')}`)];

export const insideColor = (k: number): Rgba => [(k * 53 + 17) % 256, (k * 29 + 101) % 256, (k * 7 + 3) % 256, 255];
export const edgeColor = (k: number, x: number, y: number): Rgba => [(k * 11 + x * 13) % 256, (k * 5 + y * 15 + 128) % 256, 200, 255];

export function spriteOf(k: number): Buffer {
  return encodeRgbaPng(CELL, CELL, (x, y) => (x === 0 || y === 0 || x === CELL - 1 || y === CELL - 1 ? edgeColor(k, x, y) : insideColor(k)));
}
export const SPRITES: Buffer[] = NAMES.map((_, k) => spriteOf(k));

export interface Packed { atlas: Buffer; index: Record<string, unknown>; indexBytes: Buffer; refused?: string | undefined }

export function packParams(names = NAMES, sprites = SPRITES) {
  return {
    params: { inputs: Object.fromEntries(names.map((n, k) => [n, sha256(sprites[k]!)])), cell: [CELL, CELL], padding: PADDING, size: SIZE },
    inputs: { tiles: sprites.map((b) => b.toString('base64')) },
  };
}

export function runPacker(env: Record<string, string> = {}): Packed {
  const ran = spawnSync(process.execPath, [PACKER], { input: JSON.stringify(packParams()), env: { ...process.env, ...env }, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  if (ran.status !== 0) throw Error(`the atlas.pack tool exited ${ran.status}: ${ran.stderr.slice(-1500)}`);
  const answer = JSON.parse(ran.stdout) as { outputs?: Record<string, string>; refused?: string };
  if (!answer.outputs) return { atlas: Buffer.alloc(0), index: {}, indexBytes: Buffer.alloc(0), refused: answer.refused };
  const indexBytes = Buffer.from(answer.outputs.index!, 'base64');
  return { atlas: Buffer.from(answer.outputs.atlas!, 'base64'), index: JSON.parse(indexBytes.toString('utf8')) as Record<string, unknown>, indexBytes };
}

export function numbersOf(index: Record<string, unknown>): Record<string, number> {
  const tiles = typeof index.tiles === 'object' && index.tiles !== null && !Array.isArray(index.tiles) ? (index.tiles as Record<string, unknown>) : index;
  return Object.fromEntries(Object.entries(tiles).filter(([, v]) => Number.isInteger(v)) as [string, number][]);
}

export function cellOrigin(k: number): [number, number] {
  const columns = Math.floor((SIZE + PADDING) / (CELL + 2 * PADDING));
  return [PADDING + (k % columns) * (CELL + 2 * PADDING), PADDING + Math.floor(k / columns) * (CELL + 2 * PADDING)];
}

export const pixelAt = (im: Image, x: number, y: number): Rgba => {
  const o = (y * im.width + x) * 4;
  return [im.rgba[o]!, im.rgba[o + 1]!, im.rgba[o + 2]!, im.rgba[o + 3]!];
};

export function placementFaults(im: Image, numbers: Record<string, number>): string[] {
  const faults: string[] = [];
  NAMES.forEach((name, k) => {
    const sprite = decodePng(SPRITES[k]!);
    const [x0, y0] = cellOrigin(numbers[name]!);
    for (let y = -PADDING; y < CELL + PADDING; y++) for (let x = -PADDING; x < CELL + PADDING; x++) {
      const want = pixelAt(sprite, Math.min(CELL - 1, Math.max(0, x)), Math.min(CELL - 1, Math.max(0, y)));
      const got = pixelAt(im, x0 + x, y0 + y);
      if (got.join() !== want.join() && faults.length < 10) faults.push(`${name} (number ${numbers[name]}) at atlas pixel (${x0 + x}, ${y0 + y}) is [${got.join(', ')}], not [${want.join(', ')}]`);
    }
  });
  return faults;
}
