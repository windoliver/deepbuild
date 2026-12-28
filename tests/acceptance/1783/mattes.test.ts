import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { DOC, present } from '../501/helpers.ts';
import { halves, onReferenceMac, useTemp, type ExrPart, type JsonObject } from '../1635/helpers.ts';
import { box, channel, unlit } from '../419/helpers.ts';
import { AC, channelsUnder, exported, exrExport, layerOf, onePart, PX_PER_M, runShow, scene, SIZE, UNIT_SCALE_EV100, value, type LookAsk } from './helpers.ts';

const SPLIT_COLUMN = 31;
const PLANE_ROWS = [20, 43] as const;
const PLANE_COLUMNS = [9, 53] as const;
const SPLIT_MATTES: JsonObject[] = [
  { name: 'left', material: 'm-left' },
  { name: 'right', material: 'm-right' },
  { name: 'plane', items: ['plane'] },
];

function splitPlane(evidence: string, ask: LookAsk = {}): JsonObject {
  return scene(evidence, 'split plane', {
    'm-left': unlit([1, 1, 1]),
    'm-right': unlit([0.25, 0.25, 0.25]),
    plane: {
      kind: 'lathe@1',
      params: { outline: [[1, -1.5], [1, 0], [1, 1.5]], rim: [[-1, -0.05], [1, -0.05], [1, 0.05], [-1, 0.05]], bands: [{ y0: -1.5, y1: 0 }, { y0: 0, y1: 1.5 }] },
      at: { pos: [0, 0, 0], rot: [0, 0, 90] },
      material: 'm-left',
      materials: { 'band.0': 'm-right', 'band.1': 'm-left' },
    },
  }, { ...ask, target: [0.5 / PX_PER_M, 0, 0] });
}

function near(got: number, want: number, within: number, what: string): void {
  if (!(Math.abs(got - want) <= within)) expect.fail(`${what} reads ${got}, not ${want} ± ${within}`);
}

function holdsSplit(part: ExrPart): void {
  const left = layerOf(part, 'matte.left');
  const right = layerOf(part, 'matte.right');
  const plane = layerOf(part, 'matte.plane');
  for (let y: number = PLANE_ROWS[0]; y <= PLANE_ROWS[1]; y++) {
    for (let x: number = PLANE_COLUMNS[0]; x <= PLANE_COLUMNS[1]; x++) {
      const want = x < SPLIT_COLUMN ? 1 : x === SPLIT_COLUMN ? 0.5 : 0;
      near(value(left, x, y), want, 0.01, `matte.left at (${x}, ${y})`);
      near(value(left, x, y) + value(right, x, y), 1, 0.01, `matte.left + matte.right at (${x}, ${y})`);
      near(value(plane, x, y), 1, 0.01, `matte.plane at (${x}, ${y})`);
    }
  }
}

function exportSplit(dir: string, planted?: string): ExrPart {
  const out = join(dir, 'split.exr');
  const [, reply] = runShow(dir, [present(DOC.a, splitPlane(join(dir, 'evidence'))), exrExport(DOC.a, out, { mattes: SPLIT_MATTES })], planted);
  exported(reply!, 'the split plane still');
  return onePart(out, dir);
}

const FRONT_BACK: JsonObject[] = [{ name: 'front', items: ['seat-front'] }, { name: 'back', items: ['seat-back'] }];

function twoLayers(evidence: string): JsonObject {
  return scene(evidence, 'two see-through layers', {
    'm-white': unlit([1, 1, 1]),
    'seat-front': box([2, 2, 0.01], [0, 0, 1], { name: 'Seat', material: 'm-white', adjust: { opacity: 0.25 } }),
    'seat-back': box([2, 2, 0.01], [0, 0, 0], { name: 'Seat', material: 'm-white', adjust: { opacity: 0.5 } }),
  });
}

function holdsSeeThrough(part: ExrPart): void {
  const front = layerOf(part, 'matte.front');
  const back = layerOf(part, 'matte.back');
  for (let y = 28; y <= 35; y++) for (let x = 28; x <= 35; x++) {
    near(value(front, x, y), 0.25, 0.001, `matte.front at (${x}, ${y})`);
    near(value(back, x, y), 0.375, 0.001, `matte.back at (${x}, ${y})`);
  }
}

function exportLayers(dir: string, planted?: string): ExrPart {
  const out = join(dir, 'layers.exr');
  const [, reply] = runShow(dir, [present(DOC.a, twoLayers(join(dir, 'evidence'))), exrExport(DOC.a, out, { mattes: FRONT_BACK })], planted);
  exported(reply!, 'the two-layer still');
  return onePart(out, dir);
}

const FPS = 24;
const FRAME = 15;
const SPEED_M_PER_S = 3;
const RECT_M = 1;
const CROSSED_COLUMN = 40;
const LEADING_EDGE_AT_FRAME_M = (CROSSED_COLUMN + 0.5 - SIZE[0] / 2) / PX_PER_M;
const RECT_CENTRE_AT_0_M = LEADING_EDGE_AT_FRAME_M - RECT_M / 2 - SPEED_M_PER_S * (FRAME / FPS);

function movingRect(evidence: string): JsonObject {
  return scene(evidence, 'moving rect', {
    'm-white': unlit([1, 1, 1]),
    rect: box([RECT_M, RECT_M, 0.1], [RECT_CENTRE_AT_0_M, 0, 0], { material: 'm-white' }),
  }, { shutter: true, extra: { channels: { slide: channel('items/rect/at/pos/0', [[0, RECT_CENTRE_AT_0_M], [1, RECT_CENTRE_AT_0_M + SPEED_M_PER_S]]) } } });
}

function holdsShutter(alone: string, inRange: string, dir: string): void {
  for (const [file, what] of [[alone, 'exported alone'], [inRange, 'of the range']] as const) {
    const matte = layerOf(onePart(file, dir), 'matte.rect');
    for (let y = 28; y <= 35; y++) near(value(matte, CROSSED_COLUMN, y), 0.5, 0.02, `frame ${FRAME} ${what}: matte.rect at (${CROSSED_COLUMN}, ${y})`);
  }
  expect(readFileSync(alone).equals(readFileSync(inRange)), `frame ${FRAME} exported alone equals frame ${FRAME} of the range byte for byte`).toBe(true);
}

function exportShutter(dir: string, planted?: string): [string, string] {
  const evidence = join(dir, 'evidence');
  const still = join(dir, 'still.exr');
  const range = join(dir, 'range');
  const mattes: JsonObject[] = [{ name: 'rect', items: ['rect'] }];
  const [, ranged, alone] = runShow(dir, [
    present(DOC.a, movingRect(evidence)),
    exrExport(DOC.a, range, { range: ['0.5s', '0.75s'], frame_rate: [FPS, 1], mattes }),
    exrExport(DOC.a, still, { range: { still: { t: `${FRAME / FPS}s` } }, frame_rate: [FPS, 1], mattes }),
  ], planted);
  exported(ranged!, 'the range 0.5 s to 0.75 s');
  exported(alone!, `frame ${FRAME} alone`);
  return [still, join(range, `${String(FRAME).padStart(6, '0')}.exr`)];
}

const DATA_LAYERS = ['matte.left', 'matte.right', 'matte.plane', 'depth', 'normal', 'id'];

function holdsExposure(dark: ExrPart, bright: ExrPart): void {
  for (const c of ['R', 'G', 'B']) {
    const d = halves(channelsUnder(dark, 'color').get(`color.${c}`) ?? Buffer.alloc(0));
    const b = halves(channelsUnder(bright, 'color').get(`color.${c}`) ?? Buffer.alloc(0));
    expect(b.length, `layer color: channel color.${c} in both files`).toBe(SIZE[0] * SIZE[1]);
    expect(d.length, `layer color: channel color.${c} in both files`).toBe(SIZE[0] * SIZE[1]);
    for (let i = 0; i < d.length; i++) {
      if (!(Math.abs(b[i]! - 2 * d[i]!) <= Math.abs(2 * d[i]!) * 2 ** -10 + 2 ** -24)) {
        expect.fail(`layer color: channel color.${c} at (${i % SIZE[0]}, ${Math.floor(i / SIZE[0])}) reads ${b[i]} at +1 EV, not 2 × ${d[i]}`);
      }
    }
  }
  for (const layer of DATA_LAYERS) {
    const d = channelsUnder(dark, layer);
    const b = channelsUnder(bright, layer);
    expect([...b.keys()], `layer ${layer}: the same channels at +1 EV`).toEqual([...d.keys()]);
    for (const [name, bytes] of d) expect(b.get(name)!.equals(bytes), `layer ${layer}: channel ${name} keeps its bytes at +1 EV`).toBe(true);
  }
  for (const part of [dark, bright]) {
    const left = layerOf(part, 'matte.left');
    for (let y = PLANE_ROWS[0]; y <= PLANE_ROWS[1]; y++) near(value(left, SPLIT_COLUMN, y), 0.5, 0.01, `layer matte.left at (${SPLIT_COLUMN}, ${y})`);
  }
}

function exportExposures(dir: string, planted?: string): [ExrPart, ExrPart] {
  const evidence = join(dir, 'evidence');
  const darkOut = join(dir, 'dark.exr');
  const brightOut = join(dir, 'bright.exr');
  const [, , dark, bright] = runShow(dir, [
    present(DOC.a, splitPlane(evidence, { exposure: UNIT_SCALE_EV100 })),
    present(DOC.b, splitPlane(evidence, { exposure: UNIT_SCALE_EV100 - 1 })),
    exrExport(DOC.a, darkOut, { mattes: SPLIT_MATTES }),
    exrExport(DOC.b, brightOut, { mattes: SPLIT_MATTES }),
  ], planted);
  exported(dark!, 'the split plane at the look exposure');
  exported(bright!, 'the split plane 1 EV brighter');
  return [onePart(darkOut, dir), onePart(brightOut, dir)];
}

describe('mattes: coverage through filtered sub-samples, see-through layers, the shutter and exposure', () => {
  const temp = useTemp();

  it(`${AC[1]} a plane split on the centre of column 31 into two materials gives the left material's matte 1, 0.5 and 0, the two summing to 1, and the plane's item matte 1 across the split`, () => {
    onReferenceMac();
    holdsSplit(exportSplit(temp()));
  }, 7_200_000);

  it(`${AC[1]} planted matte_from_id_layer fails, naming the pixel`, () => {
    onReferenceMac();
    expect(() => holdsSplit(exportSplit(temp(), 'matte_from_id_layer'))).toThrow(/at \(\d+, \d+\)/);
  }, 7_200_000);

  it(`${AC[2]} a front layer at opacity 0.25 over a back one at 0.5 gives mattes 0.25 and 0.375 within 0.001`, () => {
    onReferenceMac();
    holdsSeeThrough(exportLayers(temp()));
  }, 7_200_000);

  it(`${AC[2]} planted matte_ignores_front fails, naming the matte`, () => {
    onReferenceMac();
    expect(() => holdsSeeThrough(exportLayers(temp(), 'matte_ignores_front'))).toThrow(/matte\.back/);
  }, 7_200_000);

  it(`${AC[3]} a rect moving 1 px over the shutter reads 0.5 within 0.02 in the column its leading edge crosses, and frame 15 alone equals frame 15 of the range byte for byte`, () => {
    onReferenceMac();
    const dir = temp();
    const [alone, inRange] = exportShutter(dir);
    holdsShutter(alone, inRange, dir);
  }, 7_200_000);

  it(`${AC[3]} planted matte_at_shutter_centre fails, naming the frame`, () => {
    onReferenceMac();
    const dir = temp();
    expect(() => {
      const [alone, inRange] = exportShutter(dir, 'matte_at_shutter_centre');
      holdsShutter(alone, inRange, dir);
    }).toThrow(/frame 15/);
  }, 7_200_000);

  it(`${AC[4]} 1 EV more exposure doubles the color layer within half rounding and keeps every matte, depth, normal and ID layer's bytes`, () => {
    onReferenceMac();
    const [dark, bright] = exportExposures(temp());
    holdsExposure(dark, bright);
  }, 7_200_000);

  it(`${AC[4]} planted matte_srgb_curve fails, naming the layer`, () => {
    onReferenceMac();
    expect(() => {
      const [dark, bright] = exportExposures(temp(), 'matte_srgb_curve');
      holdsExposure(dark, bright);
    }).toThrow(/layer matte\.left/);
  }, 7_200_000);
});
