import { describe, expect, it } from 'vitest';
import { PALETTE, RUN_GROUND, runThirdFrameSunk3px, walkThirdFrameDropped3px } from './clips.ts';
import { AC, frameNamed, framesFailures, naming, shown } from './helpers.ts';

describe(`${AC[2]} a frame out of place still fails`, () => {
  it(`${AC[2]} #195's walk whose third frame drops 3 px still fails with sprite.drift naming frame 3, and the run with its third frame 3 px below the ground row fails with sprite.sunk naming frame 3`, async () => {
    const dropped = await framesFailures(walkThirdFrameDropped3px(), PALETTE);
    expect(naming(dropped, 'sprite.drift', frameNamed(3)), `sprite.frames fails #195's dropped walk with sprite.drift naming frame 3: ${shown(dropped)}`).not.toEqual([]);
    const sunk = await framesFailures(runThirdFrameSunk3px(), PALETTE, { ground: RUN_GROUND });
    expect(naming(sunk, 'sprite.sunk', frameNamed(3)), `sprite.frames fails the run with ground [1, 2, 5, 6] whose frame 3 is 3 px below the ground row with sprite.sunk naming frame 3: ${shown(sunk)}`).not.toEqual([]);
  });
});
