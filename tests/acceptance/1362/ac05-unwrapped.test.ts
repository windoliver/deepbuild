import { describe, expect, it } from 'vitest';
import { COIL, coiled } from './fixtures.ts';
import { AC, TIMEOUT, importGeojson, refusalOf } from './helpers.ts';
import type { LonLat } from './shapes.ts';

function unwrappedSpan(ring: LonLat[]): number {
  let lon = ring[0]![0];
  let west = lon, east = lon;
  ring.forEach((p, i) => {
    const q = ring[(i + 1) % ring.length]!;
    let step = q[0] - p[0];
    if (step > 180) step -= 360;
    if (step < -180) step += 360;
    lon += step;
    west = Math.min(west, lon);
    east = Math.max(east, lon);
  });
  return east - west;
}

describe(`${AC[5]} a ring spanning more than 360° unwrapped is refused`, () => {
  it(`${AC[5]} the ring Coil, which spans 430° of longitude unwrapped, is refused, naming Coil`, () => {
    expect(unwrappedSpan(COIL), 'Coil\'s span of longitude, each edge taken the short way').toBe(430);
    const refusal = refusalOf(importGeojson(coiled(), 'name'), 'the file with the ring Coil');
    expect(refusal, 'the refusal names the feature Coil').toContain('Coil');
  }, TIMEOUT);
});
