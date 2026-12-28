import { afterAll, describe, expect, test } from 'vitest';
import { BUILD_MS, ID, ISSUE_ENTRIES, ranked, table, tidy } from './helpers.ts';
import { exactProblems, initialsProblems, limitProblems, recencyProblems, typoProblems } from './judges.ts';

afterAll(tidy);

const WITH_CHANGES_SHOWN = [...ISSUE_ENTRIES, 'Changes Shown'];
const WITH_ZOOM_IN = [...ISSUE_ENTRIES, 'Zoom In'];
const EXACT_ENTRIES = [
  ...ISSUE_ENTRIES, 'Changes Shown', 'Zoom In', 'Read', 'Read-Now', 'R', 'Open', 'Stock: Read Now',
  '打开会话记录', '打开会话', 'เปิดการตั้งค่า', 'Größe ändern',
];
const EXACT_RECENT = ['Read', 'Read Now', 'Open Sessions', 'Stock: Read Now', '打开会话记录'];
const READ_ENTRIES = ['Read', 'Read Now'];
const READ_RECENT = ['Read Now'];

const shown = (entries: readonly string[], recent: readonly string[], queries: readonly string[]): Record<string, string[]> => {
  const got = ranked({ entries, recent, queries });
  console.log(table(entries, recent, got));
  return got;
};

describe(`AC1 ${ID.typos} a typo finds the entry it misspells`, () => {
  test(`AC1 ${ID.typos} over Open Settings, Open Sessions, Show Changes and Read Now, "sesions" lists Open Sessions first and not Open Settings`, () => {
    const got = shown(ISSUE_ENTRIES, [], ['sesions']);
    expect(typoProblems(got.sesions ?? [])).toEqual([]);
  }, BUILD_MS);

  test(`AC1 ${ID.typos} (wrong program) a fuzzy match with no error limit, listing Open Settings after Open Sessions, fails naming Open Settings`, () => {
    expect(typoProblems(['Open Sessions', 'Open Settings'])).toEqual([expect.stringContaining('lists Open Settings')]);
  });
});

describe(`AC2 ${ID.initials} initials in order, and word order in the query`, () => {
  test(`AC2 ${ID.initials} "rn" lists Read Now, and "cha sho" lists Changes Shown ahead of Show Changes`, () => {
    const got = shown(WITH_CHANGES_SHOWN, [], ['rn', 'cha sho']);
    expect(initialsProblems(got.rn ?? [], got['cha sho'] ?? [])).toEqual([]);
  }, BUILD_MS);

  test(`AC2 ${ID.initials} (wrong program) a ranker that ignores word order, so the shorter Show Changes leads "cha sho", fails naming the order`, () => {
    expect(initialsProblems(['Read Now'], ['Show Changes', 'Changes Shown'])).toEqual([expect.stringContaining('lists Show Changes ahead of Changes Shown')]);
  });
});

describe(`AC3 ${ID.limits} the fuzzy match's limits`, () => {
  test(`AC3 ${ID.limits} "sasionz", three edits from sessions, lists nothing, and "z" lists no name without a z while it lists Zoom In`, () => {
    const got = shown(WITH_ZOOM_IN, [], ['sasionz', 'z']);
    expect(limitProblems(got.sasionz ?? [], got.z ?? [])).toEqual([]);
    expect(got.z, '"z" lists Zoom In, so the query reached the ranker').toContain('Zoom In');
  }, BUILD_MS);

  test(`AC3 ${ID.limits} (wrong program) a ranker allowing three errors in seven code points lists Open Sessions for "sasionz" and fails naming it`, () => {
    expect(limitProblems(['Open Sessions'], ['Zoom In'])).toEqual([expect.stringContaining('"sasionz", three edits away, lists Open Sessions')]);
  });

  test(`AC3 ${ID.limits} (wrong program) a ranker that fuzzes a single character lists every word one substitution from "z" and fails naming them`, () => {
    const problems = limitProblems([], ['Zoom In', ...ISSUE_ENTRIES]);
    expect(problems).toEqual(ISSUE_ENTRIES.map((name) => expect.stringContaining(`"z" lists ${name}, a name without a z`)));
  });
});

describe(`AC4 ${ID.exact} an exact name stays first`, () => {
  test(`AC4 ${ID.exact} each entry is first for its exact name, with a recency list holding the entries that compete with them`, () => {
    const got = shown(EXACT_ENTRIES, EXACT_RECENT, EXACT_ENTRIES);
    expect(exactProblems(got)).toEqual([]);
  }, BUILD_MS);

  test(`AC4 ${ID.exact} (wrong program) a ranker without the exact-name class, ties going to recency for "R" and to registration order for "Read-Now", fails naming both`, () => {
    const problems = exactProblems({ R: ['Read', 'Read Now', 'R'], 'Read-Now': ['Read Now', 'Read-Now'], Read: ['Read', 'Read Now'] });
    expect(problems).toEqual([expect.stringContaining("R isn't first"), expect.stringContaining("Read-Now isn't first")]);
  });
});

describe(`AC5 ${ID.recency} recent use breaks ties only for a query of one code point`, () => {
  test(`AC5 ${ID.recency} with entries Read and Read Now and Read Now recently used, "r" lists Read Now first and "rea" lists Read first`, () => {
    const got = shown(READ_ENTRIES, READ_RECENT, ['r', 'rea']);
    expect(recencyProblems(got.r ?? [], got.rea ?? [])).toEqual([]);
  }, BUILD_MS);

  test(`AC5 ${ID.recency} (wrong program) a ranker that ignores recency lists Read first for "r" and fails naming it`, () => {
    expect(recencyProblems(['Read', 'Read Now'], ['Read', 'Read Now'])).toEqual([expect.stringContaining('"r" lists Read first')]);
  });
});
