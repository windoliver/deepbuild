import { afterAll, describe, expect, it } from 'vitest';
import * as t1531 from '../../1531/helpers.ts';
import { App, askAt, binaryFor, blocked, closedWindowFailures, doorFailure, numbersIn, plantedEnv, settled, useCleanup, type Plant, type StatusItem } from '../../1809/helpers.ts';
import { ID, MIN, PLANT } from '../helpers.ts';

useCleanup();
afterAll(() => t1531.cleanup(), 5 * MIN);

let world: Promise<t1531.World> | undefined;
function worldWithAnAskOpen(): Promise<t1531.World> {
  world ??= (async () => {
    const w = await t1531.openWorld();
    t1531.takeOutOurHooks(w);
    if (!(await t1531.openTaskFor(w, 'claude.hooks'))) blocked('with DeepBuild\'s hooks taken out, the hub raised no claude.hooks task in 3 minutes to stand for an open ask');
    return w;
  })();
  return world;
}

async function openAsksNow(w: t1531.World): Promise<string[]> {
  return t1531.openAsks(await t1531.events(w)).map(t1531.handleOf);
}

async function launchedWithNotificationsDenied(plant: Plant | null): Promise<{ w: t1531.World; app: App }> {
  const w = await worldWithAnAskOpen();
  return { w, app: await App.launch(w.home, await binaryFor(plant), plantedEnv(plant, 'denied')) };
}

interface CountRead { failures: string[]; item: StatusItem | null; open: string[] }
async function titleAgainstRecord(app: App, w: t1531.World): Promise<CountRead> {
  const seen: CountRead = { failures: [], item: null, open: [] };
  seen.failures = await settled(async () => {
    const before = await openAsksNow(w);
    seen.item = await app.item();
    seen.open = await openAsksNow(w);
    if (!seen.item) return ['no status item'];
    const counts = [...new Set([before.length, seen.open.length])];
    if (Math.min(...counts) < 2) return [`the hub's record holds ${counts.join(' then ')} open asks around the read, not two or more: ${JSON.stringify(seen.open)}`];
    if (counts.some((n) => numbersIn(seen.item!.title).join(' ') === String(n))) return [];
    return [`the status item's title reads ${JSON.stringify(seen.item.title)}, which doesn't hold the count of asks the hub's record holds open, ${counts.join(' or ')}`];
  }, 4 * MIN);
  if (!seen.item) blocked('no assistive client finds the app\'s status item; macOS on this Mac sometimes hides a renamed binary\'s status item for a while, so this says nothing of the app');
  return seen;
}

describe(`AC3 ${ID.menubar} With macOS notifications disabled the menu bar shows the exact open ask count, and a click on it opens the window on the first open ask`, () => {
  it(`${ID.menubar} with notifications denied and at least two asks open, the status item's title holds the number of asks the hub's record holds open, and pressing it with the window closed opens the window on the first open ask`, async () => {
    const { w, app } = await launchedWithNotificationsDenied(null);
    try {
      expect((await titleAgainstRecord(app, w)).failures).toEqual([]);
      expect(await closedWindowFailures(app)).toEqual([]);
      const first = (await openAsksNow(w))[0] ?? blocked('the hub\'s record holds no open ask to open the window on');
      const opened = await doorFailure(app, 'a click on the count', askAt(first));
      if (opened?.includes('has no status item to press')) blocked(`${opened}; macOS on this Mac sometimes hides a renamed binary's status item for a while`);
      expect(opened).toBeNull();
    } finally {
      await app.stop();
    }
  }, 30 * MIN);

  it(`${ID.menubar} wrong program: a menu bar whose notifications notice takes the count's place (${PLANT.countGivesWayToNotice}) fails the count judge`, async () => {
    const { w, app } = await launchedWithNotificationsDenied(PLANT.countGivesWayToNotice);
    try {
      const { failures } = await titleAgainstRecord(app, w);
      expect(failures, 'the planted title must fail the count judge').toEqual([expect.stringMatching(/^the status item's title reads .* doesn't hold the count of asks the hub's record holds open/)]);
    } finally {
      await app.stop();
    }
  }, 30 * MIN);
});
