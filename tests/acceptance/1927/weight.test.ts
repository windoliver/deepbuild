import { describe, expect, it } from 'vitest';
import { AC, SLOW, admitted, docId, failsNaming, geometryCall, meshRow, none, planeArea, runShow, scenario, sceneDoc, show, useDir, useShow, type MeshRow, type ShowPlanted } from './helpers.ts';
import { BUILT, WIDTH } from './fixtures.ts';
import { AXES, fmt } from './reference.ts';

const bin = useShow();
const dir = useDir();

const REL = 1e-9;
const top = 1 - 2 * WIDTH;
const bottomHalf = 1 - 2 * WIDTH * 0.5;
const side = (1 - WIDTH - WIDTH * 0.5) * (1 - 2 * WIDTH * 0.5);

function areaProblem(g: MeshRow, name: string, axis: number, at: number, want: number): string[] {
  const area = planeArea(g, axis, at);
  return Math.abs(area - want) <= REL * want ? [] : [`${g.id}: the ${name} plane ${AXES[axis]} = ${fmt(at)} keeps ${fmt(area)} m², not ${fmt(want)} m² within 1e-9 relative`];
}

function weightProblems(planted?: ShowPlanted): string[] {
  const ids = ['wear_zero', 'wear_half'];
  const doc = sceneDoc('A cube beveled by a stored point weight', Object.fromEntries(ids.map((id) => [id, BUILT[id]!])));
  const [shownReply, built] = runShow(bin(), scenario(dir(), [docId(50)], [show(docId(50), doc), geometryCall(docId(50), ids)], planted));
  admitted(shownReply!, 'the weighted bevels');
  const [zero, half] = ids.map((id) => meshRow(built!, id, `the weighted bevel ${id}`)) as [MeshRow, MeshRow];
  return [
    ...areaProblem(zero, 'top', 1, 1, top),
    ...areaProblem(zero, 'bottom', 1, 0, 1),
    ...areaProblem(half, 'top', 1, 1, top),
    ...areaProblem(half, 'bottom', 1, 0, bottomHalf),
    ...[0, 2].flatMap((axis) => [-0.5, 0.5].flatMap((at) => areaProblem(half, 'side', axis, at, side))),
  ];
}

describe(`${AC[6]} widths from a point weight`, () => {
  it(`${AC[6]} wear 1 on top and 0 below keeps 0.64 m² on top and 1 m² below; wear 1 on top and 0.5 below keeps 0.64 m² on top, 0.81 m² below and 0.765 m² in each side plane`, () => {
    expect([top, bottomHalf, side].map((x) => Number(x.toFixed(12))), 'the inset areas').toEqual([0.64, 0.81, 0.765]);
    none(weightProblems(), 'the weighted bevels');
  }, SLOW);

  it(`${AC[6]} the planted bevel_weight_larger (an edge takes the larger of its two values) leaves 0.68 m² in each side plane and fails, naming the plane`, () => {
    failsNaming(weightProblems('bevel_weight_larger'), ['wear_half: the side plane x = 0.5 keeps 0.68 m², not 0.765 m²'], 'the planted bevel_weight_larger');
  }, SLOW);

  it(`${AC[6]} the planted bevel_weight_unscaled (a bevel that ignores the value) leaves 0.64 m² in the bottom plane and fails, naming the plane`, () => {
    failsNaming(weightProblems('bevel_weight_unscaled'), ['wear_half: the bottom plane y = 0 keeps 0.64 m², not 0.81 m²'], 'the planted bevel_weight_unscaled');
  }, SLOW);
});
