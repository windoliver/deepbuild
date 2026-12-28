import { describe, expect, it } from 'vitest';
import { AC, TIMEOUT, litFixture, live, requireLive, useBuild } from './helpers.ts';

const bin = useBuild('app');

describe(`AC2 ${AC[2]} the live window after the pointer leaves`, () => {
  it(`AC2 ${AC[2]} the pointer's lamp moving over the lit fixture draws with no view rebuild, and from 2 s after the pointer leaves the window presents 0 frames for 5 s`, () => {
    requireLive('the pointer-leaves run');
    const { report } = live(bin(), litFixture(), ['--pointer-leaves', '5']);
    expect(report['mode'], 'the pointer-leaves report').toBe('pointer_leaves');
    expect(report['moves'], 'the window was given 60 pointer moves').toBe(60);
    expect(report['frames_moving'] as number, 'the moving lamp drew frames: the count can see a window that draws').toBeGreaterThan(0);
    expect(report['rebuilds'], 'no view rebuilt its element tree after the first frame').toBe(0);
    expect(report['seconds'] as number, 'it counted 5 s of the real clock from 2 s after the pointer left').toBeGreaterThanOrEqual(5);
    expect(report['frames'], 'frames presented from 2 s after the pointer left').toBe(0);
  }, TIMEOUT);
});
