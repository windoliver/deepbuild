import { describe, expect, it } from 'vitest';
import { pngRgb } from '../1486/helpers.ts';
import { AC, changeProbe, checker, gammaProblems, gradient, levels, linearLightProblems, pictureList, scratchUnder, withGama } from './helpers.ts';

const SIDE = 64;

function gamaPair() {
  const png = pngRgb(SIDE, SIDE, gradient(SIDE, SIDE));
  return pictureList('gama', [png, withGama(png, 1.0)]);
}

function blackAndWhite() {
  return pictureList('checker', [pngRgb(SIDE, SIDE, checker(SIDE, SIDE))]);
}

function rowsOrBlocked(rows: ReturnType<typeof levels>, what: string) {
  if (typeof rows === 'string') expect.fail(`BLOCKED: ${what}: ${rows}`);
  return rows;
}

describe(`${AC[2]} a decoder that applies PNG gAMA, or a reduction that skips linear light, fails the checks #423 and #1486 make of deep-images`, () => {
  it(`${AC[2]} the shipped decoder makes a PNG tagged gAMA 1.0 into the same levels as the PNG untagged, and a black and white checker reduces to the sRGB code of their mean in linear light at every level`, () => {
    const probe = changeProbe();
    const gama = rowsOrBlocked(levels(probe, gamaPair(), scratchUnder('gama-shipped')), 'the gAMA pair');
    const plain = rowsOrBlocked(levels(probe, blackAndWhite(), scratchUnder('checker-shipped')), 'the checker');
    expect(gama.length, 'both PNGs have levels 0 to 6').toBe(14);
    expect(plain.length, 'the checker has levels 0 to 6').toBe(7);
    expect([...gammaProblems(gama), ...linearLightProblems(plain)]).toEqual([]);
  }, 3_600_000);

  it(`${AC[2]} planted applies_image_gamma: deep-images's decoder applies the PNG's gAMA, and the gAMA check fails naming gAMA applied`, () => {
    const rows = rowsOrBlocked(levels(changeProbe(), gamaPair(), scratchUnder('gama-planted'), 'applies_image_gamma'), 'planted applies_image_gamma');
    const problems = gammaProblems(rows);
    console.log(`${AC[2]} planted applies_image_gamma:\n  ${problems.join('\n  ')}`);
    expect(problems.length, 'the planted decoder fails the gAMA check').toBeGreaterThan(0);
    expect(problems.join('\n')).toMatch(/gAMA applied/);
  }, 3_600_000);

  it(`${AC[2]} planted skips_linear_light: deep-images reduces sRGB codes as they are stored, and the linear-light check fails naming linear light skipped`, () => {
    const rows = rowsOrBlocked(levels(changeProbe(), blackAndWhite(), scratchUnder('checker-planted'), 'skips_linear_light'), 'planted skips_linear_light');
    const problems = linearLightProblems(rows);
    console.log(`${AC[2]} planted skips_linear_light:\n  ${problems.join('\n  ')}`);
    expect(problems.length, 'the planted reduction fails the linear-light check').toBeGreaterThan(0);
    expect(problems.join('\n')).toMatch(/linear light skipped/);
  }, 3_600_000);
});
