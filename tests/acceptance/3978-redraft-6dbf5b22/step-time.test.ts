import { describe, expect, it } from 'vitest';
import { CRITERION, STEPS, TIMEOUT, bench, fourThousandActive, inconclusive, offReference, prebuildRelease, timed } from './helpers.ts';

const release = prebuildRelease();
const P95_MS = 5.0;
const RATIO = 0.45;

describe(`${CRITERION} on a reference Mac the 4,000-active-body fixture steps at p95 under ${P95_MS.toFixed(1)} ms on 4 threads and in at most ${RATIO}x its 1-thread wall time`, () => {
  it(`${CRITERION} one release reading after a warm-up: p95 under ${P95_MS.toFixed(1)} ms on 4 threads and 4-thread wall time at most ${RATIO}x 1-thread`, async () => {
    const bin = release();
    const b = await bench();
    const w = fourThousandActive();
    timed(b, bin, w, 4);
    const one = timed(b, bin, w, 1);
    const four = timed(b, bin, w, 4);
    const ratio = four.wall / one.wall;
    const reading = `over ${STEPS} steps: 4 threads p95 ${four.p95.toFixed(3)} ms, wall ${four.wall.toFixed(1)} ms; 1 thread p95 ${one.p95.toFixed(3)} ms, wall ${one.wall.toFixed(1)} ms; ratio ${ratio.toFixed(3)}; 1-minute loads ${one.load.toFixed(1)} and ${four.load.toFixed(1)}; idle cores ${[one, four].map((r) => (r.idle === null ? 'unread' : (r.idle / 1000).toFixed(2))).join(' and ')}`;
    const off = offReference(b, [one, four]);
    if (off.length) inconclusive(`a reading, not a result: ${reading}; ${off.join('; ')}`);
    expect(four.p95, `p95 on 4 threads under ${P95_MS.toFixed(1)} ms: ${reading}`).toBeLessThan(P95_MS);
    expect(ratio, `4-thread wall time at most ${RATIO}x 1-thread: ${reading}`).toBeLessThanOrEqual(RATIO);
  }, TIMEOUT);
});
