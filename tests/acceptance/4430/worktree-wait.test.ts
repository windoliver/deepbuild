import { expect, it } from 'vitest';
import { gateWorld, slowCheck } from './gate-world.ts';

const AC = '#4430.5ccd06c2';
const ROUNDS = 8;
const BOUND = 2;

it(`${AC} under the F-2 workload, worktree b's waiting check starts within ${BOUND} dispatch rounds while a and c keep queuing faster checks that rank above it`, async () => {
  const w = gateWorld();
  const faster = slowCheck('unit-slow', 'fails', 30_000);
  const journey = slowCheck('journey', 'passes', 300_000);
  await w.running('a', 'a1', faster);
  await w.stop('b', 'b1', journey);
  expect(w.started, "a's run holds the one slot a slow run may, so b's check waits in the queue").toEqual(['a1']);
  let going = 'a1';
  let rounds = 0;
  while (rounds < ROUNDS && !w.started.includes('b1')) {
    rounds += 1;
    const other = rounds % 2 === 1 ? 'c' : 'a';
    await w.stop(other, `${other}${rounds}`, faster);
    going = await w.end(going);
  }
  const roundOfB = w.started.indexOf('b1');
  expect(roundOfB, `dispatch rounds until b's run started, ${ROUNDS} at most; started, in order: ${w.started.join(' ')}`).toBeGreaterThan(0);
  expect(roundOfB, `b waited at most ${BOUND} dispatch rounds; started, in order: ${w.started.join(' ')}`).toBeLessThanOrEqual(BOUND);
});
