import { describe, expect, it } from 'vitest';
import { LANE_MARGIN, builtPerFrame, completeCpu, fitReference, hoverCpu, hoverJourney, listFixture, oneMinuteLoad, releaseDrive, scratch, settle, type Load } from './helpers.ts';

const dir = scratch();
const RUNS = 5;

describe('#1482 a pointer moving over the list, in the release replica with frame clocks, judged on each run\'s idle cores', () => {
  it('#1482.a421202d hovering 200 rows at 1936 × 1584 costs under 2 ms of CPU per frame at p95, and under 25% of a complete frame\'s', async (ctx) => {
    const b = await fitReference(ctx, 'the hover over 200 rows of the 1,000-row list');
    const bin = releaseDrive(dir);
    const fixture = listFixture(dir, 1000);
    await hoverJourney(bin, fixture, 1000);
    const hover: number[] = [];
    const share: number[] = [];
    const idle: (number | null)[] = [];
    const loads: Load[] = [];
    for (let k = 0; k < RUNS; k++) {
      const start = oneMinuteLoad();
      const mark = b.idleMark();
      const j = await hoverJourney(bin, fixture, 1000);
      idle.push(b.idleSince(mark));
      loads.push({ start, end: oneMinuteLoad() });
      hover.push(hoverCpu(j));
      share.push(hoverCpu(j) / completeCpu(j));
    }
    const machine = b.fingerprint();
    settle(ctx, [
      { what: 'CPU per hover frame at p95, ms', limit: 2, runs: hover, verdict: b.judgeLimit({ limit: 2, runs: hover, fingerprint: machine, loads, idle }) },
      { what: 'CPU per hover frame at p95 over a complete frame\'s at p95', limit: 0.25, runs: share, verdict: b.judgeLimit({ limit: 0.25, runs: share, fingerprint: machine, loads, idle }) },
    ], idle, loads);
  },
  // deadline: the release frame-clocks build of deep-drive and six journeys of 200 hovers; a hang fails the test
  1_020_000);

  it('#1482.af597f82 the same hover over the list at 10,000 rows builds the same rows and elements per frame as at 1,000, with CPU per frame within the lane\'s margin of it', async (ctx) => {
    const b = await fitReference(ctx, 'the hover over the 10,000-row list against the 1,000-row list');
    const bin = releaseDrive(dir);
    const small = listFixture(dir, 1000);
    const large = listFixture(dir, 10000);
    const pair = async (k: number): Promise<number> => {
      const got = new Map<number, Awaited<ReturnType<typeof hoverJourney>>>();
      for (const rows of k % 2 === 0 ? [1000, 10000] : [10000, 1000]) got.set(rows, await hoverJourney(bin, rows === 1000 ? small : large, rows));
      const atSmall = got.get(1000)!;
      const atLarge = got.get(10000)!;
      expect(builtPerFrame(atLarge), 'each hover frame\'s [rows, elements] built over the 10,000-row list, against the 1,000-row list\'s').toEqual(builtPerFrame(atSmall));
      return hoverCpu(atLarge) / hoverCpu(atSmall);
    };
    await pair(1);
    const ratio: number[] = [];
    const idle: (number | null)[] = [];
    const loads: Load[] = [];
    for (let k = 0; k < RUNS; k++) {
      const start = oneMinuteLoad();
      const mark = b.idleMark();
      ratio.push(await pair(k));
      idle.push(b.idleSince(mark));
      loads.push({ start, end: oneMinuteLoad() });
    }
    const limit = 1 + LANE_MARGIN;
    settle(ctx, [
      { what: 'CPU per hover frame at p95 over the 10,000-row list, over the 1,000-row list\'s', limit, runs: ratio, verdict: b.judgeLimit({ limit, runs: ratio, fingerprint: b.fingerprint(), loads, idle }) },
    ], idle, loads);
  },
  // deadline: twelve journeys of 200 hovers, and the build when this test runs alone; a hang fails the test
  1_020_000);
});
