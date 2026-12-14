import { describe, it } from 'vitest';
import { AC, SET, TWIN, afterFault, cleanControl, failsNaming, faulted, none, useShow, useTemp, type Clean } from './helpers.ts';

const show = useShow([SET]);
const temp = useTemp();
let control: Clean | undefined;
const controlOnce = (): Clean => (control ??= cleanControl('exr', show.bin(SET), temp()));

describe('the EXR route: a 3D film\'s layer draw written by the EXR writer', () => {
  it(`${AC[1]} the EXR route's clean three-frame control writes three frame files of distinct linear color from the layer draw`, () => {
    none(controlOnce().failures, 'the EXR route\'s clean control');
  });

  it(`${AC[2]} on the EXR route a validation error raised on the middle layer draw stops the export at frame 1, with frame 1 never handed to the writer or kept`, () => {
    none(faulted('exr', show.bin(SET), temp()), 'the EXR route with a fault on frame 1');
  });

  it(`${AC[2]} on the EXR route a planted export that ignores the device's raised errors fails the check, naming frame 1`, () => {
    failsNaming(faulted('exr', show.bin(SET), temp(), TWIN), /frame 1/, `the EXR route under ${TWIN}`);
  });

  it(`${AC[3]} on the EXR route a clean export after the validation error, in the same run on the same device, matches the clean control`, () => {
    const c = controlOnce();
    none(c.failures, 'the EXR route\'s clean control');
    none(afterFault('exr', show.bin(SET), temp(), c.seen), 'the EXR route after the fault');
  });
});
