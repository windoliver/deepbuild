import { describe, expect, it } from 'vitest';
import { AC, SLOW, admitted, docId, failsNaming, geometryCall, meshRow, none, runShow, scenario, sceneDoc, show, useDir, useShow, type ShowPlanted } from './helpers.ts';
import { BUILT, CUBE, PROFILE, WIDTH } from './fixtures.ts';
import { AXES, boxEdgeName, depthOf, fmt, fmtV, roundProfile, sideSign, weldKey, type V3 } from './reference.ts';

const bin = useShow();
const dir = useDir();

const ON = 1e-9;
const WANT = depthOf(PROFILE[1]![0], WIDTH);

function profileProblems(planted?: ShowPlanted): string[] {
  const id = 'cube_profile';
  const doc = sceneDoc('A cube beveled by a drawn profile', { [id]: BUILT[id]! });
  const [shownReply, built] = runShow(bin(), scenario(dir(), [docId(1)], [show(docId(1), doc), geometryCall(docId(1), [id])], planted));
  admitted(shownReply!, 'the cube beveled by a profile');
  const g = meshRow(built!, id, 'the cube beveled by a profile');
  const centre: V3 = [0, CUBE[1]! / 2, 0];
  const half: V3 = [CUBE[0]! / 2, CUBE[1]! / 2, CUBE[2]! / 2];
  const out: string[] = [];
  const perEnd = new Map<string, Set<string>>();
  for (const p of g.positions) {
    const depth = [0, 1, 2].map((k) => half[k]! - Math.abs(p[k]! - centre[k]!));
    const outside = [0, 1, 2].filter((k) => WIDTH - depth[k]! > ON);
    if (outside.length !== 2) continue;
    const [a, b] = outside as [number, number];
    const along = 3 - a - b;
    const side = (k: number): 0 | 1 => (p[k]! > centre[k]! ? 1 : 0);
    const edge = boxEdgeName(along, a, side(a), b, side(b));
    const end = `${sideSign(side(along))}${AXES[along]}`;
    const key = `${edge}, at its ${end} end`;
    perEnd.set(key, (perEnd.get(key) ?? new Set<string>()).add(weldKey(p)));
    if (Math.abs(depth[a]! - WANT) > ON || Math.abs(depth[b]! - WANT) > ON) {
      out.push(`${id}: ${key}: the middle profile point ${fmtV(p)} lies ${fmt(depth[a]!)} m from the ${AXES[a]} face and ${fmt(depth[b]!)} m from the ${AXES[b]} face, not ${fmt(WANT)} m from both within 1e-9 m`);
    }
  }
  for (let along = 0; along < 3; along++) {
    const [a, b] = [0, 1, 2].filter((k) => k !== along) as [number, number];
    for (const sa of [0, 1] as const) for (const sb of [0, 1] as const) for (const end of [0, 1] as const) {
      const key = `${boxEdgeName(along, a, sa, b, sb)}, at its ${sideSign(end)}${AXES[along]} end`;
      if (!perEnd.has(key)) out.push(`${id}: ${key}: no middle profile point at all`);
    }
  }
  return out;
}

describe(`${AC[1]} a drawn profile`, () => {
  it(`${AC[1]} with profile [[1, 0], [0.25, 0.25], [0, 1]] every edge's middle profile point lies 0.075 m from both of its faces at both ends`, () => {
    expect(WANT, '0.1 × (1 − 0.25)').toBeCloseTo(0.075, 12);
    none(profileProblems(), 'the cube beveled by a profile');
  }, SLOW);

  it(`${AC[1]} the planted bevel_profile_ignored (shape 0.5 with 2 segments in place of the profile) puts the point 0.029289 m from each face and fails, naming the edge`, () => {
    expect(depthOf(roundProfile(2)[1]![0], WIDTH), 'the quarter circle\'s middle point at 2 segments').toBeCloseTo(0.029289, 6);
    failsNaming(profileProblems('bevel_profile_ignored'), [`cube_profile: ${boxEdgeName(2, 0, 1, 1, 1)}`, 'lies 0.029289', 'not 0.075 m'], 'the planted bevel_profile_ignored');
  }, SLOW);
});
