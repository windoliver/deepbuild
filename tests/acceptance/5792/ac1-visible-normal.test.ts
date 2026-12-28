import { describe, it } from 'vitest';
import { AC1, TIMEOUT, drawFixture, none, normalProblems, requireGpu, useBins, useDir } from './helpers.ts';

const bins = useBins(['deep-gpu']);
const dir = useDir();

describe(`${AC1} the normal target holds the visible face's normal`, () => {
  it(`${AC1} every pixel of a face toward the camera reads its own normal in the normal target, with faces behind it at 85, 87, 89 and 89.5° to the view, at msaa 1 and at the view's MSAA count`, () => {
    requireGpu();
    none(normalProblems(drawFixture(bins.bin('deep-gpu'), dir(), 'normal')), 'the visible face in the normal target');
  }, TIMEOUT);
});
