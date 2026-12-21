import { describe, expect, it } from 'vitest';
import { SCALE_METADATA, coverTiff, dataImport } from './fixtures.ts';
import { AC, TIMEOUT, runImport } from './helpers.ts';

describe(`${AC[3]} a GeoTIFF whose values carry a scale`, () => {
  it(`${AC[3]} a scale of 0.1 in its GDAL_METADATA tag is refused, naming the tag 42112 and its scale`, () => {
    const { params, inputs } = dataImport(coverTiff(SCALE_METADATA));
    const refused = runImport(params, inputs).refused;
    expect(refused, 'the GeoTIFF with scale 0.1 is refused').toBeDefined();
    expect(refused, 'the refusal names the tag by its number').toContain('42112');
    expect(refused, 'the refusal names the scale').toMatch(/scale/i);
  }, TIMEOUT);
});
