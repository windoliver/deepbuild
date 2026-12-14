import { describe, it } from 'vitest';
import { AC, SET, TWIN, afterFault, cleanControl, failsNaming, faulted, needsPlatform, none, useShow, useTemp, type Clean } from './helpers.ts';

const show = useShow([SET]);
const temp = useTemp();
let control: Clean | undefined;
const controlOnce = (): Clean => (control ??= cleanControl('direct', show.bin(SET), temp()));

describe('the direct video route: a 1280 × 720 3D film drawn as a bare texture and handed to a surface encode tool', () => {
  it(`${AC[1]} the direct video route's clean three-frame control hands three distinct bare-texture frames to the encoder and writes them`, () => {
    needsPlatform('direct');
    none(controlOnce().failures, 'the direct video route\'s clean control');
  });

  it(`${AC[2]} on the direct video route a validation error raised on the middle bare-texture draw stops the export at frame 1, with frame 1 never handed to the encoder or kept`, () => {
    needsPlatform('direct');
    none(faulted('direct', show.bin(SET), temp()), 'the direct video route with a fault on frame 1');
  });

  it(`${AC[2]} on the direct video route a planted export that ignores the device's raised errors fails the check, naming frame 1`, () => {
    needsPlatform('direct');
    failsNaming(faulted('direct', show.bin(SET), temp(), TWIN), /frame 1/, `the direct video route under ${TWIN}`);
  });

  it(`${AC[3]} on the direct video route a clean export after the validation error, in the same run on the same device, matches the clean control`, () => {
    needsPlatform('direct');
    const c = controlOnce();
    none(c.failures, 'the direct video route\'s clean control');
    none(afterFault('direct', show.bin(SET), temp(), c.seen), 'the direct video route after the fault');
  });
});
