import { describe, it } from 'vitest';
import { AC, blocked } from './helpers.ts';

const WHY = 'a control frame is the upstream renderer\'s own pixels, 854 by 480, from its camera and its look, and no file of this checkout holds one';
const UNBLOCK = 'give the oracle lanes a runner (#136) that puts the pinned control frames beside this suite, then hold each frame\'s inked pixels to our outline of the same case, drawn at 60 u a unit about the frame\'s centre';

describe(`${AC[1]} (Oracle) the upstream brace tests' control frames`, () => {
  it(`${AC[1]} brace_sharpness.npz and braceTip.npz against our braces`, () => {
    blocked(WHY, UNBLOCK);
  });
});

describe(`${AC[3]} (Oracle) the upstream angle tests' control frames`, () => {
  it(`${AC[3]} Angle.npz, three_points_Angle.npz, RightAngle.npz and Elbow.npz against our angle marks`, () => {
    blocked(WHY, UNBLOCK);
  });
});
