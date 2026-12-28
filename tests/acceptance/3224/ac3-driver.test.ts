import { expect, it } from 'vitest';
import { DOOR, DOOR_TURN, DRIVER, HOUSE_IDS, LAMP, LAMP_TURN, doorTurned, houseWithDriver } from './fixtures.ts';
import {
  TIMEOUT, changesCheck, claimId, claimOf, docId, none, presented, query, readingOf, reqId, run, scenarioOf, show, showBin, sinceOf, useFolders,
  valuesOf, verdict,
} from './helpers.ts';
import { listsOf, passFailures } from './judges.ts';

const ID = '#3224.c6133bf9';
const folder = useFolders();
const [DOC, CLAIM, REQ] = [docId(1), claimId(1), reqId(1)];
const TIMES = ['0s', '1s', '2s'] as const;
const WHAT = { since: 'the house whose lamp a driver turns by the door’s angle', turned: `the revision that turns the door ${DOOR_TURN}°` } as const;

it(`${ID} with door inside the bound and a driver on lamp that reads the door's angle, a revision that turns the door passes: lamp is unchanged though it draws differently at every checked time`, () => {
  const bin = showBin();
  const since = sinceOf(bin, folder(), DOC, houseWithDriver(), WHAT.since);
  const claims = { [CLAIM]: claimOf(DOC, [{ id: REQ, check: changesCheck({ since, within: [DOOR], created: 'refuse' }) }]) };
  const read = query(DOC, [LAMP_TURN], TIMES);

  const [first, before, turned, after, judged] = run(bin, scenarioOf(folder(), DOC, claims, [show(DOC, houseWithDriver()), read, show(DOC, doorTurned()), read, verdict(CLAIM)]));
  presented(first!, WHAT.since);
  expect(presented(turned!, WHAT.turned).changed, `deep_show's own reply lists door as the one ID ${WHAT.turned} changed`).toEqual([DOOR]);
  const [was, now] = [valuesOf(before!, LAMP_TURN, TIMES.length, WHAT.since), valuesOf(after!, LAMP_TURN, TIMES.length, WHAT.turned)];
  const moved = TIMES.map((_, k) => Math.abs(now[k]![1]! - was[k]![1]!));
  expect(moved.every((deg) => deg > 1), `lamp draws turned otherwise at each of ${TIMES.join(', ')}: by ${moved.join(', ')}°`).toBe(true);

  const reading = readingOf(judged!, REQ);
  none(passFailures(reading, listsOf([...HOUSE_IDS, DRIVER], { changed: [DOOR] }), WHAT.turned), WHAT.turned);
  expect(reading?.lists?.unchanged, 'lamp is unchanged').toContain(LAMP);
}, TIMEOUT);
