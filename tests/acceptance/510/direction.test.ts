import { describe, expect, it } from 'vitest';
import { AC, FIXTURE_LINE, FULL, TIMEOUT, coded, compared, fieldOf, film, filmRun, show, timeCall, useShow, useTemp, type JsonObject } from './helpers.ts';

const shows = useShow([FULL]);
const temp = useTemp();
const WORDS = 'The quick brown fox';
const TOKENS = ['the', 'quick', 'brown', 'fox'];

describe(`${AC[2]} a line's direction is held to its form, and the comparison takes the line's tags out of both sides`, () => {
  it(`${AC[2]} media_heard with tags: [whispers] matches when the tag was heard and when the expected text holds it, whatever its case, the tokens of both sides without it; a bracketed word the tags don't list, the tag's word with no brackets, and a bracketed tag when none is listed stay words`, () => {
    const [heard, expected, upper, unlisted, bare, none] = compared(shows.bin(FULL), temp(), [
      { expected: WORDS, heard: `[whispers] ${WORDS}`, tags: ['whispers'] },
      { expected: `[whispers] ${WORDS}`, heard: WORDS, tags: ['whispers'] },
      { expected: WORDS, heard: `[WHISPERS] ${WORDS}`, tags: ['whispers'] },
      { expected: WORDS, heard: `[sighs] ${WORDS}`, tags: ['whispers'] },
      { expected: WORDS, heard: `whispers ${WORDS}`, tags: ['whispers'] },
      { expected: WORDS, heard: `[whispers] ${WORDS}` },
    ], 'media_heard with tags');
    expect([heard!.match, heard!.heard], `the tag is taken out of what was heard: ${show(heard as unknown as JsonObject)}`).toEqual([true, TOKENS]);
    expect([expected!.match, expected!.expected], `the tag is taken out of the expected text: ${show(expected as unknown as JsonObject)}`).toEqual([true, TOKENS]);
    expect(upper!.match, `a tag is taken out whatever its case: ${show(upper as unknown as JsonObject)}`).toBe(true);
    expect([unlisted!.match, unlisted!.extra], `a bracketed word the tags don't list is never taken out: ${show(unlisted as unknown as JsonObject)}`).toEqual([false, ['sighs']]);
    expect([bare!.match, bare!.extra], `the tag's word with no brackets is a word: ${show(bare as unknown as JsonObject)}`).toEqual([false, ['whispers']]);
    expect([none!.match, none!.extra], `with no tags, none by default, a bracketed word is a word: ${show(none as unknown as JsonObject)}`).toEqual([false, ['whispers']]);
  }, TIMEOUT);

  it(`${AC[2]} an emotion outside the six, a style over 200 characters, an empty tag and a tag that holds a square bracket are each refused with narration.direction, naming the line and the field; calm, a 200-character style and the tag whispers are not`, () => {
    const direct = (direction: JsonObject): JsonObject[] =>
      coded(filmRun(shows.bin(FULL), temp(), film({ span: 6, lines: { l1: { t: '0.5s', text: FIXTURE_LINE, direction } }, assets: {} }), [timeCall('@l1')], `the line directed ${show(direction, 80)}`), 'narration.direction');
    const cases: [string, JsonObject][] = [['emotion', { emotion: 'furious' }], ['style', { style: 's'.repeat(201) }], ['tags', { tags: [''] }], ['tags', { tags: ['[whispers]'] }]];
    for (const [field, direction] of cases) {
      const refused = direct(direction);
      expect(refused.some((r) => fieldOf(r, 'line') === 'l1' && JSON.stringify(r).includes(field)), `the direction ${show(direction, 80)} is refused with narration.direction, naming l1 and ${field}: ${show(refused)}`).toBe(true);
    }
    expect(direct({ emotion: 'calm', style: 's'.repeat(200), tags: ['whispers'] }), 'a direction inside its form is not refused').toEqual([]);
  }, TIMEOUT);
});
