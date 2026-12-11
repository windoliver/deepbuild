import { afterAll, describe, expect, it } from 'vitest';
import { cleanUp, pacing } from './helpers.ts';

afterAll(cleanUp);

describe('#1609 AC4 on one journey, the lane\'s frame times match a trace from the OS\'s own frame tool within one frame', () => {
  it('AC4 #1609.3937746a on scroll-list the lane\'s frame intervals and the OS frame tool\'s agree within one refresh interval at every aligned frame, and their counts within one', async () => {
    const { report } = await pacing('trace', ['--journeys', 'scroll-list']);
    const t = report.trace!;
    expect(t, 'trace mode reports its trace').toBeDefined();
    expect(t.tool, 'the trace names the OS\'s own frame tool').toMatch(/hud/i);
    expect(t.frames_os, 'the OS tool logged frames').toBeGreaterThan(0);
    expect(Math.abs(t.frames_lane - t.frames_os), `${t.frames_lane} frames by the lane, ${t.frames_os} by the OS tool`).toBeLessThanOrEqual(1);
    expect(t.refresh_ms).toBeGreaterThan(0);
    const n = Math.min(t.intervals_lane.length, t.intervals_os.length);
    expect(n, 'at least a quarter second of frames at 120 Hz to compare').toBeGreaterThanOrEqual(30);
    const diffs = Array.from({ length: n }, (_, i) => Math.abs(t.intervals_lane[i]! - t.intervals_os[i]!));
    const worst = Math.max(...diffs);
    expect(worst, `the worst aligned frame, ${diffs.indexOf(worst)}, differs by ${worst} ms against a refresh interval of ${t.refresh_ms} ms`).toBeLessThanOrEqual(t.refresh_ms);
    expect(Math.abs(t.max_diff_ms - worst), `max_diff_ms ${t.max_diff_ms} is the worst aligned difference ${worst}`).toBeLessThanOrEqual(0.01);
    expect(t.intervals_os, 'the OS trace is its own reading, not the lane\'s intervals copied').not.toEqual(t.intervals_lane);
    expect(report.claim, report.why).toBe('PASS');
  });
});
