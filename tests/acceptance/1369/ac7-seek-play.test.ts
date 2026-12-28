import { describe, expect, it } from 'vitest';
import { prebuild, useTemp } from '../900/helpers.ts';
import { ORBIT_S, orbitDoc } from './fixtures.ts';
import { AC, FLICKS, TIMEOUT, angleOf, marksIn3d, none, points, show, type JsonObject, type JsonValue } from './helpers.ts';

prebuild();
const temp = useTemp();
const TIMES = Array.from({ length: 20 }, (_, k) => ((k + 1) * ORBIT_S * FLICKS) / 20);
const SEEK_ORDER = [...TIMES].reverse();
const ITEMS = ['bar', 'ground', 'arrow', 'loc'];

interface Evaluated { bar: JsonValue; ground: JsonValue; arrow: number; footprint: JsonValue }
function evaluated(rows: Record<string, JsonObject>): Evaluated {
  const bar = rows['bar']!;
  expect((bar['bar'] ?? null) !== null || (bar['refused'] ?? null) !== null, `the scale bar draws or is refused: ${show(bar)}`).toBe(true);
  return { bar: { bar: bar['bar'] ?? null, refused: bar['refused'] ?? null }, ground: points(rows['ground']!['ends'], 'ground.ends'), arrow: angleOf(rows['arrow']!, 'arrow'), footprint: points(rows['loc']!['footprint'], 'loc.footprint') };
}

describe(`${AC[7]} the furniture is a pure function of t over an orbit`, () => {
  it(`${AC[7]} over the 10 s orbit at 20 sampled times, bar, arrow, ground bar and footprint equal their evaluated values on seek and on play`, () => {
    const sought = marksIn3d(temp(), orbitDoc(), ITEMS, SEEK_ORDER.map((t) => ({ t }))).map(evaluated).reverse();
    const played = marksIn3d(temp(), orbitDoc(), ITEMS, TIMES.map((t) => ({ t, play: true }))).map(evaluated);
    expect(new Set(sought.map((e) => e.arrow.toFixed(3))).size, `the arrow turns with the orbit: ${sought.map((e) => e.arrow).join(', ')}`).toBeGreaterThanOrEqual(10);
    none(TIMES.flatMap((t, k) => (['bar', 'ground', 'arrow', 'footprint'] as const).flatMap((field) =>
      JSON.stringify(sought[k]![field]) === JSON.stringify(played[k]![field]) ? [] : [`at ${t / FLICKS} s the ${field} sought is ${show(sought[k]![field], 300)}, played ${show(played[k]![field], 300)}`])), 'seek against play');
  }, TIMEOUT);
});
