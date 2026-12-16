import { afterAll, beforeAll, expect, test } from 'vitest';
import { claim, dropFixture, inMb, makeFixture, MB, MOST_BYTES_READ, NEWEST_OPEN, TRANSCRIPT_BYTES, type Fixture } from './helpers.ts';

let fixture: Fixture | undefined;
beforeAll(() => { fixture = makeFixture(); });
afterAll(() => dropFixture(fixture));

test(`#2645.b383ad27 a claim on a 100 MB Claude Code transcript whose newest TodoWrite call is in its last megabyte reads at most 2 MB of it and opens that list's open items`, () => {
  const f = fixture!;
  expect(f.size, 'the transcript is at least 100 MB').toBeGreaterThanOrEqual(TRANSCRIPT_BYTES);
  const read = claim(f.transcript);
  expect(read.opened, `the claim opens the newest list's unfinished items, as the merge base does, and none of an older list's; it read ${inMb(read.bytes)}`).toEqual(NEWEST_OPEN);
  expect(read.bytes, `the claim read ${inMb(read.bytes)} of the ${inMb(f.size)} transcript, more than ${MOST_BYTES_READ / MB} MB`).toBeLessThanOrEqual(MOST_BYTES_READ);
  expect(read.bytes, 'the bytes counted are the transcript\'s: the newest call was found by reading it').toBeGreaterThan(0);
}, 300_000);
