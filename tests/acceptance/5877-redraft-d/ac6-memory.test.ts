import { describe, expect, it } from 'vitest';
import { MACHINE, TIMEOUT, atOnceOf, openStage, platformerInput, playtest, replicaBound, shown } from './helpers.ts';

describe('memory free for only three replicas', () => {
  it('the replica lease grants three when free memory holds three replicas of 500 MB', async () => {
    expect(await replicaBound(MACHINE.memoryForThree)).toBe(3);
  });

  it('the playtest result names the three granted and why', async () => {
    const s = await openStage(MACHINE.memoryForThree);
    const r = await playtest(s, await platformerInput());
    expect(atOnceOf(r), shown(r)).toBe(3);
    expect(s.most).toBe(3);
    expect(JSON.stringify(r)).toMatch(/memory/i);
  }, TIMEOUT);
});
