import { describe, expect, it } from 'vitest';
import { AC, FAST, LIMIT, SLOW, TIMEOUT, commitOf, decided, firstParentOf, labRatio, mainBetween, medianOf, physicsAt, subjectOf } from './helpers.ts';

const ID = AC[1];

async function medianOverFast(sha: string): Promise<number> {
  return medianOf((await labRatio(`the 10 s lab's audit at ${subjectOf(sha)} over ${FAST}`, physicsAt(sha), physicsAt(FAST))).runs);
}

describe(`${ID} the commit that slowed the lab, found by reading the lab's audit along main's merges from ${FAST} to ${SLOW}`, () => {
  it(`${ID} names the merge past the middle of the slowdown whose lab reads past 2% of its own first parent's`, async () => {
    const merges = mainBetween(FAST, SLOW);
    expect(merges.length, `main has merges between ${FAST} and ${SLOW}`).toBeGreaterThan(0);
    const whole = await medianOverFast(merges[merges.length - 1]!);
    expect(whole, `${SLOW}'s lab reads past 2% of ${FAST}'s, as the issue's readings say`).toBeGreaterThan(LIMIT);
    const middle = Math.sqrt(whole);
    let [before, past] = [-1, merges.length - 1];
    while (past - before > 1) {
      const mid = Math.floor((before + past) / 2);
      if ((await medianOverFast(merges[mid]!)) > middle) past = mid;
      else before = mid;
    }
    const named = merges[past]!;
    const parent = firstParentOf(named);
    expect(parent, `${subjectOf(named)}'s first parent is the last merge read before the middle ${middle.toFixed(4)}`).toBe(before < 0 ? commitOf(FAST) : merges[before]);
    const step = await labRatio(`the 10 s lab's audit at ${subjectOf(named)} over its first parent ${subjectOf(parent)}`, physicsAt(named), physicsAt(parent));
    console.log(`the commit that slowed the lab: ${named} (${subjectOf(named)})`);
    expect(decided(step), step.told).toBe('FAIL');
  }, 12 * TIMEOUT);
});
