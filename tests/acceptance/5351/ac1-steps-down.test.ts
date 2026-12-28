import { describe, expect, it } from 'vitest';
import { BELOW_BASE, describeFrame, liveShowpiece, onReferenceMac, overFrameTime, STEP_AFTER } from './helpers.ts';

describe('#5351 AC1 With a piece whose full-quality frame takes more than its class\'s frame time, the live view steps down, and the frames it presents after the step come within the class\'s frame time; the answer names the rung and the reason', () => {
  it('AC1 #5351.1e5b14a7 the costly showpiece starts at base over 4 ms, steps down for frame health, and every frame presented at the rung the answer names is within 4 ms', () => {
    onReferenceMac();
    const { frames, after } = liveShowpiece();
    expect(frames[0]!.rung, 'the first frame is drawn at full quality').toBe('base');
    const overAtBase = frames.filter((f) => f.rung === 'base' && overFrameTime(f));
    expect(overAtBase.length, `full-quality frames over the showpiece's 4 ms: ${frames.filter((f) => f.rung === 'base').slice(0, 40).map(describeFrame).join('; ')}`).toBeGreaterThanOrEqual(STEP_AFTER);
    expect(BELOW_BASE, `the answer's rung, a step down: ${JSON.stringify(after)}`).toContain(after.rung);
    expect(after.reason, `the answer's reason: ${JSON.stringify(after)}`).toBe('frame_health');
    expect(frames.at(-1)!.rung, 'the last frame is drawn at the rung the answer names').toBe(after.rung);
    const lastOther = frames.findLastIndex((f) => f.rung !== after.rung);
    expect(lastOther, 'frames were drawn at full quality before the step').toBeGreaterThanOrEqual(0);
    const afterStep = frames.slice(lastOther + 1);
    expect(afterStep.length, 'frames presented after the step').toBeGreaterThan(0);
    expect(afterStep.filter(overFrameTime).map(describeFrame), `frames after the step to ${after.rung} over the showpiece's frame time`).toEqual([]);
  });
});
