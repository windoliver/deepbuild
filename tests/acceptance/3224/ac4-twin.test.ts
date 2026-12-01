import { expect, it } from 'vitest';
import { DOOR, HOUSE_IDS, TWIN, doorRed, house, twinOf } from './fixtures.ts';
import {
  TIMEOUT, changesCheck, claimId, claimOf, currentOf, docId, none, presented, readingOf, reqId, revisions, run, scenarioOf, show, showBin, sinceOf,
  useFolders, verdict,
} from './helpers.ts';
import { listsOf, passFailures, type Reading } from './judges.ts';
import { PLANTED } from './planted.ts';

const ID = '#3224.6f766a21';
const folder = useFolders();
const [DOC, CLAIM, REQ] = [docId(1), claimId(1), reqId(1)];
const WHAT = {
  twin: 'the house written with its keys in another order, a param at its default and a float with more digits than it needs',
  red: 'the same writing with door’s material changed',
} as const;
const judgement = (r: Reading | null): string[] => passFailures(r, listsOf(HOUSE_IDS, {}), WHAT.twin);

it(`${ID} the same content written with its keys in another order, a param written at its default and a float written with more digits than it needs reads 0 changed; a planted check that compares the files' text reports a change and fails`, () => {
  const twin = twinOf(house());
  const [plain, written] = [JSON.stringify(house()), JSON.stringify(twin)];
  expect(Object.keys(twin['items'] as object), 'the twin writes its items in the reverse order').toEqual(Object.keys(house()['items'] as object).reverse());
  expect([plain.includes(`"${TWIN.defaulted}":`), written.includes(`"${TWIN.defaulted}":${TWIN.written}`)], 'the twin writes metallic at its default, 0, which the house leaves out').toEqual([false, true]);
  const [short, long] = [String(TWIN.float.short), String(TWIN.float.long)];
  expect([long.length > short.length, Math.fround(TWIN.float.short) === TWIN.float.long, plain.includes(long), written.includes(long)], `the twin writes window_3's x, ${short}, as ${long}, the same f32`).toEqual([true, true, false, true]);

  const bin = showBin();
  const since = sinceOf(bin, folder(), DOC, house(), 'the house of 40 items');
  const claims = { [CLAIM]: claimOf(DOC, [{ id: REQ, check: changesCheck({ since, within: [DOOR], created: 'refuse' }) }]) };

  const [, again, listed, judged] = run(bin, scenarioOf(folder(), DOC, claims, [show(DOC, house()), show(DOC, twin), revisions(DOC), verdict(CLAIM)]));
  presented(again!, WHAT.twin);
  expect(currentOf(listed!, WHAT.twin).hash, `${WHAT.twin} is the same content: its revision hashes as the house does`).toBe(since);
  none(judgement(readingOf(judged!, REQ)), WHAT.twin);

  const [, red, judgedRed] = run(bin, scenarioOf(folder(), DOC, claims, [show(DOC, house()), show(DOC, doorRed(twin)), verdict(CLAIM)]));
  presented(red!, WHAT.red);
  none(passFailures(readingOf(judgedRed!, REQ), listsOf(HOUSE_IDS, { changed: [DOOR] }), WHAT.red), WHAT.red);

  const planted = PLANTED.filesText({ since: house(), revision: twin, within: [DOOR], created: 'refuse' });
  expect(planted.lists?.changed.length, "the planted check that compares the files' text reports a change").toBeGreaterThan(0);
  expect(judgement(planted).filter((f) => /lists \d+ changed, not 0/.test(f)), 'the planted check fails this test on the changes it reports').not.toEqual([]);
}, TIMEOUT);
