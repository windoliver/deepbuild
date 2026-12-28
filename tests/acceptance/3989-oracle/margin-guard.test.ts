import { describe, it } from 'vitest';
import { AC, WIDE, bench, expectPassed, expectRefused, patchDoc, useBins, useDir, type Side } from './helpers.ts';

const bin = useBins('deep-canvas-render');
const dir = useDir();
const SET = { left: 11, top: 22, right: 33, bottom: 44 };

describe('Patch margin out-of-range index is guarded', () => {
  it(`${AC[3]} margins 11, 22, 33, 44 on an 80 × 80 image pass the check, and 999 on any one side is refused with ui.nine_patch_margins`, () => {
    const b = bench(dir(), [WIDE]);
    expectPassed(bin('deep-canvas-render'), b.store, patchDoc('guard', b.assets[0]!, { margins: SET }), 'margins 11, 22, 33, 44');
    for (const side of ['left', 'top', 'right', 'bottom'] as Side[]) {
      expectRefused(bin('deep-canvas-render'), b.store, patchDoc('guard', b.assets[0]!, { margins: { ...SET, [side]: 999 } }), `margins 11, 22, 33, 44 with ${side} 999`);
    }
  });
});
