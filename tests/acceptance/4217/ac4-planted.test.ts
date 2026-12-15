import { describe, expect, it } from 'vitest';
import { AC, PLANTED, TIMEOUT, stillRun, uiFailures, useBins, useDirs } from './helpers.ts';

const bins = useBins(false);
const dir = useDirs();

describe(`${AC[4]} a planted frames that makes the node report inside the timed span fails, naming the frame and its ui_ms`, () => {
  it(`${AC[4]} the planted ${PLANTED} fails the still board's ui_ms check, naming a frame after the first and its ui_ms`, () => {
    const failures = uiFailures(stillRun(bins.change(), dir(), PLANTED));
    console.log(failures.slice(0, 5).join('\n'));
    expect(failures.length, `the planted ${PLANTED} fails the check AC1 passes`).toBeGreaterThan(0);
    expect(failures.every((f) => /^frame [1-9]\d* reads ui_ms \d+\.\d{3} ms, over 1 ms/.test(f)), `each failure names its frame and its ui_ms: ${failures.slice(0, 3).join('; ')}`).toBe(true);
  }, TIMEOUT);
});
