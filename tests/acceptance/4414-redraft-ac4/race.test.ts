import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { ID, exclusiveHolders, grantedCount, handle, json, openWorld, port, slowFree, type World } from './helpers.ts';

let world: World;
beforeEach(async () => { world = await openWorld(); });
afterEach(async () => { await world.close(); });

describe(`${ID} concurrent lease() calls racing across a slow free check`, () => {
  it(`${ID} two holders racing one table for one exclusive key across a slow free check: one is granted, the other refused as held`, async () => {
    const table = await world.open(slowFree());
    const results = await Promise.allSettled([
      table.lease({ holder: handle('session') }, port('5001'), 'exclusive'),
      table.lease({ holder: handle('session') }, port('5001'), 'exclusive'),
    ]);
    const shown = json(results);
    expect(grantedCount(results), `exactly one grant: ${shown}`).toBe(1);
    const loser = results.find((r) => !(r.status === 'fulfilled' && r.value.status === 'granted'));
    expect(loser?.status === 'fulfilled' && loser.value.status === 'refused' && loser.value.reason, `the other is refused as held: ${shown}`).toBe('held');
    expect(await exclusiveHolders(table, '5001'), `one exclusive holder: ${shown}`).toHaveLength(1);
  });

  it(`${ID} two tables on one record racing for one exclusive key across slow free checks grant at most one holder, as the record shows`, async () => {
    const first = await world.open(slowFree());
    const second = await world.open(slowFree());
    const results = await Promise.allSettled([
      first.lease({ holder: handle('session') }, port('5002'), 'exclusive'),
      second.lease({ holder: handle('session') }, port('5002'), 'exclusive'),
    ]);
    const shown = json(results);
    expect(grantedCount(results), `at most one grant: ${shown}`).toBeLessThanOrEqual(1);
    expect(await exclusiveHolders(await world.open(), '5002'), `a table folded fresh from the record shows one exclusive holder: ${shown}`).toHaveLength(1);
  });
});
