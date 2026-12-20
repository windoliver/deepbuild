import { describe, expect, it } from 'vitest';
import { prebuild, useTemp } from '../900/helpers.ts';
import { trueNorthLean } from './closed-forms.ts';
import { ARROW_LONS, HEADING, NORTH_ALBERS, albersNorthDoc } from './fixtures.ts';
import { AC, TIMEOUT, angleOf, marksIn3d, none, plantedFails, type JsonObject } from './helpers.ts';

prebuild();
const temp = useTemp();
const WITHIN = 0.01;
const IDS = ARROW_LONS.flatMap((lon) => [`arrow-${lon}`, `grid-${lon}`]);
const want = (id: string): number => (id.startsWith('arrow-') ? trueNorthLean(NORTH_ALBERS, Number(id.slice(6))) : 0);
const wrap = (a: number): number => ((((a + 180) % 360) + 360) % 360) - 180;

function angles(heading: number, planted?: string): Record<string, number> {
  const [rows] = marksIn3d(temp(), albersNorthDoc(heading), IDS, [{ t: 0 }], planted);
  return Object.fromEntries(IDS.map((id) => [id, angleOf(rows![id] as JsonObject, id)]));
}
const unturned = (got: Record<string, number>): string[] =>
  IDS.filter((id) => Math.abs(wrap(got[id]! - want(id))) > WITHIN).map((id) => `${id} reads ${got[id]}°, want ${want(id).toFixed(3)}°`);

describe(`${AC[4]} north arrows take their angle from the projection and the camera`, () => {
  it(`${AC[4]} Albers 25° and 47° about 105°E: a true arrow leans 5.770° toward the central meridian at 115°E and 95°E and 0° at 105°E, a grid arrow 0° at all three`, () => {
    expect(want('arrow-115'), 'the closed form: n × 10°, leaning left').toBeCloseTo(-5.770, 3);
    expect(want('arrow-95'), 'the closed form: n × 10°, leaning right').toBeCloseTo(5.770, 3);
    none(unturned(angles(0)), 'the six arrows under a heading of 0°');
  }, TIMEOUT);

  it(`${AC[4]} a camera heading of 30° turns both the true and the grid arrows by 30°`, () => {
    const at0 = angles(0);
    const at30 = angles(HEADING);
    const turns = IDS.map((id) => wrap(at30[id]! - at0[id]!));
    none(IDS.flatMap((id, k) => (Math.abs(Math.abs(turns[k]!) - HEADING) > WITHIN ? [`${id} turns by ${turns[k]}°, not 30°`] : [])), 'each arrow turned by the heading');
    none(IDS.flatMap((id, k) => (Math.abs(turns[k]! - turns[0]!) > WITHIN ? [`${id} turns by ${turns[k]}°, arrow-115 by ${turns[0]}°`] : [])), 'all six arrows turned the same way');
  }, TIMEOUT);

  it(`${AC[4]} the planted typed rotation fails, naming arrow-115`, () => {
    plantedFails(unturned(angles(0, 'north_typed_angle')), 'arrow-115', 'north_typed_angle');
  }, TIMEOUT);
});
