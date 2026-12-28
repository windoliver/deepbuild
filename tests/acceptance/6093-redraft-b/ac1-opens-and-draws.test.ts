import { describe, expect, it } from 'vitest';
import { AC, castle, drawAt, onlyCamera, opensAndDrawsFailures, requireGpu, startMiddleEnd, storybookCastle, useGpuBin, useOut } from './helpers.ts';

const gpu = useGpuBin();
const out = useOut();
const reasonsOf = (failures: string[]): string[] =>
  failures.map((f) => (f.includes('the view refused the document') ? 'refused' : f.includes('the frame is blank') ? 'blank' : f));

describe(`${AC[1]} the storybook castle opens in the 3D view at 1280 × 800 and draws`, () => {
  it(`${AC[1]} packs/examples/storybook-castle.json with its look draws at 1280 × 800 with no item refused, and its frames at 0 s, the middle of its span and its end are each nonblank`, () => {
    requireGpu();
    const ex = storybookCastle();
    const failures = opensAndDrawsFailures(drawAt(gpu.bin(), out(), ex, startMiddleEnd(ex.doc)));
    expect(failures, failures.join('\n')).toEqual([]);
  }, 3_600_000);

  it(`${AC[1]} planted twins: the castle passes the same reading with its lights_over_budget notice, while the castle with only its camera and no packs listed reads blank, and the castle with only its camera and its pack still listed, which document.validate refuses whole, reads refused`, () => {
    requireGpu();
    const right = castle();
    const times = startMiddleEnd(right.doc);
    expect(opensAndDrawsFailures(drawAt(gpu.bin(), out(), right, times)), 'the castle reads as opened and drawn').toEqual([]);
    const blank = opensAndDrawsFailures(drawAt(gpu.bin(), out(), onlyCamera(right, false), times));
    expect(reasonsOf(blank), `the camera-only twin with no packs listed reads blank, and only blank, at all three times: ${blank.join('\n')}`).toEqual(['blank', 'blank', 'blank']);
    const refused = opensAndDrawsFailures(drawAt(gpu.bin(), out(), onlyCamera(right, true), times));
    expect(reasonsOf(refused), `the camera-only twin with its pack still listed reads refused, and only refused, at all three times: ${refused.join('\n')}`).toEqual(['refused', 'refused', 'refused']);
  }, 3_600_000);
});
