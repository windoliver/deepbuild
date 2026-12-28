import { describe, expect, it } from 'vitest';
import { PALETTE, hoverBobbing3px, hoverFrame3Shifted3px } from './clips.ts';
import { AC, frameNamed, framesFailures, naming, shown } from './helpers.ts';

describe(`${AC[4]} a clip that never stands is read for sway alone`, () => {
  it(`${AC[4]} the hover clip marked ground none whose body bobs 3 px passes, and fails with sprite.sway naming frame 3 once frame 3 is shifted 3 px sideways`, async () => {
    const hover = await framesFailures(hoverBobbing3px(), PALETTE, { ground: 'none' });
    expect(hover, `sprite.frames passes the hover clip with ground none: ${shown(hover)}`).toEqual([]);
    const shifted = await framesFailures(hoverFrame3Shifted3px(), PALETTE, { ground: 'none' });
    expect(naming(shifted, 'sprite.sway', frameNamed(3)), `sprite.frames fails the hover clip with frame 3 shifted 3 px with sprite.sway naming frame 3: ${shown(shifted)}`).not.toEqual([]);
  });
});
