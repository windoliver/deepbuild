import { beforeAll, describe, expect, it } from 'vitest';
import {
  CONSTRAINTS, PLATE_DENSITY_UV_PER_M, PLATE_PINS, TOOLS, attribute, brief, facesOf, glbOf, keptNothing, layout, namesNear, openWorld, plant, plantAlone, plate, proof, runJob, storedMesh, writeInput,
  type Unwrapped, type World,
} from './helpers.ts';

const RESOLUTION = 1024;
const PARAMS = { uv: 'uv1', texel_density: PLATE_DENSITY_UV_PER_M * RESOLUTION, padding: 4, resolution: RESOLUTION, pins: PLATE_PINS };

function pinDistances(u: Unwrapped): { vertex: number; pin: [number, number]; distance: number }[] {
  return PLATE_PINS.map((p) => {
    let distance = -Infinity;
    for (const f of facesOf(u)) {
      const source = attribute(u, f, '_SOURCE');
      const uv1 = attribute(u, f, 'TEXCOORD_1');
      source.forEach(([s], c) => { if (s === p.vertex) distance = Math.max(distance, Math.hypot(uv1[c]![0]! - p.uv[0], uv1[c]![1]! - p.uv[1])); });
    }
    return { vertex: p.vertex, pin: p.uv, distance };
  });
}
function otherFaults(u: Unwrapped): string[] {
  const l = layout(u, RESOLUTION);
  const want = PARAMS.texel_density;
  return [
    ...l.flipped.map((f) => `face ${f} is flipped`),
    ...l.outside.map((f) => `face ${f} lies outside the unit square`),
    ...(l.charts.length === 1 ? [] : [`the plate is in ${l.charts.length} charts`]),
    ...l.densities.filter((d) => Math.abs(d - want) > 0.1 * want).map((d) => `a chart's density is ${d} px/m, not ${want}`),
  ];
}

describe('AC1 #1780.809ebc1e A 2 × 1 m plate of 8 × 4 quads with its four corner vertices pinned unwraps with pin_error under 1e-6 and passes the other checks; a stub that ignores the pins fails pin_error naming the first vertex, its pin and the distance', () => {
  let w: World;
  let path: string;
  beforeAll(async () => {
    w = await openWorld(['unwrap']);
    path = writeInput(w, 'plate', glbOf(plate()));
  }, 600_000);

  it('AC1 #1780.809ebc1e the plate unwrapped at 1,024 px with its corners pinned is done, reads pin_error under 1e-6, and every vertex split from a pinned one lies on its pin', async () => {
    const ran = await runJob(w, 'unwrap', TOOLS.unwrap, PARAMS, path);
    expect(ran.status, brief(ran)).toBe('done');
    expect(typeof ran.receipt.pin_error, `the reply's receipt reads no pin_error: ${brief(ran)}`).toBe('number');
    expect(ran.receipt.pin_error).toBeLessThan(1e-6);
    const out = await storedMesh(w, ran);
    const distances = pinDistances(out);
    proof('ac1-plate.json', { outputs: ran.outputs, receipt: ran.receipt, distances });
    for (const d of distances) {
      expect(d.distance, `vertex ${d.vertex} has no output vertex split from it`).toBeGreaterThanOrEqual(0);
      expect(d.distance, `vertex ${d.vertex}'s uv1 lies ${d.distance} from its pin (${d.pin.join(', ')})`).toBeLessThan(1e-6);
    }
    expect(otherFaults(out)).toEqual([]);
  }, 600_000);

  it('AC1 #1780.809ebc1e the planted ignores-pins unwrap passes the layout checks and fails unwrap.constraints naming the first vertex off its pin, the pin and the distance, keeping nothing', async () => {
    const tool = await plant(w, 'unwrap', 'ignores-pins');
    const alone = plantAlone(w, tool, { ...PARAMS, rotate_charts: true, by_material: false }, glbOf(plate()));
    const distances = pinDistances(alone);
    const first = distances.find((d) => d.distance > 1e-6);
    expect(first, `the planted tool run on its own leaves every pin held: ${JSON.stringify(distances)}`).toBeDefined();
    expect(otherFaults(alone), 'the planted layout, measured here').toEqual([]);
    const ran = await runJob(w, 'unwrap', tool, PARAMS, path);
    proof('ac1-planted-ignores-pins.json', { reply: ran.outcome.value, distances });
    expect(ran.status, brief(ran)).toBe('failed');
    expect(ran.check, brief(ran)).toBe(CONSTRAINTS);
    expect(ran.reason).toMatch(new RegExp(`vertex ${first!.vertex}(?!\\d)`));
    expect(ran.reason).toContain(`(${first!.pin[0]}, ${first!.pin[1]})`);
    expect(namesNear(ran.reason, first!.distance, Math.max(1e-6, 0.005 * first!.distance)), `the reason names no distance near ${first!.distance}: ${ran.reason}`).toBe(true);
    expect(ran.receipt.pin_error, 'the failed reply\'s pin_error, the largest distance').toBeCloseTo(Math.max(...distances.map((d) => d.distance)), 5);
    expect(await keptNothing(w, ran)).toEqual([]);
  }, 600_000);
});
