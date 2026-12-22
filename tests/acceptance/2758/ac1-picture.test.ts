import { describe, it } from 'vitest';
import { BALL, CAM_A, SUN, drawing, leftOutFailures, missingShadow, yard } from './fixtures.ts';
import { AC, failsNaming, none, requireMetal, runGpu, shotsOf, useBin, useDir } from './helpers.ts';

const gpu = useBin('deep-gpu');
const dir = useDir();
const LEFT_OUT = yard({ leavesOut: [BALL.id] });
const KEPT = yard({ leavesOut: [] });

describe(`${AC[1]} a ball camera A leaves out`, () => {
  it(`${AC[1]} camera A's object-ID pass holds no pixel of the ball it leaves out, and outside the ball's silhouette grown by 2 px its frame is the frame with leaves_out empty byte for byte, the ball's shadow included`, () => {
    requireMetal();
    const out = dir();
    const { left, kept, bare } = shotsOf(out, { left: drawing(out, LEFT_OUT), kept: drawing(out, KEPT), bare: drawing(out, yard({ ball: false })) }, (calls) => runGpu(gpu(), out, calls));
    none([...leftOutFailures(left, kept, CAM_A), ...missingShadow(left, bare, kept, CAM_A)], 'camera A, 1 m from the ball it leaves out');
  });

  it(`${AC[1]} a planted renderer that drops the left-out ball from the shadow maps too differs on the shadow's pixels, naming the light`, () => {
    requireMetal();
    const out = dir();
    const { kept } = shotsOf(out, { kept: drawing(out, KEPT) }, (calls) => runGpu(gpu(), out, calls));
    const { planted } = shotsOf(out, { planted: drawing(out, LEFT_OUT) }, (calls) => runGpu(gpu(), out, calls, 'leaves_out_drops_shadow_casters'));
    failsNaming(leftOutFailures(planted, kept, CAM_A), SUN, 'a renderer that drops the left-out ball from the shadow maps');
  });
});
