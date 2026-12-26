import { describe, expect, it } from 'vitest';
import { AC, TIMEOUT, leaseHolds, machineLease, mostAtOnce, openHub, playtestInput, runPlaytest, show } from './helpers.ts';

const FREE_FOR_THREE = { cores: 20, freeMb: 1_600 };

describe(`${AC[6]} memory for three grants three`, () => {
  it(`${AC[6]} with memory free for three replicas the lease grants three, and the result names the count and why`, async () => {
    const kind = await machineLease(FREE_FOR_THREE);
    expect([kind['match'], kind['cap']], `the replica lease with 1,600 MB free on twenty performance cores: ${show(kind)}`).toEqual(['pool(3)', 3]);
    const hub = await openHub({ kinds: [kind] });
    const result = await runPlaytest(hub, playtestInput());
    expect(result['at_once'], `the result names the count granted: ${show({ at_once: result['at_once'], why: result['at_once_why'] })}`).toBe(3);
    const why = String(result['at_once_why'] ?? '');
    expect([/(^|\D)3(\D|$)/.test(why), /memory/i.test(why)], `the result says why, naming the count and memory: ${why}`).toEqual([true, true]);
    expect(mostAtOnce(await leaseHolds(hub.record, 'replica')), 'the most replicas the lease record holds at once').toBe(3);
  }, TIMEOUT);

  it(`${AC[6]} with memory free for three replicas a fourth replica, which would pass the 500 MB left for it, is refused`, async () => {
    const kind = await machineLease(FREE_FOR_THREE);
    const hub = await openHub({ kinds: [kind] });
    const ask = (n: number) => hub.table.lease({ holder: `ext:test#${n}` }, { host: 'local', kind: 'replica', key: `replica:${n}` }, 'exclusive');
    const granted = [await ask(1), await ask(2), await ask(3)].map((g) => g['status']);
    expect(granted, 'three replicas are granted').toEqual(['granted', 'granted', 'granted']);
    const fourth = await ask(4);
    expect(fourth['status'], `a fourth replica is refused: ${show(fourth, 600)}`).toBe('refused');
  }, TIMEOUT);
});
