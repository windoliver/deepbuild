import { describe, expect, it } from 'vitest';
import { HOLE_KM2, OVERLAP_KM2, provinceFiles, type Fault } from './fixtures.ts';
import { AC, TIMEOUT, importShapes, kmSquared, none, plantedFails, shapeImport, shapesOf, topology, type Planted, type Verdict } from './helpers.ts';

const layerWith = (fault: Fault): Buffer => shapesOf(importShapes(shapeImport('geojson', provinceFiles(fault), { key: 'name' })), `the four provinces with ${fault === 'none' ? 'no fault' : `a planted ${fault}`}`);
const within1 = (message: string, km2: number): boolean => kmSquared(message).some((a) => Math.abs(a - km2) <= 0.01 * km2);

function overlapFailures(v: Verdict): string[] {
  if (v.passed) return ['geo.topology passes the layer with an overlap'];
  const named = v.failures.find((m) => m.includes('Alvor') && m.includes('Brenn'));
  if (!named) return [`no failure names both Alvor and Brenn: ${v.failures.join(' | ')}`];
  return [
    ...(/\b1850\b|period 2\b/.test(named) ? [] : [`the overlap's failure names no period 2 (from 1850): ${named}`]),
    ...(within1(named, OVERLAP_KM2) ? [] : [`the overlap's failure names no area within 1% of ${OVERLAP_KM2} km²: ${named}`]),
  ];
}
function holeFailures(v: Verdict): string[] {
  if (v.passed) return ['geo.topology passes the tiles layer with a sliver hole'];
  const named = v.failures.find((m) => within1(m, HOLE_KM2));
  if (!named) return [`no failure names the hole's area within 1% of ${HOLE_KM2} km²: ${v.failures.join(' | ')}`];
  return ['Alvor', 'Brenn'].flatMap((key) => (named.includes(key) ? [] : [`the hole's failure does not name ${key}, a region around it: ${named}`]));
}

describe(`${AC[7]} geo.topology on four provinces over four periods`, () => {
  it(`${AC[7]} passes the clean four-province layer as tiles`, async () => {
    const clean = await topology(layerWith('none'), { tiles: true });
    none(clean.failures, 'geo.topology on the clean layer');
    expect(clean.passed, 'geo.topology passes the clean layer').toBe(true);
  }, TIMEOUT);

  it(`${AC[7]} fails a 0.05 km² overlap between two provinces in period 2, naming both, the period and the area within 1%, and fails a sliver hole in a tiles layer, naming its area and the regions around it; the planted check that samples regions passes the overlap and fails`, async () => {
    const overlap = layerWith('overlap');
    none(overlapFailures(await topology(overlap, { tiles: false })), 'geo.topology on the overlap');
    none(holeFailures(await topology(layerWith('hole'), { tiles: true })), 'geo.topology on the sliver hole');
    const planted: Planted = 'check_samples_regions';
    plantedFails(overlapFailures(await topology(overlap, { tiles: false }, planted)), 'geo.topology passes the layer with an overlap', planted);
  }, TIMEOUT);
});
