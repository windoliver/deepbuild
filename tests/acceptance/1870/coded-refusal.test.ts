import { describe, expect, it } from 'vitest';
import { BIG_BOX, codedRefusalProblem, ID, MIN, present, renderBack, requireMac, runShow, scenario, useDir, useShow } from './helpers.ts';

const bin = useShow();
const dir = useDir();

describe(`AC1 ${ID.coded} a lightless one-box document whose box size is "big" renders back not_presented, out_of_range at items/box/params/size`, () => {
  it('AC1 render_back of the revision answers not_presented with an out_of_range issue at items/box/params/size', () => {
    requireMac();
    const [shown, back] = runShow(bin(), scenario(dir(), [present(BIG_BOX), renderBack()]), 'big box, render_back');
    expect(codedRefusalProblem(back!), `render_back of rev 1, after deep_show answered outcome ${String(shown!['outcome'])}`).toBeNull();
  }, 30 * MIN);
});
