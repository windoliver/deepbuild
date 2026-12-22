import { describe, expect, it } from 'vitest';
import { bytesOf } from './fixtures.ts';
import {
  AC, RGB, TIMEOUT, arr, estimateOf, floatsOf, num, runGpu, samplesOf, answered, shown, useDir, useGpu, writeAsset, type JsonObject, type Planted,
} from './helpers.ts';
import { DIMS, DIR, ORIGIN, SIGMA, SIZE, lumpGrid } from './lump.ts';
import { hullOf, seeded, stratifiedTransmittance, trilinear } from './reference.ts';

const gpu = useGpu();
const dir = useDir();
const GRID = lumpGrid();
const TRACKED = 4_000_000;
const COMPARED = 100_000_000;
const PROBES = 1_000_000;

function ask(calls: JsonObject[], planted?: Planted): { replies: JsonObject[]; out: string } {
  const out = dir(); const grid = writeAsset(out, bytesOf(GRID)); const third = SIGMA / 2;
  const medium = { sigma_a: [third, third, third], sigma_s: [third, third, third], density: 1, phase: 'isotropic', g: 0 };
  const volume = { kind: 'smoke', grid: grid.sha, dims: DIMS, dtype: 'f32', size: SIZE, medium, majorant: 'trilinear' };
  return { out, replies: runGpu(gpu(), out, calls.map((c) => ({ call: 'medium', volume, assets: { [grid.sha]: grid.path }, seed: 22, ...c })), planted) };
}
const TRACK: JsonObject = { mode: 'transmittance', origin: ORIGIN, dir: DIR, samples: TRACKED };

describe(`${AC[2]} a heterogeneous grid under its trilinear majorant`, () => {
  it(`${AC[2]} the tracked transmittance is under 0.5% from a stratified comparator of 1e8 samples`, () => {
    const { mean, se } = estimateOf(samplesOf(ask([TRACK]).replies[0]!, TRACKED, 'the grid'), 'the grid');
    const { transmittance, tau } = stratifiedTransmittance(GRID, SIZE, SIGMA, ORIGIN, DIR, COMPARED);
    RGB.forEach((name, c) => {
      const said = `${name}: ${mean[c]} ± ${se[c]} over ${TRACKED} samples against ${transmittance} (τ ${tau}) over ${COMPARED}`;
      console.log(`${AC[2]} ${said}`);
      expect(se[c], `${said}: a tracked mean carries a standard error`).toBeGreaterThan(0);
      expect(Math.abs(mean[c]! / transmittance - 1), said).toBeLessThan(0.005);
    });
  }, TIMEOUT);

  it(`${AC[2]} every cell's majorant is its 3 × 3 × 3 neighborhood's maximum rounded outward, and none of 1e6 probes exceeds it`, () => {
    const { replies, out } = ask([{ mode: 'probe', probes: PROBES }]); const reply = answered(replies[0]!, 'the probes');
    expect([reply['probes'], reply['exceeded']], 'the program probed 1e6 points and none exceeded its majorant').toEqual([PROBES, 0]);
    const [nx, ny, nz] = DIMS; const bounds = floatsOf(out, reply['majorants'], nx * ny * nz, 'the majorants'); const wrong: string[] = [];
    for (let k = 0; k < nz; k++) for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
      const hull = hullOf(GRID, i, j, k) * SIGMA; const got = bounds[(k * ny + j) * nx + i]!;
      if (!(got >= hull && got <= hull * (1 + 1e-5))) wrong.push(`cell [${i}, ${j}, ${k}]: ${got} for a hull of ${hull}`);
    }
    expect(wrong.slice(0, 20), 'cells whose majorant is not the hull rounded outward').toEqual([]);
    const next = seeded(23); let exceeded = 0;
    for (let n = 0; n < PROBES; n++) {
      const [u, v, w] = [next(), next(), next()]; const cell = (Math.floor(w * nz) * ny + Math.floor(v * ny)) * nx + Math.floor(u * nx);
      if (trilinear(GRID, u, v, w) * SIGMA > bounds[cell]!) exceeded += 1;
    }
    expect(exceeded, `of ${PROBES} probes of our own, those past their cell's majorant`).toBe(0);
  }, TIMEOUT);

  it(`${AC[2]} planted majorant_half_height fails the probes and the tracking, naming the cell, and never clamps to a mean`, () => {
    const { replies } = ask([{ mode: 'probe', probes: PROBES }, TRACK], 'majorant_half_height');
    replies.forEach((reply, n) => {
      const what = n ? 'the tracking under a half-height majorant' : 'the probes under a half-height majorant';
      expect(reply['code'], `${what} fails: ${shown(reply)}`).toBe('majorant_exceeded');
      expect(reply['mean'], `${what} gives no mean`).toBeUndefined();
      const cell = arr(reply['cell'], `${what}: cell`).map((x) => num(x, `${what}: a cell index`));
      expect(cell.length === 3 && cell.every((x, a) => Number.isInteger(x) && x >= 0 && x < DIMS[a]!), `${what} names a cell of the grid: ${shown(cell)}`).toBe(true);
      const hull = hullOf(GRID, cell[0]!, cell[1]!, cell[2]!) * SIGMA; const sampled = num(reply['sampled'], `${what}: sampled`); const majorant = num(reply['majorant'], `${what}: majorant`);
      expect(Math.abs(majorant / (hull / 2) - 1), `${what}: cell ${shown(cell)}'s majorant ${majorant} is half its hull ${hull}`).toBeLessThan(1e-4);
      expect(sampled, `${what}: the sampled extinction passes the majorant`).toBeGreaterThan(majorant);
      expect(sampled, `${what}: the sampled extinction is one the cell holds`).toBeLessThanOrEqual(hull * (1 + 1e-5));
    });
  }, TIMEOUT);
});
