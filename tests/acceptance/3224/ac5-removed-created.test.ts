import { expect, it } from 'vitest';
import { DOOR, HANDLE, HOUSE_IDS, RUG, house, withHandle, withoutRug } from './fixtures.ts';
import {
  TIMEOUT, applied, changesCheck, claimId, claimOf, currentOf, docId, namedFix, none, patch, patchId, presented, readingOf, reqId, revOf, revisions,
  run, scenarioOf, show, showBin, sinceOf, useFolders, verdict,
} from './helpers.ts';
import { listsOf, outsideFailures, passFailures } from './judges.ts';

const ID = '#3224.8a59e92a';
const folder = useFolders();
const [DOC, CLAIM, ALLOW, REFUSE] = [docId(1), claimId(1), reqId(1), reqId(2)];
const WHAT = {
  removed: 'the revision that leaves rug out and names it in removes',
  allow: 'the revision that creates door_handle, under created: allow',
  refuse: 'the revision that creates door_handle, under created: refuse',
  fixed: 'the created door_handle with the fix applied',
} as const;
const WANT = { removed: listsOf(HOUSE_IDS, { removed: [RUG] }), created: listsOf(HOUSE_IDS, { created: [HANDLE] }), since: listsOf(HOUSE_IDS, {}) };

it(`${ID} an item removed outside the bound fails though removes names it; a created door_handle passes under created: allow and fails under refuse, and that fix removes it`, () => {
  const bin = showBin();
  const since = sinceOf(bin, folder(), DOC, house(), 'the house of 40 items');
  const bound = { since, within: [DOOR] } as const;
  const claims = { [CLAIM]: claimOf(DOC, [
    { id: ALLOW, check: changesCheck({ ...bound, created: 'allow' }) }, { id: REFUSE, check: changesCheck({ ...bound, created: 'refuse' }) },
  ]) };

  const [, gone, judgedGone] = run(bin, scenarioOf(folder(), DOC, claims, [show(DOC, house()), show(DOC, withoutRug(), [RUG]), verdict(CLAIM)]));
  expect(presented(gone!, WHAT.removed).removed, 'deep_show takes the removal, since removes names rug').toEqual([RUG]);
  for (const req of [ALLOW, REFUSE]) none(outsideFailures(readingOf(judgedGone!, req), { lists: WANT.removed, named: [{ id: RUG }] }, WHAT.removed), WHAT.removed);

  const [, added, judgedAdded] = run(bin, scenarioOf(folder(), DOC, claims, [show(DOC, house()), show(DOC, withHandle()), verdict(CLAIM)]));
  expect(presented(added!, WHAT.allow).created, 'deep_show lists door_handle as the one ID the revision created').toEqual([HANDLE]);
  none(passFailures(readingOf(judgedAdded!, ALLOW), WANT.created, WHAT.allow), WHAT.allow);
  const refused = readingOf(judgedAdded!, REFUSE);
  none(outsideFailures(refused, { lists: WANT.created, named: [{ id: HANDLE }] }, WHAT.refuse), WHAT.refuse);
  const fix = namedFix(refused, HANDLE, WHAT.refuse);

  const calls = [show(DOC, house()), show(DOC, withHandle()), patch(DOC, patchId(1), revOf(added!, WHAT.refuse), fix), revisions(DOC), verdict(CLAIM)];
  const [, , patched, listed, judgedFixed] = run(bin, scenarioOf(folder(), DOC, claims, calls));
  applied(patched!, 'the fix, sent as a patch');
  expect(currentOf(listed!, WHAT.fixed).hash, `${WHAT.fixed} holds no door_handle: it hashes as the house did at since`).toBe(since);
  none(passFailures(readingOf(judgedFixed!, REFUSE), WANT.since, WHAT.fixed), WHAT.fixed);
}, TIMEOUT);
