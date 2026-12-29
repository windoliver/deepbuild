import { describe, it } from 'vitest';
import { TIMEOUT, none, usePadPiece } from './helpers.ts';

const failuresOnThePad = usePadPiece();

describe('AC10 #541.8f9bf5db the web player reads a standard pad through the web row of the pad mapping table', () => {
  it('AC10 #541.8f9bf5db fourteen presses 10 steps apart write their own actions in order, up on the left stick is (0, 64), down on the right stick is (0, -64) and a full r2 is 32,767', async () => {
    none(await failuresOnThePad(), 'the web backend on the fixture pad');
  }, TIMEOUT);
});
