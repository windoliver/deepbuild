import { describe, it } from 'vitest';
import {
  AC, UNIT, around, document, expectClean, geometry, grownBoxFailures, judgesFailTheirPlants, none, outlineOf, rect, useRender, type Box, type JsonObject,
} from './helpers.ts';

const render = useRender();
const SIZE: [number, number] = [854, 480];
const FIRST: Box = [200, 140, 150, 70];
const SECOND: Box = [420, 250, 90, 110];
const BUFFERS = [0, 8, 0.5 * UNIT];
const SQUARE: Box = [SIZE[0] / 2 - UNIT, SIZE[1] / 2 - UNIT, 2 * UNIT, 2 * UNIT];

function boxedDoc(id: string, targets: Box[], gap: number): JsonObject {
  const ids = targets.map((_, k) => `t${k}`);
  return document(id, 'A box around its targets', SIZE, [
    ...targets.map((b, k) => rect(ids[k]!, `a${k}`, b)),
    around('mark', 'b1', { target: ids, shape: 'box', gap }),
  ]);
}
function judged(cases: [string, Box[], number][]): string[] {
  const docs = cases.map(([, targets, gap], k) => boxedDoc(`surround-${k}-of-${cases.length}`, targets, gap));
  expectClean(render.bin(), docs, render.dir());
  const marks = geometry(render.bin(), render.dir(), docs.map((doc) => ({ doc, item: 'mark' })));
  return cases.flatMap(([what, targets, gap], k) => grownBoxFailures(outlineOf(marks[k]!), targets, gap, what));
}

describe(`${AC[2]} (Oracle) a box around its targets is their joint box grown by its buffer`, () => {
  it(`${AC[2]} test_a_surrounding_rectangle_is_the_box_grown_by_its_buffer: around one target or two, its corners are the joint box's grown by the buffer, about the same centre`, () => {
    judgesFailTheirPlants();
    const cases = BUFFERS.flatMap((gap): [string, Box[], number][] => [[`one target, buffer ${gap} u`, [FIRST], gap], [`two targets, buffer ${gap} u`, [FIRST, SECOND], gap]]);
    none(judged(cases), 'the box around one target and around two, at each buffer');
  });

  it(`${AC[2]} test_SurroundingRectangle_buff: around a square 2 units a side with a buffer of 1 unit, the box's width and height are the square's plus twice the buffer`, () => {
    judgesFailTheirPlants();
    none(judged([['a square 2 units a side, buffer 1 unit', [SQUARE], UNIT]]), 'the box around the square');
  });
});
