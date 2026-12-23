import { describe, expect, it } from 'vitest';
import { AC, TIMEOUT, boundKind, differing, machineLease, openHub, playtestInput, runPlaytest, runRows, show } from './helpers.ts';

describe(`${AC[5]} four performance cores grant two`, () => {
  it(`${AC[5]} on a machine with four performance cores the lease grants two, and every result equals the twenty-at-once results by hash`, async () => {
    const kind = await machineLease({ cores: 4, freeMb: 64_000 });
    expect([kind['match'], kind['cap']], `the replica lease on four performance cores: ${show(kind)}`).toEqual(['pool(2)', 2]);
    const two = await runPlaytest(await openHub({ kinds: [kind] }), playtestInput());
    expect(two['at_once'], `the playtest plays two at once: ${show({ at_once: two['at_once'], why: two['at_once_why'] })}`).toBe(2);
    const twenty = await runPlaytest(await openHub({ kinds: [boundKind(20)] }), playtestInput());
    expect(twenty['at_once'], 'the playtest at a bound of twenty plays twenty at once').toBe(20);
    expect(differing(runRows(twenty, 'twenty at once'), runRows(two, 'two at once')).join('; '), 'the runs whose results at two at once differ from twenty at once').toBe('');
  }, TIMEOUT);
});
