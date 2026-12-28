import { describe, expect, it } from 'vitest';
import { REPLICA_MB, machine, platformerInput, playtest, shown, side } from './stage.ts';

describe('the lease bound follows the memory free for replicas', () => {
  it('with memory free for only three replicas the lease grants three, and the result names the count granted and why', async () => {
    const m = await machine({ cores: 12, freeMb: 3 * REPLICA_MB + REPLICA_MB / 2 });
    expect(m.bound).toBe(3);
    const r = await playtest(await side(m, 's-memory'), await platformerInput({ runs: 6 }));
    expect(r['at_once'], shown(r)).toBe(3);
    const { runs: _runs, evidence: _evidence, ...said } = r;
    expect(JSON.stringify(said), shown(r)).toMatch(/memory/i);
  }, 5_400_000);
});
