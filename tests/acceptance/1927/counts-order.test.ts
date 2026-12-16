import { describe, expect, it } from 'vitest';
import { AC, SLOW, admitted, blocksOf, buildsOf, declaredOf, docId, failsNaming, geometryCall, meshRow, none, runShow, scenario, sceneDoc, show, useDir, useShow, type GeometryOptions, type ShowPlanted } from './helpers.ts';
import { BUILT } from './fixtures.ts';
import { positionHash, weld } from './reference.ts';

const bin = useShow();
const dir = useDir();

const ORDERED = 'l_profile_sharp';
const RUNS: { name: string; o: GeometryOptions }[] = [
  { name: 'unrotated at the registered block count', o: {} },
  { name: 'unrotated at 1 block', o: { blocks: 1 } },
  { name: 'rotate_corners: 1 at the registered block count', o: { rotate_corners: 1 } },
  { name: 'rotate_corners: 1 at 1 block', o: { rotate_corners: 1, blocks: 1 } },
];

function orderProblems(planted?: ShowPlanted): string[] {
  const doc = sceneDoc('An L-shaped slab under a drawn profile with sharp miters', { [ORDERED]: BUILT[ORDERED]! });
  const replies = runShow(bin(), scenario(dir(), [docId(60)], [show(docId(60), doc), ...RUNS.map((r) => geometryCall(docId(60), [ORDERED], r.o))], planted));
  admitted(replies[0]!, 'the L-shaped slab under the profile');
  const out: string[] = [];
  const hashes = RUNS.map((r, k) => {
    const g = meshRow(replies[k + 1]!, ORDERED, r.name);
    const blocks = blocksOf(g, r.name);
    if (r.o.blocks === 1 ? blocks !== 1 : blocks < 2) out.push(`${r.name}: the build ran at ${blocks} blocks, not ${r.o.blocks === 1 ? '1' : 'a registered count of at least 2'}`);
    return positionHash(g.positions);
  });
  RUNS.forEach((r, k) => { if (hashes[k] !== hashes[0]) out.push(`${r.name}: its welded-position hash ${hashes[k]!.slice(0, 16)} differs from the unrotated slab's ${hashes[0]!.slice(0, 16)} at the registered block count`); });
  return out;
}

describe(`${AC[7]} counts known before the build, and no dependence on corner order or block count`, () => {
  it(`${AC[7]} every fixture declares its point count before it builds and builds exactly that`, () => {
    const ids = Object.keys(BUILT);
    const doc = sceneDoc('Every built fixture', BUILT);
    const [shownReply, estimate, built] = runShow(bin(), scenario(dir(), [docId(61)], [show(docId(61), doc), geometryCall(docId(61), ids, { estimate_only: true }), geometryCall(docId(61), ids)]));
    admitted(shownReply!, 'every built fixture');
    expect(buildsOf(estimate!, 'the estimate'), 'estimate_only builds nothing').toBe(0);
    none(ids.flatMap((id) => {
      const declared = declaredOf(estimate!, id, 'the estimate').points;
      const points = weld(meshRow(built!, id, `the build of ${id}`).positions).points.length;
      return declared === points ? [] : [`${id}: declares ${declared} points before the build and builds ${points}`];
    }), 'the declared point counts');
  }, SLOW);

  it(`${AC[7]} the L-shaped slab under the first criterion's profile with both miters sharp gives one welded-position hash with each face's corner list turned by one, at 1 block and at the registered block count`, () => {
    none(orderProblems(), 'corner order');
  }, SLOW);

  it(`${AC[7]} the planted bevel_miter_first_corner (each shared end profile started from a face's first corner) gives another hash and fails`, () => {
    failsNaming(orderProblems('bevel_miter_first_corner'), ['rotate_corners: 1 at the registered block count: its welded-position hash'], 'the planted bevel_miter_first_corner');
  }, SLOW);
});
