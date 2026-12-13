import { describe, expect, it } from 'vitest';
import {
  CRITERIA, PLANTED, STEPS, THREADS, TIMEOUT, ask, bakeCall, caught, none, onWasm32, physicsBin, prebuild, runOf, sameRunFailures,
  tenThousand, threadFailures, type Run,
} from './helpers.ts';

prebuild();

let oneThread: Run | undefined;
function reference(): Run {
  if (!oneThread) {
    const [reply] = ask(physicsBin(), [bakeCall(tenThousand(), STEPS, 1)]);
    oneThread = runOf(reply!, STEPS, 'the 10,000-body world on 1 thread');
  }
  return oneThread;
}

describe(`${CRITERIA[1]} the 10,000-body world is byte-identical over 600 steps on 1, 2 and 4 threads and on wasm32`, () => {
  it(`${CRITERIA[1]} on 1, 2 and 4 threads its step hashes, checkpoints and occurrence list are byte-identical`, () => {
    const one = reference();
    none(threadFailures(one, 1), 'the 1-thread run');
    expect(one.checkpoints.length, `the 1-thread run keeps at least two checkpoints over ${STEPS} steps`).toBeGreaterThanOrEqual(2);
    for (const n of THREADS.filter((t) => t > 1)) {
      const [reply] = ask(physicsBin(), [bakeCall(tenThousand(), STEPS, n)]);
      const run = runOf(reply!, STEPS, `the 10,000-body world on ${n} threads`);
      none([...threadFailures(run, n), ...sameRunFailures(one, run)], `${n} threads against 1`);
    }
  }, TIMEOUT);

  it(`${CRITERIA[1]} on wasm32 it steps on 1 thread and its step hashes, checkpoints and occurrence list equal the native 1-thread run's`, () => {
    const one = reference();
    const [reply] = onWasm32([bakeCall(tenThousand(), STEPS)]);
    const web = runOf(reply!, STEPS, 'the 10,000-body world on wasm32');
    expect(web.threads, 'the wasm32 run names the 1 thread it stepped on').toBe(1);
    none(sameRunFailures(one, web), 'wasm32 against the native 1-thread run');
  }, TIMEOUT);
});

describe(`${CRITERIA[4]} an island merger that appends contact occurrences in thread completion order fails criterion 1`, () => {
  it(`${CRITERIA[4]} --planted ${PLANTED} on 4 threads is caught by criterion 1's comparison with the 1-thread run`, () => {
    const one = reference();
    const [reply] = ask(physicsBin(), [bakeCall(tenThousand(), STEPS, 4)], PLANTED);
    const twin = runOf(reply!, STEPS, `the 10,000-body world on 4 threads under --planted ${PLANTED}`);
    none(threadFailures(twin, 4), `--planted ${PLANTED} steps on 4 threads`);
    caught(sameRunFailures(one, twin), `--planted ${PLANTED}`);
  }, TIMEOUT);
});
