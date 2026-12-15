import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { ARABIC_RUN, arabicRunFailures, decodePng, NOTE, NOTE_ITEM, NOTE_SESSION, noteText, PLANT_NO_ARABIC, readRun, Replica, THIRD_LINE, useDrive, type RunReading } from './helpers.ts';

useDrive();

const TEXT = noteText();
const LINE_AT = TEXT.lastIndexOf('\n') + 1;
const RUN_AT = LINE_AT + THIRD_LINE.indexOf(ARABIC_RUN);
const BEFORE_RUN = RUN_AT - 1;
const AFTER_RUN = RUN_AT + ARABIC_RUN.length + 1;

async function noteShownAndArabicRunRead(plant?: string): Promise<{ refused: string | null; reading: RunReading | null }> {
  const r = await Replica.launch(plant);
  const shown = await r.call({ call: 'show', show: { session: NOTE_SESSION, document: NOTE } });
  if (shown.ok !== true) return { refused: `the replica refused the note: ${JSON.stringify(shown.error ?? shown).slice(0, 500)}`, reading: null };
  await r.must(`opening session/${NOTE_SESSION}`, { call: 'open', open: { address: `session/${NOTE_SESSION}` } });
  await r.must('waiting for the note to draw', { call: 'wait_for', locator: { item: NOTE_ITEM }, wait_for: { state: 'visible' }, timeout: 10_000 });
  const before = await r.probeBox({ item: NOTE_ITEM, offset: BEFORE_RUN }, `the caret before the space ahead of "${ARABIC_RUN}"`);
  const after = await r.probeBox({ item: NOTE_ITEM, offset: AFTER_RUN }, `the caret before "and" after "${ARABIC_RUN}"`);
  const lineHeight = before[3];
  const region = { x0: Math.round(Math.min(before[0], after[0])) + 1, y0: Math.round(before[1]), x1: Math.round(Math.max(before[0], after[0])) - 1, y1: Math.round(before[1] + before[3]) };
  if (region.x1 - region.x0 < lineHeight) throw Error(`the carets around "${ARABIC_RUN}" are ${region.x1 - region.x0} px apart, less than a line height (${lineHeight} px): ${JSON.stringify({ before, after })}`);
  const img = decodePng(readFileSync(await r.screenshotPath()));
  return { refused: null, reading: readRun(img, region, lineHeight) };
}

function failuresOf(result: { refused: string | null; reading: RunReading | null }): string[] {
  return result.refused ? [result.refused] : arabicRunFailures(result.reading!);
}

describe('#5666 AC1: the replica draws the note\'s Arabic run in Noto Sans Arabic glyphs, read from its screenshot', () => {
  it('the third line holds the Arabic run between Latin words, as #1498\'s fixture writes it', () => {
    expect(TEXT.slice(LINE_AT)).toBe(THIRD_LINE);
    expect(TEXT.slice(RUN_AT, RUN_AT + ARABIC_RUN.length)).toBe(ARABIC_RUN);
    expect(TEXT.slice(AFTER_RUN, AFTER_RUN + 3)).toBe('and');
  });

  it('the screenshot of the run on #1498\'s fixture record shows joined Arabic letters with their dots and no missing-glyph box', async () => {
    expect(failuresOf(await noteShownAndArabicRunRead())).toEqual([]);
  });
});

describe('#5666 AC2: the same check fails on a program whose fallback list leaves out the Arabic face', () => {
  it(`the screenshot check fails on the planted replica ${PLANT_NO_ARABIC}`, async () => {
    const failures = failuresOf(await noteShownAndArabicRunRead(PLANT_NO_ARABIC));
    expect(failures.length).toBeGreaterThan(0);
    expect(failures.every((f) => /^(missing-glyph box|no Arabic ink|no joined Arabic letters|no dots below the letters|the replica refused the note: .*glyph_missing)/s.test(f))).toBe(true);
  });
});
