import { describe, expect, it } from 'vitest';
import { AT, judge, OVER, SPELLINGS, STRADDLING, UNDER } from './helpers.ts';

describe('#5440.83cea847 how a limit is written', () => {
  it('#5440.83cea847 40000 ns, 40 µs, 40 μs, 40 us, 0.04 ms and 0.00004 s give the same decision', async () => {
    const decisions = [];
    for (const stated of SPELLINGS) {
      const under = await judge(stated, UNDER);
      const over = await judge(stated, OVER);
      const straddling = await judge(stated, STRADDLING[2]!);
      const at = await judge(stated, AT);
      decisions.push({
        stated,
        under: under.outcome,
        over: over.outcome,
        overNamed: over.failures.includes(stated),
        straddling: straddling.outcome,
        at: [at.outcome, at.timing],
      });
    }
    const reference = decisions[0]!.at;
    expect(decisions, JSON.stringify(decisions)).toEqual(SPELLINGS.map((stated) => ({ stated, under: 'passed', over: 'failed', overNamed: true, straddling: 'uncounted', at: reference })));
  });

  it('#5440.83cea847 a multiplier still compares the change side with the baseline side', async () => {
    const faster = await judge('2× faster', UNDER, [125, 125, 125, 125, 125]);
    const same = await judge('2× faster', UNDER, UNDER);
    expect({ faster: [faster.outcome, faster.timing], same: [same.outcome, same.timing] }, `2× faster: four times faster ${faster.failures}; as fast ${same.failures}`)
      .toEqual({ faster: ['passed', 'counts'], same: ['failed', 'counts'] });
  });
});
