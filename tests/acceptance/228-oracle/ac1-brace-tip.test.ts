import { describe, it } from 'vitest';
import {
  AC, DEFAULTS, UNIT, around, boxed, braceFailures, document, expectClean, geometry, judgesFailTheirPlants, label, line, none, outlineOf, rect, tipFailures,
  useRender, type Box, type BraceReading, type BraceSpec, type JsonObject, type Pt, type Side,
} from './helpers.ts';

const render = useRender();
const SIZE: [number, number] = [854, 480];
const ORIGIN: Pt = [SIZE[0] / 2, SIZE[1] / 2];
const about = (width: number, height: number): Box => [ORIGIN[0] - (width * UNIT) / 2, ORIGIN[1] - (height * UNIT) / 2, width * UNIT, height * UNIT];
const SHAPES: [string, Box][] = [['a square 2 units a side', about(2, 2)], ['a rectangle 2 units wide and 1 high', about(2, 1)], ['a rectangle 0.1 units wide and 1 high', about(0.1, 1)]];
const SHARPNESS = [0, 0.25, 0.5, 0.75, 1, 2, 3, 5];
const SIDES: Side[] = ['down', 'up', 'left', 'right'];
const spec = (side: Side = DEFAULTS.side): BraceSpec => ({ side, gap: DEFAULTS.gap, labelGap: DEFAULTS.labelGap });

function braced(id: string, target: JsonObject, more: JsonObject = {}): JsonObject {
  return document(id, 'A brace with a label at its tip', SIZE, [
    target,
    label('tip', 'a2', 'tip'),
    around('brace', 'a3', { target: 'shape', shape: 'brace', label: 'tip', ...more }),
  ]);
}
const across = (units: number): [Pt, Pt] => [[ORIGIN[0] - (units * UNIT) / 2, ORIGIN[1]], [ORIGIN[0] + (units * UNIT) / 2, ORIGIN[1]]];
const upright = (units: number): [Pt, Pt] => [[ORIGIN[0], ORIGIN[1] + (units * UNIT) / 2], [ORIGIN[0], ORIGIN[1] - (units * UNIT) / 2]];
const boxOfLine = ([a, b]: [Pt, Pt]): Box => [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.abs(b[0] - a[0]), Math.abs(b[1] - a[1])];
function readings(docs: JsonObject[]): BraceReading[] {
  expectClean(render.bin(), docs, render.dir());
  const got = geometry(render.bin(), render.dir(), docs.flatMap((doc) => [{ doc, item: 'brace' }, { doc, item: 'tip' }]));
  return docs.map((_, k) => ({ outline: outlineOf(got[2 * k]!), label: boxed(got[2 * k + 1]!) }));
}

describe(`${AC[1]} (Oracle) a brace's tip and span, on the upstream brace tests' cases`, () => {
  it(`${AC[1]} test_brace_tip and test_brace_tip_under_opengl: under a square and under rectangles 2 and 0.1 units wide, a down brace's tip is its lowest point, at the middle of its bottom`, () => {
    judgesFailTheirPlants();
    const docs = SHAPES.map(([, box], k) => braced(`brace-tip-${k}`, rect('shape', 'a1', box)));
    const failures = readings(docs).flatMap((r, k) => tipFailures(r, spec(), SHAPES[k]![0]));
    none(failures, 'the tip a label sits beyond is the brace\'s lowest point, at the middle of its bottom');
  });

  it(`${AC[1]} test_brace_sharpness and test_braceTip: at each upstream sharpness and on each of the four sides, the brace spans its line, with its tip at the middle and its label beyond the tip`, () => {
    judgesFailTheirPlants();
    const long = across(6);
    const sharp = SHARPNESS.map((sharpness, k) => braced(`brace-sharpness-${k}`, line('shape', 'a1', long[0], long[1]), { sharpness }));
    const sided = SIDES.map((side) => {
      const target = side === 'down' || side === 'up' ? across(2) : upright(2);
      return braced(`brace-side-${side}`, line('shape', 'a1', target[0], target[1]), { side });
    });
    const read = readings([...sharp, ...sided]);
    const failures = [
      ...SHARPNESS.flatMap((sharpness, k) => braceFailures(read[k]!, boxOfLine(long), spec(), `sharpness ${sharpness}`)),
      ...SIDES.flatMap((side, k) => braceFailures(read[SHARPNESS.length + k]!, boxOfLine(side === 'down' || side === 'up' ? across(2) : upright(2)), spec(side), `side ${side}`)),
    ];
    none(failures, 'the brace across a line 6 units long at each sharpness, and beside a line 2 units long on each side');
  });
});
