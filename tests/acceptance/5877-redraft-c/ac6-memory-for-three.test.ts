import { describe, expect, it } from 'vitest';
import { inconclusive, mazeInput, MEMORY_FOR_THREE, mostHeld, openStage, shown } from './helpers.ts';

describe('#5877 AC6 with memory free for only three replicas the lease grants three', () => {
  it('memory free for three replicas grants three, and the result names the count granted and why', async () => {
    const stage = await openStage(MEMORY_FOR_THREE);
    const r = await stage.playtest(0, mazeInput());
    expect(r.at_once, `${MEMORY_FOR_THREE.freeMb} MB free over 500 MB a replica grants three: ${shown(r as never)}`).toBe(3);
    expect(mostHeld(stage.steps, stage.replicaKind), 'no more than three replicas were held at once').toBe(3);
    const { runs: _runs, ...rest } = r;
    expect(JSON.stringify(rest), 'the result says the count was bound by the memory free').toMatch(/memory/i);
  }, 3_600_000);

  it('a replica that passes 500 MB is still refused as today', () => {
    inconclusive('neither the issue nor the design names the surface that refuses a replica past 500 MB today, and this blind job found none at the base to hold it to');
  });
});
