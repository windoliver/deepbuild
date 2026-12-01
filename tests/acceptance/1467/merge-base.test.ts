import { afterAll, describe, expect, test } from 'vitest';
import { BUILD_MS, ID, ISSUE_ENTRIES, mergeBase, ranked, table, tidy } from './helpers.ts';
import { initialsProblems, recencyProblems, typoProblems } from './judges.ts';

afterAll(tidy);

const base = (entries: readonly string[], recent: readonly string[], queries: readonly string[]): Record<string, string[]> => {
  const got = ranked({ entries, recent, queries, side: 'base' });
  console.log(`the merge base ${mergeBase().slice(0, 9)}'s rank, ${table(entries, recent, got)}`);
  return got;
};

describe('the merge base\'s rank, built from git beside the ranker, is the wrong program three criteria name', () => {
  test(`AC1 ${ID.typos} (wrong program) the merge base lists nothing for "sesions" over the four entries and fails`, () => {
    const got = base(ISSUE_ENTRIES, [], ['sesions']);
    expect(got.sesions).toEqual([]);
    expect(typoProblems(got.sesions ?? [])).toEqual(['"sesions" lists nothing']);
  }, BUILD_MS);

  test(`AC2 ${ID.initials} (wrong program) the merge base doesn't list Read Now for "rn" nor Changes Shown for "cha sho", and fails naming both`, () => {
    const got = base([...ISSUE_ENTRIES, 'Changes Shown'], [], ['rn', 'cha sho']);
    const problems = initialsProblems(got.rn ?? [], got['cha sho'] ?? []);
    expect(problems).toEqual(expect.arrayContaining([expect.stringContaining('"rn" doesn\'t list Read Now'), expect.stringContaining('"cha sho" doesn\'t list Changes Shown')]));
  }, BUILD_MS);

  test(`AC5 ${ID.recency} (wrong program) the merge base lets recency break the tie for "rea", lists Read Now first and fails naming "rea"`, () => {
    const got = base(['Read', 'Read Now'], ['Read Now'], ['r', 'rea']);
    expect(recencyProblems(got.r ?? [], got.rea ?? [])).toEqual([expect.stringContaining('"rea" lists Read Now first')]);
  }, BUILD_MS);
});
