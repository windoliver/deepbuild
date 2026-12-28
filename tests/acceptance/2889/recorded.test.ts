import { describe, expect, it } from 'vitest';
import { AC, TIMEOUT, TWO_FRAMES, boundMisread, chargedAboveExtent, framesOffExpected, graph, ms, overlapping, readRecorded, useDeepGpu } from './helpers.ts';

const AT_CHARGES = 'recorded.estimate_at_charges@1';
const AT_ADDED = 'recorded.estimate_at_added@1';
const OVERLAP = [overlapping(AT_CHARGES, ms(2.5)), overlapping(AT_ADDED, ms(4))];

describe('#2889 the calibration reads a recorded run as the meter reads a frame', () => {
  const bin = useDeepGpu('debug');

  it(`${AC[1]} a recorded run of two frames of two passes at 0 to 2, 1 to 3, 2.5 to 4 and 4 to 5 ms reads frames of 3 ms and 2 ms`, () => {
    const row = graph(readRecorded(bin(), [TWO_FRAMES]), TWO_FRAMES.name);
    expect(framesOffExpected(row, [ms(3), ms(2)]), 'each pass charged only after every earlier pass ends, across the whole run').toEqual([]);
  }, TIMEOUT);

  it(`${AC[1]} a planted calibration that adds whole intervals (--planted adds_whole_intervals) reads 4 ms and 2.5 ms and fails, naming the first frame`, () => {
    const row = graph(readRecorded(bin(), [TWO_FRAMES], 'adds_whole_intervals'), TWO_FRAMES.name);
    expect(framesOffExpected(row, [ms(4), ms(2.5)]), 'the plant reads each frame as its whole intervals added').toEqual([]);
    const failures = framesOffExpected(row, [ms(3), ms(2)]);
    expect(failures[0], `the criterion's check fails on the plant, naming the first frame: ${failures.join('; ')}`).toMatch(/^frame 1 reads 4 ms where 3 ms is expected/);
  }, TIMEOUT);

  it(`${AC[2]} the recorded run's charged total, 5 ms, is not above its extent, its last end less its first begin, 5 ms`, () => {
    const row = graph(readRecorded(bin(), [TWO_FRAMES]), TWO_FRAMES.name);
    expect(chargedAboveExtent(row), 'no run charges more than its extent').toEqual([]);
    expect([row.chargedTotal, row.extent], 'charged total and extent of the one run').toEqual([[ms(5)], [ms(5)]]);
  }, TIMEOUT);

  it(`${AC[2]} a planted calibration that adds whole intervals (--planted adds_whole_intervals) charges the recorded run 7.5 ms against its 5 ms extent and fails, naming the run`, () => {
    const row = graph(readRecorded(bin(), [TWO_FRAMES], 'adds_whole_intervals'), TWO_FRAMES.name);
    expect(chargedAboveExtent(row), 'the plant charges whole intervals').toEqual([`${TWO_FRAMES.name} run 1's charged total, 7.5 ms, is above its extent, 5 ms`]);
  }, TIMEOUT);

  it(`${AC[4]} each estimate's 25% check reads the charged percentile: over one overlapping run, charged p95 2.5 ms and added p95 4 ms, the graph estimated at 2.5 ms is within the bound and the one at 4 ms is outside`, () => {
    const c = readRecorded(bin(), OVERLAP);
    for (const name of [AT_CHARGES, AT_ADDED]) {
      const row = graph(c, name);
      expect([row.charged, row.added], `${name} is recorded both ways`).toEqual([[ms(2.5)], [ms(4)]]);
    }
    expect(boundMisread(c, [AT_CHARGES, AT_ADDED]), `the bound read on charges: outside lists ${c.outside.join(', ') || 'nothing'}`).toEqual([]);
  }, TIMEOUT);

  it(`${AC[4]} a planted calibration that judges on added intervals (--planted judges_added_intervals), given the overlapping run, fails, naming the graph`, () => {
    const c = readRecorded(bin(), OVERLAP, 'judges_added_intervals');
    expect(c.result, 'the planted run fails').toBe('FAIL');
    expect(c.outside, 'the planted run names the graph its estimate holds on charges').toContain(AT_CHARGES);
    expect(boundMisread(c, [AT_CHARGES, AT_ADDED]).join('; '), "the criterion's check fails on the plant, naming the graph").toContain(`${AT_CHARGES} is listed outside the bound`);
  }, TIMEOUT);
});
