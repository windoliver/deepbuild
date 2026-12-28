import { describe, expect, it } from 'vitest';
import { AC, SLOW, admitted, builtCounts, countProblems, docId, failsNaming, geometryCall, meshRow, nearestPoint, none, runShow, scenario, sceneDoc, show, useDir, useShow, type ShowPlanted } from './helpers.ts';
import { BUILT, CUBE, WIDTH } from './fixtures.ts';
import { depthOf, fmt, fmtV, roundProfile, type V3 } from './reference.ts';

const bin = useShow();
const dir = useDir();

const ON = 1e-9;
const ROUND4 = roundProfile(4);
const END_POINTS = [1, 2].map((k) => ({ k, side: depthOf(ROUND4[k]![1], WIDTH), below: depthOf(ROUND4[k]![0], WIDTH) }));

function miterProblems(planted?: ShowPlanted): string[] {
  const ids = ['cube_sharp', 'cube_patch'];
  const doc = sceneDoc('A cube beveled on top with sharp and patched miters', Object.fromEntries(ids.map((id) => [id, BUILT[id]!])));
  const [shownReply, built] = runShow(bin(), scenario(dir(), [docId(20)], [show(docId(20), doc), geometryCall(docId(20), ids)], planted));
  admitted(shownReply!, 'the mitered cubes');
  const sharp = meshRow(built!, 'cube_sharp', 'the sharp-mitered cube');
  const patch = meshRow(built!, 'cube_patch', 'the patched cube');
  const out = [
    ...countProblems('cube_sharp', builtCounts(sharp, 'cube_sharp'), { V: 24, E: 44, F: 22 }, 'built'),
    ...countProblems('cube_patch', builtCounts(patch, 'cube_patch'), { V: 36, E: 60, F: 26 }, 'built'),
  ];
  const [hx, top, hz] = [CUBE[0]! / 2, CUBE[1]!, CUBE[2]! / 2];
  for (const sx of [1, -1]) for (const sz of [1, -1]) {
    const corner = `the top corner at x${sx > 0 ? '+' : '−'} z${sz > 0 ? '+' : '−'}`;
    for (const e of END_POINTS) {
      const want: V3 = [sx * (hx - e.side), top - e.below, sz * (hz - e.side)];
      const near = nearestPoint(sharp, want);
      if (near.d > ON) out.push(`cube_sharp: ${corner}: no shared end profile point ${e.k} at ${fmtV(want)}, ${fmt(e.side)} m from both side faces and ${fmt(e.below)} m below the top; the nearest point is ${fmtV(near.at)}, ${fmt(near.d)} m away`);
    }
  }
  return out;
}

describe(`${AC[3]} sharp miters on a cube's top`, () => {
  it(`${AC[3]} miter: {inner: sharp} builds 24 points, 44 edges and 22 faces against 36, 60 and 26 with patch, and each top corner's shared end profile holds points 1 and 2 where the criterion puts them`, () => {
    expect(END_POINTS.map((e) => [e.side, e.below]).flat().map((x) => Number(x.toFixed(6))), 'points 1 and 2 of the 4-segment quarter circle').toEqual([0.061732, 0.007612, 0.029289, 0.029289]);
    none(miterProblems(), 'the mitered cubes');
  }, SLOW);

  it(`${AC[3]} the planted bevel_miter_ignored (a bevel that ignores miter) builds 36 points and fails, naming a top corner`, () => {
    failsNaming(miterProblems('bevel_miter_ignored'), ['cube_sharp: 36 welded points built, not 24', 'cube_sharp: the top corner at x+ z+'], 'the planted bevel_miter_ignored');
  }, SLOW);
});
