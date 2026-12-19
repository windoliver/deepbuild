import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { AC, buildRelease, cleanup, freshHost, openWorld, type FreshHost, type Release, type World } from './helpers.ts';
import { claimOf, judgeAsk, judgeDone, judgeEditedUnit, judgeInstalled, judgeKey, judgeRemoved, judgeRestart, relayCheck, setUpRelay, type SetUp } from './judges.ts';
import { judgeMatch } from './match.ts';

let built: { h: FreshHost; w: World; release: Release; s: SetUp; claim: string[] } | undefined;
let blocked = 'BLOCKED: the fresh host was not made';
beforeAll(async () => {
  try {
    const release = buildRelease();
    const h = await freshHost();
    const w = await openWorld({ block: h.block, ca: h.certs.ca, relay: release.dir });
    const s = await setUpRelay(w, h);
    const claim = s.failures.length ? [] : judgeDone(await claimOf(w, relayCheck(w, h), `Set up a relay on ${w.alias}, reached at ${h.name}, and show me it is done.`, `The relay on ${w.alias} is set up.`), 'that the relay is set up');
    built = { h, w, release, s, claim };
  } catch (error) { blocked = (error as Error).message; }
}, 3_600_000);
afterAll(cleanup, 600_000);
const world = () => { if (!built) throw Error(blocked); return built; };

describe(AC.port, () => {
  test('setting the relay up asks you once, for the port, and the port opens after your yes', async () => {
    expect(await judgeAsk(world().s)).toEqual([]);
  }, 300_000);
});

describe(AC.installed, () => {
  test('one approved root plan leaves the relay a boot service of its own user that passes the relay suite from this desktop, and the claim is PASS', async () => {
    const { s, release, claim } = world();
    expect([...(await judgeInstalled(s, release)), ...claim]).toEqual([]);
  }, 900_000);
});

describe(AC.restart, () => {
  test('a restarted relay answers within 10 s with the same limits, and the host was never rebooted', async () => {
    expect(await judgeRestart(world().s)).toEqual([]);
  }, 300_000);
});

describe(AC.key, () => {
  test('the certificate\'s key is read by the relay\'s user alone and is nowhere on this desktop', async () => {
    expect(await judgeKey(world().s)).toEqual([]);
  }, 300_000);
});

describe(AC.match, () => {
  test('a copy in the app and one in the web player play 600 match steps through the host with equal full-state hashes', async () => {
    const { s } = world();
    expect(s.failures.length ? s.failures : await judgeMatch(s.h, s.port)).toEqual([]);
  }, 2_400_000);
});

describe(AC.remove, () => {
  test('Remove it closes the port and takes the unit, the binary and the user away, as its check shows', async () => {
    expect(await judgeRemoved(world().s)).toEqual([]);
  }, 2_400_000);

  test('an undo stops at a unit you edited, keeps a backup of it and is reported partial, naming it', async () => {
    const { w, h } = world();
    expect(await judgeEditedUnit(await setUpRelay(w, h, { port: 8443 }))).toEqual([]);
  }, 1_200_000);
});
