import { describe, it } from 'vitest';
import { AC, SET, TWIN, afterFault, cleanControl, failsNaming, faulted, needsPlatform, none, useShow, useTemp, type Clean } from './helpers.ts';

const show = useShow([SET]);
const temp = useTemp();
let control: Clean | undefined;
const controlOnce = (): Clean => (control ??= cleanControl('hdr', show.bin(SET), temp()));

describe('the HDR video route: a 3D film\'s layer draw handed to the wide encoder as BT.2020 PQ 10-bit HEVC', () => {
  it(`${AC[1]} the HDR video route's clean three-frame control hands three distinct frames to the wide encoder and its film decodes to three distinct pictures`, () => {
    needsPlatform('hdr');
    none(controlOnce().failures, 'the HDR video route\'s clean control');
  });

  it(`${AC[2]} on the HDR video route a validation error raised on the middle layer draw stops the export at frame 1, with frame 1 never handed to the wide encoder or kept`, () => {
    needsPlatform('hdr');
    none(faulted('hdr', show.bin(SET), temp()), 'the HDR video route with a fault on frame 1');
  });

  it(`${AC[2]} on the HDR video route a planted export that ignores the device's raised errors fails the check, naming frame 1`, () => {
    needsPlatform('hdr');
    failsNaming(faulted('hdr', show.bin(SET), temp(), TWIN), /frame 1/, `the HDR video route under ${TWIN}`);
  });

  it(`${AC[3]} on the HDR video route a clean export after the validation error, in the same run on the same device, matches the clean control`, () => {
    needsPlatform('hdr');
    const c = controlOnce();
    none(c.failures, 'the HDR video route\'s clean control');
    none(afterFault('hdr', show.bin(SET), temp(), c.seen), 'the HDR video route after the fault');
  });
});
