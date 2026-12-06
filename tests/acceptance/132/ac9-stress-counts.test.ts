import { describe, expect, it } from 'vitest';
import { CRITERIA, TIMEOUT, admittedErrors, ask, bakeCall, breakableOf, checkCall, doc, none, prebuild, restingBeamWorld } from './helpers.ts';

prebuild();
const ID = CRITERIA[9];
const STEPS = 600;

describe(`${ID} the stress pass runs exactly its iteration count on every awake step and none while the breakable sleeps`, () => {
  it(`${ID} a beam resting on the ground, at the default 12 iterations and at 30, runs exactly that many each step it is awake, at rest too, and none once it sleeps`, () => {
    const cases = [{ name: 'the default', world: restingBeamWorld(), n: 12 }, { name: '30 iterations', world: restingBeamWorld(30), n: 30 }];
    const replies = ask(cases.flatMap((c) => [checkCall(doc(c.world)), bakeCall(doc(c.world), STEPS, { every: STEPS })]));
    const failures = cases.flatMap((c, i) => {
      none(admittedErrors(replies[2 * i], c.name), `${c.name}: the beam is admitted`);
      const run = breakableOf(replies[2 * i + 1], 'beam', STEPS + 1, c.name);
      expect(run.asleep.some((x) => x), `${c.name}: the resting beam falls asleep within ${STEPS} steps`).toBe(true);
      expect(run.asleep.slice(0, STEPS).some((x) => !x), `${c.name}: the beam is awake for some steps`).toBe(true);
      const out: string[] = [];
      for (let k = 1; k <= STEPS; k++) {
        const [before, after, ran] = [run.asleep[k - 1]!, run.asleep[k]!, run.iterations[k]!];
        if (!before && !after && ran !== c.n) out.push(`${c.name}: step ${k}, awake, runs ${ran} iterations, not ${c.n}`);
        if (before && after && ran !== 0) out.push(`${c.name}: step ${k}, asleep, runs ${ran} iterations, not 0`);
        if (before !== after && ran !== 0 && ran !== c.n) out.push(`${c.name}: step ${k}, as it sleeps or wakes, runs ${ran} iterations, neither 0 nor ${c.n}`);
      }
      return out;
    });
    none(failures.slice(0, 20), 'the pass\'s own counts');
  }, TIMEOUT);
});
