import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { AC, HD, TILE, TIMEOUT, arr, failsNaming, finalOf, framesOf, none, renderFinal, useDir, type JsonValue, type Planted } from './helpers.ts';

const dir = useDir();
const PIXEL_BYTES = 16;

interface Light { hash: JsonValue; tile: JsonValue | undefined; pixels: Buffer }
function lightOf(planted: Planted | undefined, what: string): Light {
  const { reply, out } = renderFinal(dir(), { size: HD, path: { samples: 64 }, targets: ['final', 'linear'], ...(planted ? { planted } : {}) });
  const final = finalOf(reply, what);
  const pixels = readFileSync(join(out, `${String(framesOf(reply, what)[0]!['linear'])}.f32`));
  expect(pixels.length, `${what}: its light holds every pixel of the 1080p frame`).toBe(HD[0] * HD[1] * PIXEL_BYTES);
  return { hash: arr(final['frame_hashes'], `${what}: final.frame_hashes`)[0]!, tile: final['tile'], pixels };
}
function tilesApart(a: Buffer, b: Buffer): string[] {
  const out: string[] = [];
  for (let top = 0; top < HD[1]; top += TILE[1]) for (let left = 0; left < HD[0]; left += TILE[0]) {
    const wide = Math.min(TILE[0], HD[0] - left) * PIXEL_BYTES; let rows = 0;
    for (let y = top; y < Math.min(top + TILE[1], HD[1]); y++) {
      const at = (y * HD[0] + left) * PIXEL_BYTES;
      if (!a.subarray(at, at + wide).equals(b.subarray(at, at + wide))) rows++;
    }
    if (rows) out.push(`tile (${left / TILE[0]}, ${top / TILE[1]}) at pixel [${left}, ${top}] differs from the untiled frame in ${rows} rows`);
  }
  return out;
}
function againstUntiled(planted?: Planted): string[] {
  const tiled = lightOf(planted, planted ?? 'the tiled final');
  expect(tiled.tile, 'a 1080p final, over 1 MP, is traced in tiles of 1,024²').toEqual(TILE);
  const untiled = lightOf('final_untiled', 'the untiled final');
  expect(untiled.tile, 'the untiled final is traced whole').toEqual(HD);
  return [...(tiled.hash === untiled.hash ? [] : [`two frame hashes: ${String(tiled.hash)} tiled, ${String(untiled.hash)} untiled`]), ...tilesApart(tiled.pixels, untiled.pixels)];
}

describe(`${AC[2]} tiles change nothing in a final`, () => {
  it(`${AC[2]} a 1080p final at 64 samples, tiled and untiled, gives one frame hash`, () => {
    none(againstUntiled(), 'the tiled final against the untiled one');
  }, TIMEOUT);

  it(`${AC[2]} planted seed_from_tile_pixel gives two frame hashes and fails, naming the tiles`, () => {
    failsNaming(againstUntiled('seed_from_tile_pixel'), ['two frame hashes', 'tile (1, 0)', 'tile (0, 1)', 'tile (1, 1)'], 'a seed from tile-local pixels');
  }, TIMEOUT);
});
