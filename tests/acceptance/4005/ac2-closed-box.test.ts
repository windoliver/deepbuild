import { describe, it } from 'vitest';
import { AC, TIMEOUT, boxFluxFailures, none, useDir, useGpu } from './helpers.ts';

const gpu = useGpu();
const dir = useDir();

describe(`${AC[2]} caustic light is counted once`, () => {
  it(`${AC[2]} flux over the six inner faces of a closed black box around the glass sphere and its lamp stays within 1.01 × the lamp power`, () => {
    none(boxFluxFailures(gpu(), dir()), 'the closed box with caustics');
  }, TIMEOUT);
});
