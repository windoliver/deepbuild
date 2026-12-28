import { describe, expect, it } from 'vitest';
import { useDrive } from '../1498/helpers.ts';
import { ARABIC_RUN, judgeArabicRun, LINE, NO_ARABIC_FALLBACK, replicaOnNote, RUN_FROM, TAG } from './judge.ts';

useDrive();

describe(`${TAG.ac1} AC1: the replica draws the note's Arabic run in Noto Sans Arabic glyphs, no missing-glyph box`, () => {
  it('the screenshot of the note\'s Arabic run shows Arabic ink and no missing-glyph box', async () => {
    expect(RUN_FROM, `#1498's note holds "${LINE}" with the run "${ARABIC_RUN}"`).toBeGreaterThan(0);
    const r = await replicaOnNote();
    const { failure, reading } = await judgeArabicRun(r);
    expect(failure, JSON.stringify({ region: reading.region, marks: reading.marks.map((m) => m.box) })).toBeNull();
  });
});

describe(`${TAG.ac2} AC2: the same check fails on a replica whose fallback list leaves out the Arabic face`, () => {
  it(`the planted replica ${NO_ARABIC_FALLBACK} fails the check, naming missing-glyph boxes`, async () => {
    const r = await replicaOnNote(NO_ARABIC_FALLBACK);
    const { failure } = await judgeArabicRun(r);
    expect(failure, 'the check fails the planted replica').not.toBeNull();
    expect(failure).toContain('missing-glyph box');
  });
});
