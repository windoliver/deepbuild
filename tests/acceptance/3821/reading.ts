import { checkpointsHeldProblems, planOrderProblems, sameRunProblems, stepped, type Planted, type Run } from './helpers.ts';
import { DOWNSTREAM, STEPS, UPSTREAM, readingWorlds } from './fixtures.ts';

export function readOrderProblems(one: Run, pooled: Run): string[] {
  return [...planOrderProblems(pooled, UPSTREAM, DOWNSTREAM), ...checkpointsHeldProblems(one, [UPSTREAM, DOWNSTREAM]), ...sameRunProblems(one, pooled)];
}
export function readingRuns(planted?: Planted): { one: Run; pooled: Run } {
  const one = stepped(readingWorlds(), STEPS, { threads: 1 }, false, 'world_b reading world_a on one thread');
  const pooled = stepped(readingWorlds(), STEPS, { threads: 4, ...(planted ? { planted } : {}) }, false, `world_b reading world_a on a pool of 4${planted ? ` under ${planted}` : ''}`);
  return { one, pooled };
}
