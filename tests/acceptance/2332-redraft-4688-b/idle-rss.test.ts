import { describe, expect, it } from 'vitest';
import { benchmark, idleRss, judged, RUNS, sides, type Reading } from './helpers.ts';

// deadline: the merge base's export, npm ci and workspace build, deep-hook's build, then a warm-up and five alternated rounds of two idle hubs
const TEST_MS = 3_600_000;

describe('#2332.c3784d34 the idle hub holds no more resident memory than on main', () => {
  it('#2332.c3784d34 benchmarks/hub.mjs idle reads no more resident memory than on main, five runs a side alternated, each at or under main\'s largest', async () => {
    const bench = await benchmark();
    const machine = bench.judgeMachine();
    if (machine.status !== 'PASS') throw Error(`INCONCLUSIVE: ${machine.reason ?? machine.status}; this is not a pass`);
    const { sha, change, base } = sides();
    console.log(`the change's tree ${change} against main's merge base ${sha} in ${base}`);
    await idleRss('the change', change, bench);
    await idleRss('main', base, bench);
    const mine: Reading[] = [];
    const theirs: Reading[] = [];
    for (let round = 0; round < RUNS; round++) {
      if (round % 2 === 0) {
        mine.push(await idleRss('the change', change, bench));
        theirs.push(await idleRss('main', base, bench));
      } else {
        theirs.push(await idleRss('main', base, bench));
        mine.push(await idleRss('the change', change, bench));
      }
    }
    const { verdict, told } = judged(mine, theirs, bench);
    console.log(told);
    expect(verdict.status, told).not.toBe('FAIL');
    if (verdict.status !== 'PASS') throw Error(`${verdict.status === 'BLOCKED' ? 'BLOCKED' : 'INCONCLUSIVE'}: ${told}; this is not a pass`);
  }, TEST_MS);
});
