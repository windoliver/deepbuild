import { expect, it } from 'vitest';
import { DOOR, HOUSE_IDS, LOWERED_BY, WINDOW, WINDOW_Y, WINDOW_Y_LOWERED, doorRed, house, windowLowered } from './fixtures.ts';
import {
  TIMEOUT, applied, changesCheck, claimId, claimOf, currentOf, docId, hashAt, namedFix, none, patch, patchId, presented, readingOf, reqId,
  revOf, revisions, run, scenarioOf, show, showBin, sinceOf, useFolders, verdict,
} from './helpers.ts';
import { listsOf, outsideFailures, passFailures, type Reading } from './judges.ts';
import { PLANTED } from './planted.ts';

const ID = '#3224.f73b817c';
const folder = useFolders();
const [DOC, CLAIM, REQ] = [docId(1), claimId(1), reqId(1)];
const WHAT = {
  house: 'the house of 40 items',
  door: "the revision that changes only door's material",
  window: 'the same revision with window_2 lowered by 0.04 m',
  fixed: 'the lowered window with the fix applied',
} as const;
const WANT = { door: listsOf(HOUSE_IDS, { changed: [DOOR] }), window: listsOf(HOUSE_IDS, { changed: [DOOR, WINDOW] }) };
const POSITION = { id: WINDOW, at: /^items\/window_2\/at\/pos(\/|$)/, says: "the path of window_2's position, items/window_2/at/pos" };
const judgements = {
  door: (r: Reading | null): string[] => passFailures(r, WANT.door, WHAT.door),
  window: (r: Reading | null): string[] => outsideFailures(r, { lists: WANT.window, named: [POSITION] }, WHAT.window),
};

it(`${ID} on a house of 40 items a whole revision that changes only door's material passes within [door], listing 1 changed and 39 unchanged; with window_2 also lowered by 0.04 m it fails document.changed_outside, naming window_2 and the path of its position; the fix applied gives a revision whose window_2 hashes as at since, and the check passes; a planted check that compares only which IDs are present passes the lowered window and fails this test`, () => {
  expect(HOUSE_IDS.length, 'the house holds 40 items').toBe(40);
  expect(Math.abs(WINDOW_Y - WINDOW_Y_LOWERED - LOWERED_BY), 'the fixture lowers window_2 by 0.04 m').toBeLessThan(1e-12);
  const bin = showBin();
  const since = sinceOf(bin, folder(), DOC, house(), WHAT.house);
  const claims = { [CLAIM]: claimOf(DOC, [{ id: REQ, check: changesCheck({ since, within: [DOOR], created: 'refuse' }) }]) };
  const lowered = windowLowered(doorRed());

  const [first, red, listed, judgedDoor] = run(bin, scenarioOf(folder(), DOC, claims, [show(DOC, house()), show(DOC, doorRed()), revisions(DOC), verdict(CLAIM)]));
  presented(first!, WHAT.house);
  expect(presented(red!, WHAT.door).changed, `deep_show's own reply lists door as the one ID ${WHAT.door} changed`).toEqual([DOOR]);
  expect(hashAt(listed!, 1, WHAT.house), 'the house hashes the same in every run, so since names its revision').toBe(since);
  const doorOnly = currentOf(listed!, WHAT.door).hash;
  none(judgements.door(readingOf(judgedDoor!, REQ)), WHAT.door);

  const [, low, judgedWindow] = run(bin, scenarioOf(folder(), DOC, claims, [show(DOC, house()), show(DOC, lowered), verdict(CLAIM)]));
  expect(presented(low!, WHAT.window).changed, `deep_show's own reply lists door and window_2 as the IDs ${WHAT.window} changed`).toEqual([DOOR, WINDOW]);
  const failing = readingOf(judgedWindow!, REQ);
  none(judgements.window(failing), WHAT.window);
  const fix = namedFix(failing, WINDOW, WHAT.window);

  const calls = [show(DOC, house()), show(DOC, lowered), patch(DOC, patchId(1), revOf(low!, WHAT.window), fix), revisions(DOC), verdict(CLAIM)];
  const [, , patched, relisted, judgedFixed] = run(bin, scenarioOf(folder(), DOC, claims, calls));
  applied(patched!, 'the fix, sent as a patch');
  expect(currentOf(relisted!, WHAT.fixed).hash, `${WHAT.fixed} hashes as ${WHAT.door} does, so window_2's entry is byte for byte what it was at since`).toBe(doorOnly);
  none(passFailures(readingOf(judgedFixed!, REQ), WANT.door, WHAT.fixed), WHAT.fixed);

  const bound = { since: house(), within: [DOOR], created: 'refuse' } as const;
  const plantedWindow = PLANTED.idsPresent({ ...bound, revision: lowered });
  expect(plantedWindow.result, 'the planted check that compares only which IDs are present passes the lowered window').toBe('PASS');
  const failures = [...judgements.door(PLANTED.idsPresent({ ...bound, revision: doorRed() })), ...judgements.window(plantedWindow)];
  expect(failures.filter((f) => f.startsWith(WHAT.window) && f.includes(WINDOW)), 'the planted check fails this test on the lowered window, naming window_2').not.toEqual([]);
}, TIMEOUT);
