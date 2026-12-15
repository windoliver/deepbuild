import { describe, expect, it } from 'vitest';
import { AC, TIMEOUT, checkFailures, decodeGray16, erode, json, neighbours, plateItem, runTool, type Eroded } from './helpers.ts';

const PLANE = '0.05 * (position.x + position.z) + 15.5';
const PIT = `${PLANE} - 2 * max(sign(position.x + 10), 0) * max(sign(20 - position.x), 0) * max(sign(position.z + 10), 0) * max(sign(20 - position.z), 0)`;
const PARAMS = { fluvial: 'none', thermal: 'none', droplets: 'none', outlets: [[0, 0]] };
const plate = (height: string): Buffer => json(plateItem(height, [310, 310], 10));

function drainageProblems(e: Eroded): string[] {
  const out: string[] = [];
  const { receiver, area } = e.drainage;
  const n = e.nx * e.ny;
  if (receiver.length !== n || area.length !== n) return [`drainage holds ${receiver.length} receivers and ${area.length} areas for ${n} cells`];
  if (Math.abs(area[0]! - 102_400) > 1e-6) out.push(`the outlet [0, 0] drains ${area[0]} m², not 102,400 m²`);
  const donors = new Array<number>(n).fill(0);
  for (let i = 0; i < n; i++) {
    if (i === 0) { if (receiver[0] !== 0) out.push(`the outlet [0, 0] has receiver ${receiver[0]}, not itself`); continue; }
    if (!neighbours(e.nx, e.ny, i).some(({ j }) => j === receiver[i])) out.push(`cell [${i % e.nx}, ${Math.floor(i / e.nx)}]'s receiver ${receiver[i]} isn't one of its eight neighbours`);
    else donors[receiver[i]!] = donors[receiver[i]!]! + area[i]!;
    let k = i, hops = 0;
    while (k !== 0 && hops++ <= n) k = receiver[k]!;
    if (k !== 0) out.push(`cell [${i % e.nx}, ${Math.floor(i / e.nx)}] never drains to the outlet`);
  }
  for (let i = 0; i < n; i++) if (Math.abs(area[i]! - (100 + donors[i]!)) > 1e-6) out.push(`cell [${i % e.nx}, ${Math.floor(i / e.nx)}] drains ${area[i]} m², not its own 100 m² plus its donors' ${donors[i]} m²`);
  return out.slice(0, 10);
}

function flowMaskProblems(e: Eroded): string[] {
  const flow = decodeGray16(e.ran.outputs['flow']!, 'the flow mask');
  if (flow.width !== e.nx || flow.height !== e.ny) return [`the flow mask is ${flow.width} × ${flow.height}, not ${e.nx} × ${e.ny}`];
  const [lo, hi] = e.receipt.area;
  const out: string[] = [];
  const atOutlet = Math.exp(Math.log(lo) + (flow.values[0]! / 65535) * (Math.log(hi) - Math.log(lo)));
  if (Math.abs(atOutlet - 102_400) > 0.001 * 102_400) out.push(`the flow mask reads ${atOutlet} m² at the outlet, not 102,400 m²`);
  for (let i = 0; i < flow.values.length; i++) {
    const want = (65535 * (Math.log(e.drainage.area[i]!) - Math.log(lo))) / (Math.log(hi) - Math.log(lo));
    if (Math.abs(flow.values[i]! - want) > 1) out.push(`the flow mask at [${i % e.nx}, ${Math.floor(i / e.nx)}] is ${flow.values[i]}, not log area ${e.drainage.area[i]} m² scaled to ${want.toFixed(1)}`);
  }
  return out.slice(0, 10);
}

describe(`${AC[2]} drainage after a priority flood`, () => {
  it(`${AC[2]} a 32 × 32 plane at 10 m tilted to its one outlet drains all 1,024 cells there, 102,400 m², each cell its own 100 m² plus its donors'`, async () => {
    const e = await erode(PARAMS, plate(PLANE));
    expect(e.receipt.size, 'the plane is 32 × 32 samples').toEqual([32, 32]);
    expect(drainageProblems(e), 'every cell drains to the outlet by its receivers and holds 100 m² plus its donors').toEqual([]);
    expect(flowMaskProblems(e), "the flow mask is log drainage area scaled to 0..1, 102,400 m² at the outlet").toEqual([]);
    expect(await checkFailures(PARAMS, plate(PLANE), e.ran), "the kind's output checks pass").toEqual([]);
  }, TIMEOUT);

  it(`${AC[2]} with a 3 × 3 pit 2 m deep the outlet still drains all 1,024 cells`, async () => {
    const e = await erode(PARAMS, plate(PIT));
    expect(e.heights[15 * 32 + 15], 'the pit\'s lowest cell [15, 15] keeps its height, 13 m').toBeCloseTo(13, 9);
    expect(drainageProblems(e), 'every cell, the pit\'s too, drains to the outlet').toEqual([]);
    expect(flowMaskProblems(e), 'the flow mask reads 102,400 m² at the outlet').toEqual([]);
    expect(await checkFailures(PARAMS, plate(PIT), e.ran), "the kind's output checks pass").toEqual([]);
  }, TIMEOUT);

  it(`${AC[2]} planted drainage_without_flood leaves the pit undrained and fails naming the pit's lowest cell [15, 15]`, async () => {
    const ran = await runTool(PARAMS, plate(PIT), { plant: 'drainage_without_flood' });
    const failures = await checkFailures(PARAMS, plate(PIT), ran);
    expect(failures.filter((f) => f.includes('[15, 15]')), `an output check fails naming the pit's lowest cell [15, 15]: ${JSON.stringify(failures)}`).not.toEqual([]);
  }, TIMEOUT);
});
