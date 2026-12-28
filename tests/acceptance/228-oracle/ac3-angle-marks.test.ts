import { describe, expect, it } from 'vitest';
import {
  AC, AUTO_RADIUS, TOLERANCE_U, angle, arcFailures, cornerDistance, counterclockwise, crossingOf, document, expectClean, fmt, geometry, judgesFailTheirPlants,
  line, none, outlineOf, useRender, type JsonObject, type Pt,
} from './helpers.ts';

const render = useRender();
const SIZE: [number, number] = [854, 480];
const VERTEX: Pt = [SIZE[0] / 2, SIZE[1] / 2];
const REACH = 150;
const TILT = Math.atan2(1, 10) * (180 / Math.PI);
const CASES: { name: string; toA: Pt; toC: Pt; sweep: number }[] = [
  { name: 'test_Angle, a line to the right and a line up', toA: [1, 0], toC: [0, 1], sweep: 90 },
  { name: 'acute', toA: [10, 0], toC: [10, 10], sweep: 45 },
  { name: 'obtuse', toA: [-10, 1], toC: [10, 1], sweep: 180 + 2 * TILT },
  { name: 'quadrant 1', toA: [10, 10], toC: [10, 1], sweep: 315 + TILT },
  { name: 'quadrant 2', toA: [-10, 1], toC: [-1, 10], sweep: 270 + 2 * TILT },
  { name: 'quadrant 3', toA: [-10, -1], toC: [-1, -10], sweep: 90 - 2 * TILT },
  { name: 'quadrant 4', toA: [10, -1], toC: [1, -10], sweep: 270 + 2 * TILT },
];
function through(upstream: Pt): [Pt, Pt] {
  const n = Math.hypot(upstream[0], upstream[1]);
  const d: Pt = [(REACH * upstream[0]) / n, (-REACH * upstream[1]) / n];
  return [[VERTEX[0] - d[0], VERTEX[1] - d[1]], [VERTEX[0] + d[0], VERTEX[1] + d[1]]];
}
const marked = (id: string, toA: Pt, toC: Pt, spec: JsonObject = {}): JsonObject => document(id, 'An angle mark at a vertex', SIZE, [
  line('line-a', 'a1', through(toA)[0], through(toA)[1]),
  line('line-b', 'a2', through(toC)[0], through(toC)[1]),
  angle('mark', 'a3', { a: 'line-a', b: 'line-b', ...spec }),
]);

describe(`${AC[3]} (Oracle) arcs and elbows between lines, on the upstream angle tests' cases`, () => {
  it(`${AC[3]} test_Angle and test_three_points_Angle: between a line to the right and a line up, and at the acute, obtuse and four quadrant vertices, the arc turns counterclockwise from the first line to the second`, () => {
    judgesFailTheirPlants();
    const docs = CASES.map((c, k) => marked(`angle-case-${k}`, c.toA, c.toC));
    expectClean(render.bin(), docs, render.dir());
    const marks = geometry(render.bin(), render.dir(), docs.map((doc) => ({ doc, item: 'mark' })));
    const failures = CASES.flatMap((c, k) => {
      const x = crossingOf(through(c.toA), through(c.toC))!;
      expect(counterclockwise(x.a, x.b), `${c.name}: the fixture's lines are ${fmt(c.sweep)}° apart, counterclockwise from the first to the second`).toBeCloseTo(c.sweep, 6);
      return arcFailures(outlineOf(marks[k]!), x, { other: false, radius: AUTO_RADIUS }, c.name);
    });
    none(failures, 'the arc at each upstream case');
  });

  it(`${AC[3]} test_RightAngle: between a line to the right and a line up, the elbow's corner is its radius × √2 from where they meet`, () => {
    judgesFailTheirPlants();
    const doc = marked('right-angle', [1, 0], [0, 1], { mark: 'elbow' });
    expectClean(render.bin(), [doc], render.dir());
    const [mark] = geometry(render.bin(), render.dir(), [{ doc, item: 'mark' }]);
    const x = crossingOf(through([1, 0]), through([0, 1]))!;
    const outline = outlineOf(mark!);
    const corner = cornerDistance(outline, x);
    expect(Math.abs(corner - AUTO_RADIUS * Math.SQRT2), `the elbow's corner is ${fmt(corner)} u from the vertex, the auto radius ${AUTO_RADIUS} × √2 is ${fmt(AUTO_RADIUS * Math.SQRT2)} u`).toBeLessThanOrEqual(TOLERANCE_U);
    const want: Pt = [x.at[0] + AUTO_RADIUS * (x.a[0] + x.b[0]), x.at[1] + AUTO_RADIUS * (x.a[1] + x.b[1])];
    const reached = outline.flatMap((s) => s.points).some((p) => Math.hypot(p[0] - want[0], p[1] - want[1]) <= TOLERANCE_U);
    expect(reached, `the elbow's corner lies between the two lines, at (${want.map(fmt).join(', ')})`).toBe(true);
  });
});
