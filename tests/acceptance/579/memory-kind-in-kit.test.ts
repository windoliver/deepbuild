import { describe, expect, it } from 'vitest';
import {
  CRITERIA, MEMO_KIND, MEMO_MODULE, MISSING, TIMEOUT, failuresIn, kit, matching, moduleOf, show, useEvidence, useShows,
} from './helpers.ts';

const LISTED = ['test-kit-memo'];
const UNLISTED = ['test-kit-memo-unlisted'];
const shows = useShows([LISTED, UNLISTED]);
const evidence = useEvidence();
const ID = CRITERIA[14];

describe(`${ID} a test canvas module that keeps a keyed result in memory with bytes on the meter and no manifest entry fails the kit, naming the module and the kind`, () => {
  it(`${ID} test.kit.memo with bytes on the meter for test.kit.memo.result and no manifest entry fails the kit, naming test.kit.memo and test.kit.memo.result`, () => {
    const r = kit(shows.bin(UNLISTED), evidence(), { modules: [MEMO_MODULE] });
    const m = moduleOf(r, MEMO_MODULE);
    expect(r.verdict, 'the kit fails').toBe('FAIL');
    expect(m.verdict, 'test.kit.memo fails the kit').toBe('FAIL');
    const found = matching(failuresIn(m), MISSING, { module: MEMO_MODULE, kind: MEMO_KIND });
    expect(found.length, `a ${MISSING} failure naming ${MEMO_MODULE} and ${MEMO_KIND}; the failures are ${show(failuresIn(m), 3000)}`).toBeGreaterThan(0);
  }, TIMEOUT);

  it(`${ID} the same module with its store: memory manifest entry for test.kit.memo.result raises no missing-entry failure`, () => {
    const r = kit(shows.bin(LISTED), evidence(), { modules: [MEMO_MODULE] });
    const m = moduleOf(r, MEMO_MODULE);
    expect(matching(failuresIn(m), MISSING), `no ${MISSING} failure: ${show(failuresIn(m), 3000)}`).toEqual([]);
  }, TIMEOUT);
});
