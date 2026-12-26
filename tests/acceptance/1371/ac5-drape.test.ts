import { afterAll, describe, it } from 'vitest';
import { finalOf, frameAt, framesOf, toScreen, view3d, writeJson, type Image } from '../506/helpers.ts';
import { ABOVE, CLASSES, COVER, ROLE_HEX, coneHeight, drapedScene, importCover, look3d, onPlate, roleOf, type LonLat } from './fixtures.ts';
import { AC, TIMEOUT, codeOff, gpu, hexRgb, none, plantedFails, putAsset, removeTemps, requireMetal, sha256, temp, type Planted, type Rgb } from './helpers.ts';

afterAll(removeTemps);

const SUNS = [10, 45, 80];
const INSET_PX = 3;
const pixel = (im: Image, x: number, y: number): Rgb => { const o = (y * im.width + x) * 4; return [im.rgba[o]!, im.rgba[o + 1]!, im.rgba[o + 2]!]; };

function cellOnScreen(col: number, row: number): [number, number, number, number] {
  const corners: LonLat[] = [[0, 0], [1, 0], [0, 1], [1, 1]].map(([dc, dr]) => [COVER.west + (col + dc!) * COVER.step, COVER.north - (row + dr!) * COVER.step]);
  const at = corners.map((c) => { const [x, z] = onPlate(c); const p = toScreen(ABOVE, [x, coneHeight(x, z), z]); return [p.x, p.y]; });
  return [Math.min(...at.map((p) => p[0]!)), Math.min(...at.map((p) => p[1]!)), Math.max(...at.map((p) => p[0]!)), Math.max(...at.map((p) => p[1]!))];
}

function swatchFailures(planted?: Planted): string[] {
  requireMetal();
  const bytes = importCover();
  const sha = sha256(bytes);
  const out = temp('gpu');
  const assets = { [sha]: putAsset(out, bytes) };
  const calls = SUNS.map((sun) => view3d({ doc: writeJson(out, `draped-${sun}`, drapedScene(sha, { sun, cam: ABOVE })), look: look3d(), size: ABOVE.size, assets }));
  const replies = gpu(out, calls, planted);
  return SUNS.flatMap((sun, i) => {
    const what = `the grid draped on the plate, sun at ${sun}°`;
    const im = finalOf(out, frameAt(framesOf(replies[i]!, what), 0, what), what);
    return CLASSES.flatMap((cells, row) => cells.flatMap((value, col) => {
      if (value === null) return [];
      const [x0, y0, x1, y1] = cellOnScreen(col, row);
      const want = hexRgb(ROLE_HEX[roleOf(value)]!);
      let judged = 0;
      let off = 0;
      let first = '';
      for (let y = Math.ceil(y0 + INSET_PX); y <= Math.floor(y1 - INSET_PX); y++) for (let x = Math.ceil(x0 + INSET_PX); x <= Math.floor(x1 - INSET_PX); x++) {
        judged++;
        const got = pixel(im, x, y);
        if (codeOff(got, want) > 1) { off++; if (!first) first = `(${x}, ${y}) reads (${got.join(', ')})`; }
      }
      if (judged < 400) return [`sun at ${sun}°: cell (${col}, ${row}) has only ${judged} judged pixels`];
      return off ? [`sun at ${sun}°: ${off} of ${judged} pixels of cell (${col}, ${row}) are off their swatch ${roleOf(value)} (${want.join(', ')}); first ${first}`] : [];
    }));
  });
}

describe(`${AC[5]} the 3 × 4 grid draped on a terrain plate through an unlit projected inset`, () => {
  it(`${AC[5]} with the sun at 10°, 45° and 80° every cell reads its swatch within 1 code value, and a planted lit drape fails, naming the cells off their swatch`, () => {
    none(swatchFailures(), 'the draped cells under three suns');
    plantedFails(swatchFailures('lit_drape'), 'off their swatch', 'lit_drape');
  }, TIMEOUT);
});
