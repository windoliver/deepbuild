import { describe, expect, it } from 'vitest';
import { AC, OCCT, TIMEOUT, USD, hubOf, ok, proof } from './helpers.ts';
import { fixtureRuns, installReal, pins } from './real.ts';

const PLATE = 'usd-brep plate with a hole';

function plateFromDimensions(d: { width: number; depth: number; thickness: number; hole_diameter: number }): { volume: number; area: number } {
  const mm3 = 1e-9;
  const mm2 = 1e-6;
  const r = d.hole_diameter / 2;
  const top = d.width * d.depth - Math.PI * r * r;
  return {
    volume: top * d.thickness * mm3,
    area: (2 * top + 2 * (d.width + d.depth) * d.thickness + 2 * Math.PI * r * d.thickness) * mm2,
  };
}

describe(`${AC[7]} usd-brep's plate with a hole reports exact.area and exact.volume within exact.accuracy of the values computed from its dimensions, through each tool`, () => {
  for (const tool of [OCCT, USD]) {
    it(`${AC[7]} the plate with a hole through ${tool}: exact.volume and exact.area within exact.accuracy of width × depth × thickness less the hole, and its faces' areas`, async () => {
      const dims = pins()[PLATE]?.dimensions_mm;
      ok(dims ? '' : `BLOCKED: the plate's dimensions aren't pinned in tests/acceptance/470/fixtures/pins.json; ask: the width, depth, thickness and hole diameter of usd-brep's plate at its pinned commit; this is not a pass`, 'the plate is measured');
      const want = plateFromDimensions(dims);
      const w = await hubOf(`plate-${tool}`);
      await installReal(w, tool);
      const [{ m }] = await fixtureRuns(w, tool, [PLATE]);
      proof(`ac7-${tool}.json`, { want, parts: m!.parts });
      expect(m!.parts.length).toBe(1);
      const e = m!.parts[0]!.exact;
      const acc = Number(e.accuracy);
      expect(acc, 'exact.accuracy is 1e-6 or finer').toBeLessThanOrEqual(1e-6);
      expect(Math.abs(Number(e.volume) - want.volume), `exact.volume ${e.volume} against ${want.volume}`).toBeLessThanOrEqual(acc * want.volume);
      expect(Math.abs(Number(e.area) - want.area), `exact.area ${e.area} against ${want.area}`).toBeLessThanOrEqual(acc * want.area);
    }, TIMEOUT);
  }

  it(`${AC[7]} a plate whose hole is read as a 32-gon, as a coarse mesh would measure it, is off by more than 1e-6 of the true area`, () => {
    const d = { width: 60, depth: 40, thickness: 5, hole_diameter: 10 };
    const want = plateFromDimensions(d);
    const r = d.hole_diameter / 2;
    const n = 32;
    const polygon = (n / 2) * r * r * Math.sin((2 * Math.PI) / n);
    const top = d.width * d.depth - polygon;
    const wall = n * 2 * r * Math.sin(Math.PI / n) * d.thickness;
    const coarseArea = (2 * top + 2 * (d.width + d.depth) * d.thickness + wall) * 1e-6;
    expect(Math.abs(coarseArea - want.area)).toBeGreaterThan(1e-6 * want.area);
  });
});
