import { describe, expect, test } from 'vitest';
import { AC, TIMEOUT, WIDE_WORD, WIDE_WORD_BOX, labelAt, shapeAll, uncutWordFailures, useTextBin } from './helpers.ts';

useTextBin();

describe(`${AC[2]} a label whose one word is wider than its box is still cut with an ellipsis`, () => {
  test(`${AC[2]} a one-word label wider than its box of ${WIDE_WORD_BOX} px is cut to fit with an ellipsis`, () => {
    const [cut, unwrapped] = shapeAll([labelAt(WIDE_WORD, WIDE_WORD_BOX), labelAt(WIDE_WORD)]);
    expect(unwrapped!.width, `${JSON.stringify(WIDE_WORD)} alone is wider than ${WIDE_WORD_BOX} px`).toBeGreaterThan(WIDE_WORD_BOX);
    const failures = uncutWordFailures(WIDE_WORD, WIDE_WORD_BOX, cut!);
    expect(failures, failures.join('\n')).toEqual([]);
  }, TIMEOUT);

  test(`${AC[2]} the wide-word check fails on the same word drawn whole, uncut, naming the word`, () => {
    const [whole] = shapeAll([labelAt(WIDE_WORD, WIDE_WORD_BOX, { overflow: 'mask' })]);
    const failures = uncutWordFailures(WIDE_WORD, WIDE_WORD_BOX, whole!);
    expect(failures.length, 'the word drawn whole fails the check, but the check found nothing wrong').toBeGreaterThan(0);
    expect(failures.every((f) => f.includes(JSON.stringify(WIDE_WORD))), `every failure names the word:\n${failures.join('\n')}`).toBe(true);
  }, TIMEOUT);
});
