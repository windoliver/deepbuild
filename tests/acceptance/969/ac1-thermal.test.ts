import { describe, expect, it } from 'vitest';
import { AC, TIMEOUT, checkFailures, erode, json, neighbours, plateItem, readEroded, runTool, type Eroded } from './helpers.ts';

const SPIKE = json(plateItem('20 * max(0, 1 - abs(position.x - 0.5) - abs(position.z - 0.5))', [63, 63], 1));
const PARAMS = { fluvial: 'none', thermal: { talus: 35, rate: 0.5, steps: 1_000_000, tolerance: 1e-6 }, droplets: 'none' };
const TAN = Math.tan((35 * Math.PI) / 180);
const INPUT_VOLUME = 20;

const volumeOf = (e: Eroded): number => e.heights.reduce((s, h) => s + h, 0) * e.receipt.spacing ** 2;

function steeperThanTalus(e: Eroded): string[] {
  const out: string[] = [];
  for (let i = 0; i < e.heights.length; i++) for (const { j, d } of neighbours(e.nx, e.ny, i)) {
    const drop = e.heights[i]! - e.heights[j]!;
    if (drop > TAN * d * e.receipt.spacing + 1e-6) out.push(`[${i % e.nx}, ${Math.floor(i / e.nx)}] drops ${drop} m to [${j % e.nx}, ${Math.floor(j / e.nx)}] at ${d} cells`);
  }
  return out.slice(0, 10);
}

describe(`${AC[1]} thermal relaxation of a 20 m spike`, () => {
  it(`${AC[1]} a 64 × 64 grid at 1 m with a 20 m spike relaxes until no sample moves more than 1e-6 m, leaving no drop past tan 35° × distance + 1e-6 m and the volume within 1e-9`, async () => {
    const e = await erode(PARAMS, SPIKE);
    expect(e.receipt.size, 'the spike plate is 64 × 64 samples').toEqual([64, 64]);
    const stage = e.receipt.stages.find((s) => s.stage === 'thermal');
    expect(stage && [stage.stop, stage.max_change <= 1e-6], `the thermal stage stops converged, its last step moving no sample more than 1e-6 m: ${JSON.stringify(e.receipt.stages)}`).toEqual(['converged', true]);
    expect(steeperThanTalus(e), 'no drop between neighbours passes tan 35° × their distance plus 1e-6 m').toEqual([]);
    expect(Math.abs(volumeOf(e) - INPUT_VOLUME), `the volume stays within 1e-9 of the input's 20 m³: ${volumeOf(e)} m³`).toBeLessThanOrEqual(1e-9 * INPUT_VOLUME);
    expect(await checkFailures(PARAMS, SPIKE, e.ran), "the kind's output checks pass").toEqual([]);
  }, TIMEOUT);

  it(`${AC[1]} planted thermal_removes_excess loses volume and an output check fails naming the volume lost`, async () => {
    const ran = await runTool(PARAMS, SPIKE, { plant: 'thermal_removes_excess' });
    const e = readEroded(ran, 'the planted thermal');
    const lost = INPUT_VOLUME - volumeOf(e);
    expect(lost, 'the planted thermal loses volume').toBeGreaterThan(1e-6);
    const failures = await checkFailures(PARAMS, SPIKE, ran);
    const naming = failures.filter((f) => /volume/i.test(f) && (f.match(/\d+(?:\.\d+)?(?:e-?\d+)?/gi) ?? []).some((n) => Math.abs(Number(n) - lost) <= 0.01 * lost));
    expect(naming, `an output check fails naming the ${lost} m³ of volume lost: ${JSON.stringify(failures)}`).not.toEqual([]);
  }, TIMEOUT);
});
