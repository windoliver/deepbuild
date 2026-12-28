import { describe, expect, it } from 'vitest';
import {
  AC, AUTO_RADIUS, TOLERANCE_U, angle, angleJudgesFailTheirPlants, arcFailures, checkAll, cornerDistance, crossingOf, document, elbowFailures, expectClean,
  expectRefusedNaming, fmt, geometry, line, none, obj, outlineOf, play, refusalJudgeFailsItsPlants, useRender, type JsonObject, type Pt,
} from './helpers.ts';

const bins = useRender();
const SIZE: [number, number] = [800, 600];
const A: [Pt, Pt] = [[250, 300], [550, 300]];
const SIXTY: [Pt, Pt] = [[325, 300 + 75 * Math.sqrt(3)], [475, 300 - 75 * Math.sqrt(3)]];
const UPRIGHT: [Pt, Pt] = [[400, 450], [400, 150]];
const BESIDE: [Pt, Pt] = [[250, 360], [550, 360]];
const SHORT_A: [Pt, Pt] = [[250, 300], [418, 300]];
const ELBOW_RADIUS = 30;

const marked = (id: string, a: [Pt, Pt], b: [Pt, Pt], spec: JsonObject = {}, more: JsonObject = {}): JsonObject => document(id, 'An angle mark between two paths', SIZE, [
  line('line-a', 'a1', a[0], a[1]),
  line('line-b', 'a2', b[0], b[1]),
  angle('mark', 'a3', { a: 'line-a', b: 'line-b', ...spec }, more),
]);
function crossing(a: [Pt, Pt], b: [Pt, Pt]) {
  const x = crossingOf(a, b);
  expect(x, 'the fixture\'s two lines cross').not.toBeNull();
  return x!;
}

describe(`${AC[3]} an angle mark between two paths`, () => {
  it(`${AC[3]} an angle mark between paths crossing at 60° draws a 60° arc within 0.1°, and 300° with other: true`, () => {
    angleJudgesFailTheirPlants();
    const docs = [marked('angle-sixty', A, SIXTY), marked('angle-sixty-other', A, SIXTY, { other: true })];
    expectClean(bins.debug(), docs, bins.dir());
    const [arc, rest] = geometry(bins.debug(), bins.dir(), docs.map((doc) => ({ doc, item: 'mark' })));
    const x = crossing(A, SIXTY);
    none(arcFailures(outlineOf(arc!), x, { other: false }, 'the mark between a and b'), 'the arc between paths crossing at 60°');
    none(arcFailures(outlineOf(rest!), x, { other: true }, 'the mark with other: true'), 'the arc that takes the rest of the turn');
  });

  it(`${AC[3]} at 90° with mark: elbow its corner is radius × √2 from the crossing within 0.5 u`, () => {
    angleJudgesFailTheirPlants();
    const doc = marked('angle-elbow', A, UPRIGHT, { mark: 'elbow', radius: ELBOW_RADIUS });
    expectClean(bins.debug(), [doc], bins.dir());
    const [mark] = geometry(bins.debug(), bins.dir(), [{ doc, item: 'mark' }]);
    const x = crossing(A, UPRIGHT);
    const outline = outlineOf(mark!);
    const corner = cornerDistance(outline, x);
    expect(Math.abs(corner - ELBOW_RADIUS * Math.SQRT2), `the elbow's corner is ${fmt(corner)} u from the crossing, radius ${ELBOW_RADIUS} × √2 is ${fmt(ELBOW_RADIUS * Math.SQRT2)} u`).toBeLessThanOrEqual(TOLERANCE_U);
    none(elbowFailures(outline, x, ELBOW_RADIUS, 'the elbow between a and b'), 'the two segments meeting square between a and b');
  });

  it(`${AC[3]} paths that don't cross are refused naming both`, () => {
    refusalJudgeFailsItsPlants();
    const [apart] = checkAll(bins.debug(), [marked('angle-apart', A, BESIDE)], bins.dir());
    expectRefusedNaming(apart!, ['line-a', 'line-b'], 'an angle mark between two paths that never meet');
    expectClean(bins.debug(), [marked('angle-sixty', A, SIXTY)], bins.dir());
  });
});

describe('Scope `angle`: its auto radius, and the path fields it keeps', () => {
  it(`Scope \`angle\`: an auto radius of ${AUTO_RADIUS} u, or two thirds of the distance to the nearer line end when that is shorter`, () => {
    angleJudgesFailTheirPlants();
    const docs = [marked('angle-auto-long', A, SIXTY), marked('angle-auto-short', SHORT_A, SIXTY)];
    expectClean(bins.debug(), docs, bins.dir());
    const [long, short] = geometry(bins.debug(), bins.dir(), docs.map((doc) => ({ doc, item: 'mark' })));
    none(arcFailures(outlineOf(long!), crossing(A, SIXTY), { other: false, radius: AUTO_RADIUS }, 'line ends 150 u from the crossing'), 'the auto radius between long lines');
    const x = crossing(SHORT_A, SIXTY);
    const toEnd = Math.hypot(SHORT_A[1][0] - x.at[0], SHORT_A[1][1] - x.at[1]);
    expect(toEnd, 'the fixture ends a 18 u past the crossing').toBeCloseTo(18, 9);
    none(arcFailures(outlineOf(short!), x, { other: false, radius: (2 / 3) * toEnd }, 'a ends 18 u from the crossing'), 'the auto radius where a line end is near');
  });

  it('Scope: Paint, ops, ends and build apply as on any path: an arrow on the arc\'s end sits where the arc meets b', () => {
    angleJudgesFailTheirPlants();
    const doc = marked('angle-arrow', A, SIXTY, {}, { ends: { end: 'arrow' } });
    expectClean(bins.debug(), [doc], bins.dir());
    const [frame] = play(bins.debug(), bins.dir(), doc, 'mark', [0]);
    const x = crossing(A, SIXTY);
    none(arcFailures(frame!.outline, x, { other: false, radius: AUTO_RADIUS }, 'the mark with an arrow'), 'the arc that carries the arrow');
    const head = obj(obj(frame!.raw['ends'], 'the frame\'s ends')['end'], 'the frame\'s end head');
    expect(head['kind'], 'the head on the arc\'s end').toBe('arrow');
    const tip = head['tip'] as [number, number];
    const want: Pt = [x.at[0] + AUTO_RADIUS * x.b[0], x.at[1] + AUTO_RADIUS * x.b[1]];
    expect(Array.isArray(tip) && Math.hypot(tip[0] - want[0], tip[1] - want[1]) <= TOLERANCE_U, `the arrow's tip is at ${JSON.stringify(tip)}, the arc meets b at (${want.map(fmt).join(', ')})`).toBe(true);
  });
});
