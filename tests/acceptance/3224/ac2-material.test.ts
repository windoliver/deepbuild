import { expect, it } from 'vitest';
import { DOOR, HOUSE_IDS, WALLS, WALL_PAINT, house, naming, wallsDarker } from './fixtures.ts';
import {
  TIMEOUT, changesCheck, claimId, claimOf, docId, none, presented, readingOf, reqId, run, scenarioOf, show, showBin, sinceOf, useFolders, verdict,
} from './helpers.ts';
import { listsOf, outsideFailures, type Reading } from './judges.ts';
import { PLANTED } from './planted.ts';

const ID = '#3224.39754967';
const folder = useFolders();
const [DOC, CLAIM, REQ] = [docId(1), claimId(1), reqId(1)];
const WHAT = 'the revision that darkens the material the 12 walls name';
const judgement = (r: Reading | null): string[] =>
  outsideFailures(r, { lists: listsOf(HOUSE_IDS, { changed: [WALL_PAINT] }), named: [{ id: WALL_PAINT }] }, WHAT);

it(`${ID} a revision that darkens the material 12 walls name fails within [door], naming the material once and no wall; a planted check that compares evaluated colors names the walls and fails, naming the first`, () => {
  expect(naming(house(), WALL_PAINT), 'the 12 walls name the material, and nothing else does').toEqual([...WALLS]);
  const bin = showBin();
  const since = sinceOf(bin, folder(), DOC, house(), 'the house of 40 items');
  const claims = { [CLAIM]: claimOf(DOC, [{ id: REQ, check: changesCheck({ since, within: [DOOR], created: 'refuse' }) }]) };

  const [, darker, judged] = run(bin, scenarioOf(folder(), DOC, claims, [show(DOC, house()), show(DOC, wallsDarker()), verdict(CLAIM)]));
  expect(presented(darker!, WHAT).changed, `deep_show's own reply lists the material as the one ID ${WHAT} changed`).toEqual([WALL_PAINT]);
  none(judgement(readingOf(judged!, REQ)), WHAT);

  const planted = PLANTED.evaluatedColors({ since: house(), revision: wallsDarker(), within: [DOOR], created: 'refuse' });
  expect(planted.outside.flatMap((o) => o.ids), 'the planted check that compares evaluated colors names the 12 walls').toEqual([...WALLS]);
  expect(judgement(planted).filter((f) => f.includes(`names ${WALLS[0]}`)), 'the planted check fails this test, naming the first wall').not.toEqual([]);
}, TIMEOUT);
