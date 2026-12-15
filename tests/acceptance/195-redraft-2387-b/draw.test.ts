import { describe, expect, it } from 'vitest';
import { check, col, describeErrors, doc, item, putAssets, rasterLine, rasterLines, useBin, useDir } from '../1653/helpers.ts';
import { CELL, ID, NAMES, PADDING, insideColor, numbersOf, runPacker, type Rgba } from './helpers.ts';

const bin = useBin('deep-canvas-render');
const dir = useDir();

function tileSet(asset: string, tile: number) {
  return doc('door', [CELL * 3, CELL * 3], [item('door', 'marks@1', 'a1', {
    mark: 'image', n: 1,
    atlas: { asset, cell: [CELL, CELL], margin: [PADDING, PADDING], separation: [2 * PADDING, 2 * PADDING], padding: PADDING },
    grid: { shape: 'square', cell: [CELL, CELL] },
    columns: { cx: col('i32', [1]), cy: col('i32', [1]), tile: col('u16', [tile]) },
  })]);
}

const near = (a: number[], b: Rgba): boolean => a.every((v, i) => Math.abs(v - b[i]!) <= 2);

describe(`${ID} an atlas tile set draws from the packed atlas`, () => {
  it(`${ID} an atlas tile set whose row takes the number the index gives door_open draws door_open's pixels and no other tile's`, () => {
    const packed = runPacker();
    const door = numbersOf(packed.index).door_open!;
    const store = dir();
    const [asset] = putAssets(store, [packed.atlas]);
    const set = tileSet(asset!, door);
    const { answer, errors } = check(bin(), set, { store });
    expect(answer['ok'], `the tile set passes check: ${describeErrors(errors)}`).toBe(true);
    const [drawn] = rasterLines(bin(), [rasterLine(dir(), set, 0, { store })], 'the door tile set');
    const im = drawn!.image;
    const doorColor = insideColor(NAMES.indexOf('door_open'));
    const others = NAMES.map((_, k) => k).filter((k) => k !== NAMES.indexOf('door_open')).map(insideColor);
    let doorPixels = 0;
    const strays: string[] = [];
    for (let y = 0; y < im.height; y++) for (let x = 0; x < im.width; x++) {
      const o = (y * im.width + x) * 4;
      const p = [im.rgba[o]!, im.rgba[o + 1]!, im.rgba[o + 2]!, im.rgba[o + 3]!];
      if (near(p, doorColor)) doorPixels += 1;
      else if (others.some((c) => near(p, c)) && strays.length < 5) strays.push(`(${x}, ${y}) [${p.join(', ')}]`);
    }
    expect(doorPixels, "door_open's inside color fills its drawn cell").toBeGreaterThanOrEqual((CELL - 4) * (CELL - 4));
    expect(strays, "no other tile's inside color is drawn").toEqual([]);
  });
});
