import { describe, expect, test } from 'vitest';
import {
  AC, MERGE_BASE, PLAIN_STEPS, TIMEOUT, ask, askBase, bake, hashesOf, plainWorld, prebuild, withBase,
} from './helpers.ts';

prebuild(['release']);
withBase();

describe(`${AC[6]} a world of one-use static bodies and no mesh, heightfield or compound steps as the merge base does`, () => {
  test(`${AC[6]} its step hashes are byte-identical to the merge base ${MERGE_BASE.slice(0, 10)}'s`, () => {
    const calls = [bake(plainWorld(), PLAIN_STEPS, { read: [] })];
    const here = ask(calls);
    expect(here.problem, `${here.what} answers`).toBe('');
    const there = askBase(calls);
    expect(there.problem, `${there.what} answers`).toBe('');
    const [a, b] = [hashesOf(here.replies[0]!, 'here'), hashesOf(there.replies[0]!, 'at the merge base')];
    expect(typeof a === 'string' ? a : '', 'the world bakes here').toBe('');
    expect(typeof b === 'string' ? b : '', 'the world bakes at the merge base').toBe('');
    const [ha, hb] = [a as string[], b as string[]];
    expect(ha.length, 'the built state and one hash a step').toBe(PLAIN_STEPS + 1);
    const first = ha.findIndex((h, k) => h !== hb[k]);
    console.log(`step hashes: ${ha.length} here, ${hb.length} at the merge base; first difference at ${first}`);
    expect(first < 0 && hb.length === ha.length ? '' : `the step hash at step ${first} is ${ha[first]} here and ${hb[first]} at the merge base`, 'byte-identical step hashes').toBe('');
  }, 4 * TIMEOUT);
});
