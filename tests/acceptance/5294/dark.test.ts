import { describe, expect, it } from 'vitest';
import { AC, PLANT, canvasInDark, cleanLook, darkFailures, layerInDark, showInDark } from './helpers.ts';

const T = 60 * 60_000;

describe('#5294 status marks drawn in the dark theme', () => {
  it(`${AC.dark}: a document drawn in the dark theme draws each status mark and legend entry in its state's dark value, in the canvas, the 3D status layer and the show`, () => {
    const clean = cleanLook();
    const failures = [canvasInDark(), layerInDark(clean), showInDark()].flatMap((drawn) => darkFailures(drawn, clean));
    expect(failures, 'every status mark and legend entry of each caller against the clean look\'s dark values').toEqual([]);
  }, T);

  it(`${AC.dark}: a planted caller that reads Status::colors in dark (${PLANT}) fails, naming that caller`, () => {
    const clean = cleanLook();
    for (const drawn of [canvasInDark(PLANT), layerInDark(clean, PLANT), showInDark(PLANT)]) {
      expect.soft(drawn.error, `${drawn.caller} draws with ${PLANT}`).toBeUndefined();
      if (drawn.error !== undefined) continue;
      const failures = darkFailures(drawn, clean);
      expect.soft(failures.length, `${drawn.caller} with ${PLANT} fails the dark judge`).toBeGreaterThan(0);
      expect.soft(failures.filter((f) => !f.startsWith(`${drawn.caller}: `)), `every failure of the planted run names ${drawn.caller}`).toEqual([]);
    }
  }, T);
});
