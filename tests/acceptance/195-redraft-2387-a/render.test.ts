import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, expect, it } from 'vitest';
import { col, doc, putAssets, rasterLine, rasterLines, rgbOff } from '../1653/helpers.ts';
import { item } from '../467/helpers.ts';
import { useBinary } from '../3467/helpers.ts';
import { ID, NAMES, PADDING, SIDE, loadAssetTools, packJob, packedOf, runAtlasPack, spritePixel } from './helpers.ts';

const render = useBinary('deep-canvas-render');
const store = mkdtempSync(join(tmpdir(), 'deep-195-redraft-a-'));
afterAll(() => rmSync(store, { recursive: true, force: true }));

function oneTileSet(asset: string, tile: number) {
  return doc('door', [3 * SIDE, 3 * SIDE], [item('door', 'marks@1', 'a1', {
    mark: 'image', n: 1,
    atlas: { asset, cell: [SIDE, SIDE], margin: [PADDING, PADDING], separation: [2 * PADDING, 2 * PADDING], padding: PADDING },
    grid: { shape: 'square', cell: [SIDE, SIDE] },
    columns: { cx: col('i32', [1]), cy: col('i32', [1]), tile: col('u16', [tile]) },
  })]);
}

it(`${ID} an atlas tile set on the packed atlas draws door_open from the number the index gives it`, async () => {
  const packed = packedOf(await runAtlasPack(await loadAssetTools(), packJob()));
  const [asset] = putAssets(store, [packed.atlas]);
  const tile = packed.numbers['door_open']!;
  const [drawn] = rasterLines(render(), [rasterLine(store, oneTileSet(asset!, tile), 0, { store })], 'the door_open set');
  const read = (k: number) => rgbOff(drawn!.image, SIDE + 4, SIDE + 4, spritePixel(k, 8, 8).slice(0, 3) as [number, number, number]);
  const offs = NAMES.map((_, k) => read(k));
  const door = NAMES.indexOf('door_open');
  expect(offs[door]).toBeLessThanOrEqual(8);
  expect(NAMES.filter((_, k) => k !== door && offs[k]! <= offs[door]!)).toEqual([]);
}, 3_600_000);
