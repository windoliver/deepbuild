import { describe, it } from 'vitest';
import { AC, KEEPS_FRAMES, SET, TIMEOUT, drawsDifferently, failsNaming, none, useShow, useTemp } from './helpers.ts';

const show = useShow([SET]);
const temp = useTemp();

describe('an export one of whose frames draws differently the second time, with no failed command buffer', () => {
  it.each(['first', 'second'] as const)(`${AC[3]} it stops with export.fidelity naming the frame, how many pixels differ, the box that holds them and that a third draw agrees with the %s, and writes no file`, (third) => {
    none(drawsDifferently(third, show.bin(SET), temp()), `a third draw that agrees with the ${third}`);
  }, TIMEOUT);

  it(`${AC[3]} a planted check that compares with the first draw's kept picture and draws nothing again delivers the film, and fails the check naming the frame`, () => {
    failsNaming(drawsDifferently('first', show.bin(SET), temp(), KEEPS_FRAMES), /answers exported .*not export\.fidelity naming frame 1:/, KEEPS_FRAMES);
  }, TIMEOUT);
});
