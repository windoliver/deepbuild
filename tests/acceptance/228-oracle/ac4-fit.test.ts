import { describe, it } from 'vitest';
import {
  AC, UNIT, boxed, centre, document, expectClean, fittedFailures, geometry, item, judgesFailTheirPlants, none, rect, stroke, tightBox, useRender,
  type Box, type JsonObject, type Subpath,
} from './helpers.ts';

const render = useRender();
const SIZE: [number, number] = [854, 480];
const DRAWN: Subpath = {
  closed: false,
  verbs: ['M', 'C', 'L', 'C', 'C', 'L', 'C'],
  points: [[327, 220], [327, 235], [337, 240], [357, 240], [407, 240], [422, 240], [427, 245], [427, 260], [427, 245], [432, 240], [447, 240], [497, 240], [517, 240], [527, 235], [527, 220]],
};
function pathData(sp: Subpath): string {
  let at = 0;
  return sp.verbs.map((verb) => {
    const n = verb === 'C' ? 3 : 1;
    const points = sp.points.slice(at, at + n);
    at += n;
    return `${verb} ${points.map((p) => `${p[0]} ${p[1]}`).join(' ')}`;
  }).join(' ');
}
const OWN = tightBox([DRAWN]);
const WIDTHS = [0.1 * UNIT, 2 * UNIT, 10 * UNIT];
const HEIGHTS = [0.1 * UNIT, UNIT, 100];
const OTHER: Box = [540, 330, 240, 60];

const fitted = (id: string, target: Box, at: JsonObject): JsonObject => document(id, 'A drawn path fitted to another item', SIZE, [
  rect('target', 'a1', target),
  item('drawn', 'path@1', 'a2', { d: pathData(DRAWN), paint: stroke() }, at),
]);
function boxes(docs: JsonObject[]): Box[] {
  expectClean(render.bin(), docs, render.dir());
  return geometry(render.bin(), render.dir(), docs.map((doc) => ({ doc, item: 'drawn' }))).map(boxed);
}

describe(`${AC[4]} (Oracle) an item fitted to a width or a height has it, about its centre`, () => {
  it(`${AC[4]} test_setting_a_size_scales_to_it_about_the_center: fitted about its centre to a width or a height from 0.1 to 10 units, the path has that size and keeps its centre`, () => {
    judgesFailTheirPlants();
    const cases: { what: string; dim: 'width' | 'height'; size: number; target: Box }[] = [
      ...WIDTHS.map((size) => ({ what: `fitted to a width of ${size} u`, dim: 'width' as const, size, target: [100, 20, size, 30] as Box })),
      ...HEIGHTS.map((size) => ({ what: `fitted to a height of ${size} u`, dim: 'height' as const, size, target: [20, 20, 30, size] as Box })),
    ];
    const got = boxes(cases.map((c, k) => fitted(`fit-size-${k}`, c.target, { pivot: 'c', fit: { to: 'target', dim: c.dim } })));
    none(cases.flatMap((c, k) => fittedFailures(got[k]!, { [c.dim]: c.size, centre: centre(OWN) }, c.what)), `the path drawn ${OWN[2]} by ${OWN[3]} u about (${centre(OWN).join(', ')})`);
  });

  it(`${AC[4]} test_replace_fits_one_box_into_the_other: put onto another item and fitted to its width, the path has that item's centre and width`, () => {
    judgesFailTheirPlants();
    const [got] = boxes([fitted('fit-replace', OTHER, { pivot: 'c', place: { onto: 'target' }, fit: { to: 'target', dim: 'width' } })]);
    none(fittedFailures(got!, { width: OTHER[2], centre: centre(OTHER) }, 'put onto the other item and fitted to its width'), 'the path in the other item\'s place');
  });
});
