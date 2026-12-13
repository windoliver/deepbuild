import { describe, expect, it } from 'vitest';
import {
  COLLIDE_STEP, CRITERIA, MEET_STEPS, THREADS, TIMEOUT, ask, bakeCall, meeting, none, physicsBin, prebuild, runOf, show, type Run,
} from './helpers.ts';

prebuild();

const led = (islands: unknown, side: 'a' | 'b'): boolean => Array.isArray(islands) && islands.some((id) => typeof id === 'string' && id.startsWith(`p${side}`));

function mergeAndSplitFailures(run: Run): string[] {
  const at = (step: number): unknown => run.islands[step - 1];
  if (run.islands.length !== MEET_STEPS) return [`${run.what}: islands lists ${run.islands.length} steps, not ${MEET_STEPS}`];
  const before = COLLIDE_STEP - 20;
  if (!led(at(before), 'a') || !led(at(before), 'b')) return [`${run.what}: at step ${before} the two stacks aren't two islands: ${show(at(before) as never)}`];
  let merged = 0;
  for (let k = COLLIDE_STEP - 10; k <= COLLIDE_STEP + 20 && !merged; k++) if (led(at(k), 'a') && !led(at(k), 'b')) merged = k;
  if (!merged) return [`${run.what}: no step from ${COLLIDE_STEP - 10} to ${COLLIDE_STEP + 20} steps the two stacks as one island`];
  for (let k = merged + 1; k <= MEET_STEPS; k++) if (led(at(k), 'b')) return [];
  return [`${run.what}: the stacks merged at step ${merged} and never stepped as two islands again`];
}

describe(`${CRITERIA[3]} two stacks that collide at step ${COLLIDE_STEP}, merge into one island and separate step bit-for-bit as on 1 thread`, () => {
  it(`${CRITERIA[3]} on 2 and 4 threads every step hash across the merge and the split equals the 1-thread run's`, () => {
    const runs = THREADS.map((n) => {
      const [reply] = ask(physicsBin(), [bakeCall(meeting(), MEET_STEPS, n)]);
      const run = runOf(reply!, MEET_STEPS, `the colliding stacks on ${n} thread${n > 1 ? 's' : ''}`);
      expect(run.threads, `${run.what}: the reply names the ${n} threads it stepped on`).toBe(n);
      if (n > 1) expect(run.threadsUsed ?? 0, `${run.what}: its islands step on more than one thread`).toBeGreaterThanOrEqual(2);
      none(mergeAndSplitFailures(run), `${run.what}: the merge and the split`);
      return run;
    });
    const [one, ...rest] = runs;
    for (const run of rest) {
      const k = one!.stepHashes.findIndex((h, i) => run.stepHashes[i] !== h);
      expect(k, `${run.what}: the step hash after ${k} steps is ${run.stepHashes[k]}, the 1-thread run's ${one!.stepHashes[k]}`).toBe(-1);
    }
  }, TIMEOUT);
});
