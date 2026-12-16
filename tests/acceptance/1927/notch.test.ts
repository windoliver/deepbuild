import { describe, expect, it } from 'vitest';
import { AC, SLOW, admitted, builtCounts, countProblems, docId, failsNaming, geometryCall, meshRow, nearestPoint, none, runShow, scenario, sceneDoc, show, useDir, useShow, type MeshRow, type ShowPlanted } from './helpers.ts';
import { BUILT, NOTCH, WIDTH } from './fixtures.ts';
import { depthOf, dist, fmt, fmtV, roundProfile, type V3 } from './reference.ts';

const bin = useShow();
const dir = useDir();

const ON = 1e-9;
const OLD: V3 = [NOTCH.x, NOTCH.top, NOTCH.z];
const CORNER: V3 = [NOTCH.x - WIDTH, NOTCH.top, NOTCH.z - WIDTH];
const BEHIND = depthOf(roundProfile(4)[2]![0], WIDTH);
const SHARED: V3 = [NOTCH.x - BEHIND, NOTCH.top - BEHIND, NOTCH.z - BEHIND];

function pointProblem(g: MeshRow, want: V3, what: string): string[] {
  const near = nearestPoint(g, want);
  return near.d <= ON ? [] : [`${g.id}: ${what}: no point at ${fmtV(want)} within 1e-9 m; the nearest is ${fmtV(near.at)}, ${fmt(near.d)} m away`];
}

function notchProblems(planted?: ShowPlanted): string[] {
  const ids = ['l_default', 'l_sharp', 'l_patch'];
  const doc = sceneDoc('An L-shaped slab beveled on top', Object.fromEntries(ids.map((id) => [id, BUILT[id]!])));
  const [shownReply, built] = runShow(bin(), scenario(dir(), [docId(30)], [show(docId(30), doc), geometryCall(docId(30), ids)], planted));
  admitted(shownReply!, 'the L-shaped slabs');
  const [plain, sharp, patch] = ids.map((id) => meshRow(built!, id, `the L-shaped slab ${id}`)) as [MeshRow, MeshRow, MeshRow];
  return [
    ...pointProblem(plain, CORNER, `the top face's corner at the notch ${fmtV(OLD)}, 0.1 m from both notch edges inside the face`),
    ...countProblems('l_sharp', builtCounts(sharp, 'l_sharp'), { V: 36, E: 66, F: 32 }, 'built'),
    ...pointProblem(sharp, SHARED, `the notch's shared profile point 2, ${fmt(BEHIND)} m behind both notch faces' planes and below the top`),
    ...countProblems('l_patch', builtCounts(patch, 'l_patch'), { V: 54, E: 90, F: 38 }, 'built'),
  ];
}

describe(`${AC[4]} a corner over 180° moves into the face`, () => {
  it(`${AC[4]} the L-shaped slab's top corner at the notch lies 0.1 m from both notch edges inside the face, sharp miters build 36, 66 and 32 with the shared point 2 behind both notch faces, and patch builds 54, 90 and 38`, () => {
    expect(dist(CORNER, OLD), 'the corner moves 0.141421 m').toBeCloseTo(0.141421, 6);
    expect(BEHIND, 'point 2 of the 4-segment quarter circle').toBeCloseTo(0.029289, 6);
    none(notchProblems(), 'the L-shaped slabs');
  }, SLOW);

  it(`${AC[4]} the planted bevel_corner_edge_sum (each corner moved along the sum of its two edge directions) puts the notch corner out on the notch side and fails, naming the corner`, () => {
    failsNaming(notchProblems('bevel_corner_edge_sum'), ["l_default: the top face's corner at the notch (1, 1, 1)"], 'the planted bevel_corner_edge_sum');
  }, SLOW);
});
