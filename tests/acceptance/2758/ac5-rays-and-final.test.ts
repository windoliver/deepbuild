import { describe, expect, it } from 'vitest';
import { BALL, CAM_A, FINAL_FRAME, RAYS_FRAME, SUN, drawing, leftOutFailures, missingReflection, missingShadow, yard } from './fixtures.ts';
import { AC, failsNaming, none, obj, requireMetal, runWithRays, shotsOf, useBin, useDir, type JsonObject, type Shot } from './helpers.ts';

const gpu = useBin('deep-gpu');
const dir = useDir();
const LEFT_OUT = yard({ floor: 'traced', leavesOut: [BALL.id] });
const KEPT = yard({ floor: 'traced', leavesOut: [] });
const receiptOf = (shot: Shot): JsonObject => obj(shot.reply['receipt'], 'the receipt');
function tracedFailures(frame: JsonObject, drawnBy: (receipt: JsonObject, what: string) => void): string[] {
  const out = dir();
  const { left, kept, bare } = shotsOf(out, { left: drawing(out, LEFT_OUT, frame), kept: drawing(out, KEPT, frame), bare: drawing(out, yard({ floor: 'traced', ball: false }), frame) }, (calls) => runWithRays(gpu(), out, calls));
  for (const [name, shot] of Object.entries({ left, kept, bare })) drawnBy(receiptOf(shot), `the frame ${name}`);
  return [...leftOutFailures(left, kept, CAM_A), ...missingShadow(left, bare, kept, CAM_A), ...missingReflection(left, bare, kept, CAM_A)];
}

describe(`${AC[5]} traced light from a ball camera A leaves out`, () => {
  it(`${AC[5]} with rays on, the ball camera A leaves out casts its traced shadow and shows in the mirror floor, and outside the grown silhouette the frame is the one with leaves_out empty byte for byte`, () => {
    requireMetal();
    none(tracedFailures(RAYS_FRAME, (receipt, what) => expect(receipt['light'], `${what}: rays drew it`).toBe('rays')), 'the frame with rays on');
  });

  it(`${AC[5]} in a final at 1,024 samples, the ball camera A leaves out casts its traced shadow and shows in the mirror floor, and outside the grown silhouette the frame is the one with leaves_out empty byte for byte`, () => {
    requireMetal();
    none(tracedFailures(FINAL_FRAME, (receipt, what) => expect(obj(receipt['final'], `${what}: receipt.final`)['samples'], `${what}: its samples`).toBe(1024)), 'the final at 1,024 samples');
  });

  it(`${AC[5]} a planted final that masks the left-out ball out of every path loses the shadow, naming the light`, () => {
    requireMetal();
    const out = dir();
    const { kept } = shotsOf(out, { kept: drawing(out, KEPT, FINAL_FRAME) }, (calls) => runWithRays(gpu(), out, calls));
    const { planted } = shotsOf(out, { planted: drawing(out, LEFT_OUT, FINAL_FRAME) }, (calls) => runWithRays(gpu(), out, calls, 'leaves_out_masks_every_path'));
    failsNaming(leftOutFailures(planted, kept, CAM_A), SUN, 'a final that masks the left-out ball out of every path');
  });
});
