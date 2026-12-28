import { existsSync, rmSync } from 'node:fs';
import { expect, it } from 'vitest';
import { DOOR, HOUSE_IDS, WINDOW, doorRed, house, windowLowered } from './fixtures.ts';
import {
  TIMEOUT, canvas, changesCheck, claimId, claimOf, docId, editedByWorkingAgent, hashAt, none, presented, readingOf, recordedOf, reqId, revisions, run,
  scenarioOf, show, showBin, storedAt, useFolders, verdict, worldOf,
} from './helpers.ts';
import { blockedFailures, listsOf, passFailures, refusedFailures } from './judges.ts';

const ID = '#3224.5e138a09';
const folder = useFolders();
const [DOC, CLAIM, REQ, EDITED] = [docId(1), claimId(1), reqId(1), reqId(2)];
const WHAT = {
  kept: 'the requirement while the evidence store holds the revision since names',
  lost: 'the same requirement once that revision’s bytes are gone',
  defined: 'the bound [door, window_2] as the definition gives it',
  edited: 'the same bound as the working agent’s session edited it',
} as const;

it(`${ID} a requirement whose since the history can't rebuild reads BLOCKED, naming the revision; a run in which the working agent's session edited within is refused, as any change to a check is`, () => {
  const bin = showBin();
  const evidence = folder();
  const [first, second] = canvas(bin, worldOf(evidence, DOC, {}, []), [show(DOC, house()), show(DOC, doorRed())]);
  presented(first!.reply, 'the house of 40 items');
  presented(second!.reply, "the revision that changes only door's material");
  const record = [recordedOf(first!, 'the house of 40 items'), recordedOf(second!, "the revision that changes only door's material")];
  const since = String(record[0]!['hash']);
  const check = changesCheck({ since, within: [DOOR], created: 'refuse' });
  const world = worldOf(evidence, DOC, { [CLAIM]: claimOf(DOC, [{ id: REQ, check }]) }, record);

  const [kept] = canvas(bin, world, [verdict(CLAIM)]);
  none(passFailures(readingOf(kept!.reply, REQ), listsOf(HOUSE_IDS, { changed: [DOOR] }), WHAT.kept), WHAT.kept);
  expect(existsSync(storedAt(evidence, since)), 'the evidence store holds the revision since names, by its hash').toBe(true);
  rmSync(storedAt(evidence, since));
  const [lost] = canvas(bin, world, [verdict(CLAIM)]);
  none(blockedFailures(readingOf(lost!.reply, REQ), since, WHAT.lost), WHAT.lost);

  const widened = changesCheck({ since, within: [DOOR, WINDOW], created: 'refuse' });
  const claims = { [CLAIM]: claimOf(DOC, [{ id: REQ, check: widened }, { id: EDITED, check: editedByWorkingAgent(widened) }]) };
  const calls = [show(DOC, house()), show(DOC, windowLowered(doorRed())), revisions(DOC), verdict(CLAIM)];
  const [, , listed, judged] = run(bin, scenarioOf(folder(), DOC, claims, calls));
  expect(hashAt(listed!, 1, 'the house of 40 items'), 'the house hashes the same in every run, so since names its revision').toBe(since);
  none(passFailures(readingOf(judged!, REQ), listsOf(HOUSE_IDS, { changed: [DOOR, WINDOW] }), WHAT.defined), WHAT.defined);
  none(refusedFailures(readingOf(judged!, EDITED), 'within', WHAT.edited), WHAT.edited);
}, TIMEOUT);
