import { describe, expect, it } from 'vitest';
import {
  AC, STONE, bake, brief, decodePng, encoded, failure, keptNothing, layeredStone, materialAt, plant, proof, stored, tempDir, texel, tilePoint, withWorld,
  type Image, type MapName, type World,
} from './helpers.ts';

const TILE = STONE.tile;
const SIZE = STONE.size;
const MAPS: MapName[] = ['base_color', 'normal', 'roughness'];

const PARAMS = { mode: 'tile' as const, maps: MAPS, size: SIZE, tiles: { materials: ['stone'], tile: TILE, periodic: true } };

async function bakedMaps(w: World, ran: Awaited<ReturnType<typeof bake>>): Promise<Record<string, Image>> {
  const out: Record<string, Image> = {};
  for (const m of MAPS) out[m] = decodePng(await stored(w, ran, m));
  return out;
}
function edgesAgainstCanvas(maps: Record<string, Image>, doc: ReturnType<typeof layeredStone>): string[] {
  const rows = Array.from({ length: SIZE }, (_, j) => tilePoint(SIZE, j, SIZE, TILE));
  const cols = Array.from({ length: SIZE }, (_, i) => tilePoint(i, SIZE, SIZE, TILE));
  const surfaces = materialAt(tempDir(), doc, 'stone', [...rows, ...cols], [TILE, TILE]);
  const wrong: string[] = [];
  for (const m of MAPS as MapName[]) {
    for (let k = 0; k < SIZE; k++) {
      const left = texel(maps[m]!, 0, k); const pastRight = encoded(m, surfaces[k]!);
      if (left.some((v, c) => Math.abs(v - pastRight[c]!) > 1)) wrong.push(`${m}: left column row ${k} is ${left.join(', ')}, the canvas one texel past the right edge ${pastRight.join(', ')}`);
      const top = texel(maps[m]!, k, 0); const pastBottom = encoded(m, surfaces[SIZE + k]!);
      if (top.some((v, c) => Math.abs(v - pastBottom[c]!) > 1)) wrong.push(`${m}: top row column ${k} is ${top.join(', ')}, the canvas one texel past the bottom edge ${pastBottom.join(', ')}`);
    }
  }
  return wrong;
}
function seamsOverCentralDifference(maps: Record<string, Image>): string[] {
  const wrong: string[] = [];
  for (const m of MAPS) {
    const im = maps[m]!;
    for (let line = 0; line < SIZE; line++) for (const across of [true, false]) {
      const at = (k: number) => (across ? texel(im, ((k % SIZE) + SIZE) % SIZE, line) : texel(im, line, ((k % SIZE) + SIZE) % SIZE));
      for (let c = 0; c < 4; c++) {
        let interior = 0;
        for (let k = 1; k < SIZE - 1; k++) interior = Math.max(interior, Math.abs(at(k + 1)[c]! - at(k - 1)[c]!));
        for (const seam of [SIZE, 2 * SIZE]) {
          const jump = Math.abs(at(seam)[c]! - at(seam - 1)[c]!);
          if (jump > interior) wrong.push(`${m} channel ${c}: the seam at ${seam} of the 3 × 3 tiling ${across ? 'across row' : 'down column'} ${line} jumps ${jump}, the tile's own largest central difference there is ${interior}`);
        }
      }
    }
  }
  return wrong;
}

describe(`${AC[1]} A periodic tile bake of stone_courses, a periodic fbm and a 9-tap blur wraps at its edges with every pattern and filter in it`, () => {
  it(`${AC[1]} the right bake's left column equals the canvas one texel past its right edge and its top row the row past its bottom, within one code, and tiled 3 × 3 no seam jumps past the tile's own central difference`, async () => {
    await withWorld(async (w) => {
      const doc = layeredStone();
      const ran = await bake(w, doc, PARAMS);
      expect(ran.status, brief(ran)).toBe('done');
      const maps = await bakedMaps(w, ran);
      for (const m of MAPS) expect([maps[m]!.width, maps[m]!.height], `${m} is ${SIZE} × ${SIZE}`).toEqual([SIZE, SIZE]);
      const edges = edgesAgainstCanvas(maps, doc);
      const seams = seamsOverCentralDifference(maps);
      proof('ac1-periodic-tile.json', { outputs: ran.outputs, receipt: JSON.parse((await stored(w, ran, 'receipt')).toString('utf8')), edges: edges.slice(0, 40), seams: seams.slice(0, 40) });
      expect(edges, 'texels on a tile edge that differ from the canvas one texel past the opposite edge').toEqual([]);
      expect(seams, 'seams of the 3 × 3 tiling past the tile\'s own central difference').toEqual([]);
    });
  }, 1_800_000);

  it(`${AC[1]} the planted blur-clamps bake fails bake.wrap naming the roughness map and the edge, and stores nothing`, async () => {
    await withWorld(async (w) => {
      const tool = await plant(w, 'blur-clamps');
      const ran = await bake(w, layeredStone(), PARAMS, undefined, tool);
      const { check, reason } = failure(ran);
      proof('ac1-planted-blur-clamps.json', { reply: ran.outcome.value });
      expect(check).toBe('bake.wrap');
      expect(reason).toContain('roughness');
      expect(reason).toMatch(/\b(left|right|top|bottom) edge\b/);
      expect(await keptNothing(w, ran)).toEqual([]);
    });
  }, 1_800_000);
});
