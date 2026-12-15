import { describe, expect, it } from 'vitest';
import { describeFrame, FULL_QUALITY, liveShowpiece, longestRunOver, onReferenceMac, overFrameTime, STEP_AFTER } from './helpers.ts';

describe('#5351 AC2 With the planted ladder pinned to the top rung, the piece stays at full quality and its frames stay over the class\'s frame time', () => {
  it('AC2 #5351.9c7441dd planted ladder_pinned_top keeps the showpiece at full quality with its frames over 4 ms well past the 30 frames a free ladder steps after', () => {
    onReferenceMac();
    const { frames, after } = liveShowpiece('ladder_pinned_top');
    expect(frames.filter((f) => !FULL_QUALITY.includes(f.rung!)).map(describeFrame), 'frames drawn below full quality').toEqual([]);
    expect(FULL_QUALITY, `the answer's rung: ${JSON.stringify(after)}`).toContain(after.rung);
    const later = frames.slice(STEP_AFTER);
    expect(longestRunOver(later), `consecutive frames over the showpiece's 4 ms after the first ${STEP_AFTER}: ${later.slice(0, 40).map(describeFrame).join('; ')}`).toBeGreaterThanOrEqual(STEP_AFTER);
    expect(overFrameTime(frames.at(-1)!), `the last frame stays over: ${describeFrame(frames.at(-1)!)}`).toBe(true);
  });
});
