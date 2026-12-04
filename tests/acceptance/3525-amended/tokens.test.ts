import { describe, expect, it } from 'vitest';
import { MERGE, copyFieldsBack, counts, judge, listedAt } from './commits.ts';
import { proof } from './world.ts';

describe('#3525.32723ce2 By the pinned tokenizer, at the change\'s merge (PR 3716\'s merge commit `f11dcfe02`) against its first parent, `deep_kinds`\' listed entry is smaller by at least the `fetch` fields\' tokens, and the whole list, as #2688 counts it, is no larger. Tools that later issues add are theirs to count. A planted move that copies the fields and leaves them fails, naming both counts', () => {
  it('#3525.32723ce2 at f11dcfe02 against its first parent, deep_kinds\' entry is smaller by at least the fetch fields\' tokens and the whole list is no larger', () => {
    const firstParent = listedAt(`${MERGE}^1`);
    const merge = listedAt(MERGE);
    const { counts: c, failures } = judge(firstParent, merge);
    proof('tokens.json', c);
    expect(failures, `counts by gpt-tokenizer o200k_base: ${JSON.stringify(c)}`).toEqual([]);
  }, 300_000); // deadline: two archives transpiled and loaded; 5 minutes bound a busy machine.

  it('#3525.32723ce2 a planted move that copies the fetch fields into deep_kinds and leaves them fails, naming both counts', () => {
    const firstParent = listedAt(`${MERGE}^1`);
    const planted = copyFieldsBack(firstParent, listedAt(MERGE));
    const { failures } = judge(firstParent, planted);
    const c = counts(firstParent, planted);
    proof('tokens-planted.json', { counts: c, failures });
    const naming = failures.filter((f) => f.includes(String(c.mergeEntry)) && f.includes(String(c.firstParentEntry)));
    expect(naming.length, `the check fails the plant naming ${c.mergeEntry} and ${c.firstParentEntry}: ${JSON.stringify(failures)}`).toBeGreaterThan(0);
  }, 300_000); // deadline: two archives transpiled and loaded; 5 minutes bound a busy machine.
});
