import { beforeAll, describe, expect, it } from 'vitest';
import { layoutOf, openWorld, options, serverPids, shop, surface, type World } from './helpers.ts';

let world: World;
beforeAll(async () => { world = await openWorld(); });

describe('#3424.4e4bee7c a journey that failed at its fixed profile records no reading and starts no replay', () => {
  it('#3424.4e4bee7c the checkout with no Pay button fails at 1280 x 720 light, reads null and starts no further shop process', async () => {
    const { runJourney } = await surface();
    const dir = shop(['no-pay']);
    const o = options(world, dir);
    const run = await runJourney(o);
    expect(run.outcome, 'the checkout with no Pay button fails at its fixed profile').not.toBe('passed');
    const started = serverPids(dir).length;
    expect(started, 'the fixed-profile run started the shop once').toBe(1);
    expect(await layoutOf(run, o), 'a failed journey records no reading').toBeNull();
    expect(serverPids(dir).length, 'no replay started the shop again').toBe(started);
  }, 600_000);
});
