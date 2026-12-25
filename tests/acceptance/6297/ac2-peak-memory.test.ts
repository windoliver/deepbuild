import { describe, expect, it } from 'vitest';
import { TIMEOUT, prebuild, useTemp } from '../535/helpers.ts';
import { AC, exportLast, type Export, type Status } from './helpers.ts';
import { LONG_S } from './traffic.ts';

prebuild(['full']);
const temp = useTemp();
const LIMIT = 2_000_000_000;
const FRAMES = 60;

function judge({ resident, footprint }: Export): Status {
  if (resident >= LIMIT) return 'FAIL';
  return footprint < LIMIT ? 'PASS' : 'INCONCLUSIVE';
}

describe(`${AC[2]} the long piece's export fits in memory`, () => {
  it(`${AC[2]} exporting the ${LONG_S} s piece peaks under 2 GB`, () => {
    const exported = exportLast(FRAMES, LONG_S, temp);
    const told = `${FRAMES} frames of the ${LONG_S} s piece peak at ${(exported.resident / 1e9).toFixed(2)} GB resident, ${(exported.footprint / 1e9).toFixed(2)} GB footprint`;
    console.log(`${AC[2]} ${told}`);
    expect(judge(exported), told).toBe('PASS');
  }, TIMEOUT);
});
