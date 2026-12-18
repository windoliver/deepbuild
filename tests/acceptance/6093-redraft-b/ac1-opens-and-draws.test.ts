import { describe, expect, it } from 'vitest';
import { AC, castle, drawAt, onlyCamera, opensAndDrawsFailures, requireGpu, startMiddleEnd, storybookCastle, useGpuBin, useOut } from './helpers.ts';

const gpu = useGpuBin();
const out = useOut();

describe(`${AC[1]} the storybook castle opens in the 3D view at 1280 × 800 and draws`, () => {
  it(`${AC[1]} packs/examples/storybook-castle.json with its look draws at 1280 × 800 with no item refused, and its frames at 0 s, the middle of its span and its end are each nonblank`, () => {
    requireGpu();
    const ex = storybookCastle();
    const failures = opensAndDrawsFailures(drawAt(gpu.bin(), out(), ex, startMiddleEnd(ex.doc)));
    expect(failures, failures.join('\n')).toEqual([]);
  }, 3_600_000);

  it(`${AC[1]} planted twins: the castle passes the same reading with its lights_over_budget notice, while the castle with only its camera reads blank and the castle with only its camera and an item of an unknown kind reads refused`, () => {
    requireGpu();
    const right = castle();
    const times = startMiddleEnd(right.doc);
    expect(opensAndDrawsFailures(drawAt(gpu.bin(), out(), right, times)), 'the castle reads as opened and drawn').toEqual([]);
    const blank = opensAndDrawsFailures(drawAt(gpu.bin(), out(), onlyCamera(right), times));
    expect(blank.filter((f) => f.includes('blank')).length, `the camera-only twin reads blank at all three times: ${blank.join('\n')}`).toBe(3);
    const unknown = onlyCamera(right, { moat_dragon: { id: 'moat_dragon', kind: 'moat.dragon@1', name: 'Moat dragon', order: 'z0', params: {} } });
    const refused = opensAndDrawsFailures(drawAt(gpu.bin(), out(), unknown, times));
    expect(refused.filter((f) => f.includes('refused')).length, `the unknown-kind twin reads refused at all three times: ${refused.join('\n')}`).toBe(3);
  }, 3_600_000);
});
