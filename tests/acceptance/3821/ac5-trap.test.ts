import { describe, expect, it } from 'vitest';
import { expectNoProblems, prebuild, sameRunProblems, stepped, titlePrefix, unorderedProblems, TEST_LIMIT_MS, type Run } from './helpers.ts';
import { COUNTERS, LOGIC_STEPS, TRAPPER, TRAP_AT, counterAfter, logicItems, trapperAfter } from './fixtures.ts';

prebuild();
const ID = titlePrefix(5);

function arrayProblems(run: Run): string[] {
  const out: string[] = [];
  for (let s = 0; s <= LOGIC_STEPS && out.length < 4; s++) {
    for (const [id, by] of Object.entries(COUNTERS)) {
      const got = run.arrays[s]?.[`${id}.n`];
      if (JSON.stringify(got) !== JSON.stringify([counterAfter(by, s)])) out.push(`${run.what}: after ${s} steps ${id}.n is ${JSON.stringify(got ?? null)}, and a counter by ${by} that never stops holds [${counterAfter(by, s)}]`);
    }
    const frozen = run.arrays[s]?.[`${TRAPPER}.n`];
    if (JSON.stringify(frozen) !== JSON.stringify([trapperAfter(s)])) out.push(`${run.what}: after ${s} steps ${TRAPPER}.n is ${JSON.stringify(frozen ?? null)}, and an item that traps at step ${TRAP_AT} keeps [${trapperAfter(s)}]`);
  }
  const traps = run.traps.map((t) => `${t.item}@${t.step}`);
  if (JSON.stringify(traps) !== JSON.stringify([`${TRAPPER}@${TRAP_AT}`])) out.push(`${run.what}: its traps are ${JSON.stringify(traps)}, and only ${TRAPPER} traps, once, at step ${TRAP_AT}`);
  return out;
}

describe(`${ID} a logic item that traps beside three that don't`, () => {
  it(`${ID} on a pool of 4 the trapping item freezes only itself, and every other item's arrays equal the one-thread run`, () => {
    const one = stepped(logicItems(), LOGIC_STEPS, { threads: 1 }, false, 'the four logic items on one thread');
    const four = stepped(logicItems(), LOGIC_STEPS, { threads: 4 }, false, 'the four logic items on a pool of 4');
    const ids = [...Object.keys(COUNTERS), TRAPPER];
    expect(Object.keys(one.hashes).sort(), 'the plan steps the four logic items').toEqual([...ids].sort());
    expectNoProblems([...unorderedProblems(four, ids), ...arrayProblems(one)], 'the one-thread run of the four items');
    expectNoProblems([...arrayProblems(four), ...sameRunProblems(one, four, { arrays: true, skipArraysOf: TRAPPER })], 'the pool of 4 against one thread');
  }, TEST_LIMIT_MS);
});
