import { describe, expect, test } from 'vitest';
import { AC, ISSUE_TEXT, ISSUE_WIDTH, PLANT, TIMEOUT, cutWrappedFailures, labelAt, shapeAll, useTextBin } from './helpers.ts';

useTextBin();

describe(`${AC[1]} a wrapped label that fits its box is never cut`, () => {
  test(`${AC[1]} the issue's text at width ${ISSUE_WIDTH} with no line limit is not ellipsized and shows every word`, () => {
    const [wrapped, unwrapped] = shapeAll([labelAt(ISSUE_TEXT, ISSUE_WIDTH), labelAt(ISSUE_TEXT)]);
    const failures = cutWrappedFailures(ISSUE_TEXT, ISSUE_WIDTH, wrapped!, unwrapped!);
    expect(failures, failures.join('\n')).toEqual([]);
  }, TIMEOUT);

  test(`${AC[1]} the planted shaper ${PLANT}, which cuts the issue's text, fails the check, naming the text`, () => {
    const [wrapped, unwrapped] = shapeAll([labelAt(ISSUE_TEXT, ISSUE_WIDTH), labelAt(ISSUE_TEXT)], PLANT);
    const failures = cutWrappedFailures(ISSUE_TEXT, ISSUE_WIDTH, wrapped!, unwrapped!);
    expect(failures.length, `the planted shaper ${PLANT} fails the check, but the check found nothing wrong`).toBeGreaterThan(0);
    expect(failures.every((f) => f.includes(JSON.stringify(ISSUE_TEXT))), `every failure names the text:\n${failures.join('\n')}`).toBe(true);
  }, TIMEOUT);
});
