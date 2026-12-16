import { describe, expect, it } from 'vitest';
import { AC, PLENTY_MB, REPLICA_MB, TIMEOUT, logicBin, mostAtOnce, platformerAt, prebuild, replicaLeaseOf, shown } from './stage.ts';

prebuild(() => { logicBin(); });

const FREE_FOR_THREE = { performanceCores: 22, freeMb: 3 * REPLICA_MB + REPLICA_MB / 2 };
const boundOf = async (performanceCores: number, freeMb: number): Promise<unknown> => (await replicaLeaseOf({ performanceCores, freeMb }))['match'];

describe(`${AC[6]} free memory bounds the replicas`, () => {
  it(`${AC[6]} the replicas' lease's bound is the performance cores less two or the free memory over 500 MB, the smaller, never under one`, async () => {
    expect(await boundOf(22, 3 * REPLICA_MB + REPLICA_MB / 2)).toBe('pool(3)');
    expect(await boundOf(4, PLENTY_MB)).toBe('pool(2)');
    expect(await boundOf(2, PLENTY_MB)).toBe('pool(1)');
    expect(await boundOf(22, REPLICA_MB / 5)).toBe('pool(1)');
  });

  it(`${AC[6]} with memory free for only three replicas the lease grants three, and the result names the count granted and why`, async () => {
    const { r, s } = await platformerAt(FREE_FOR_THREE);
    expect(r.at_once, `the result names three at once granted: ${shown(r)}`).toBe(3);
    expect(mostAtOnce(s.calls), 'three replicas play at once, never more').toBe(3);
    const { runs: _runs, ...rest } = r;
    expect(JSON.stringify(rest), 'the result says free memory bounded the count').toMatch(/memory/i);
  }, TIMEOUT);
});
