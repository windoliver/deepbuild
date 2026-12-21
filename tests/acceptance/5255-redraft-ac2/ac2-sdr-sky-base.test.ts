import { describe, it } from 'vitest';
import { AC, TIMEOUT, baseShow, none, sdrDifferences, sdrDrawing, sdrHalvesVideo, useBinary, useTemp } from './helpers.ts';

const deepShow = useBinary('deep-show');
const temp = useTemp('5255-redraft-ac2');

describe(`${AC[2]} a scene whose sky is an 8-bit BT.709 video draws as on the merge base`, () => {
  it(`${AC[2]} the bt709 export of the video sky above two rows of glowing boxes has the merge base's frame hashes and ffmpeg-decoded frames`, () => {
    const dir = temp();
    const video = sdrHalvesVideo(dir);
    const base = sdrDrawing(baseShow(), dir, video, 'base');
    const now = sdrDrawing(deepShow(), dir, video, 'current');
    console.info(`the control, bright left half in video frames 0 to 2 and bright right half in 3 to 5, sky luma means in the export: here ${now.sides}; on the merge base ${base.sides}`);
    none(sdrDifferences(now, base), 'the 8-bit sky export against the merge base');
  }, TIMEOUT);
});
