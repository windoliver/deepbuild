import { describe, expect, it } from 'vitest';
import {
  AC, CLIFF_SIZE, TIMEOUT, checkerAsset, cliffDoc, finalOf, framesOf, requireMetal, runGpu, texelJudge, useGpu, useOut, view3d, writeJson,
  type Planted, type TexelReading,
} from './helpers.ts';

const gpu = useGpu();
const out = useOut();
const PLANAR_STRETCH = 1 / Math.cos((70 * Math.PI) / 180);

function measure(planted?: Planted): TexelReading {
  const dir = out();
  const assets = checkerAsset(dir);
  const calls = (['flat', 'face'] as const).map((v) => view3d({ doc: writeJson(dir, `cliff-${v}`, cliffDoc(v)), size: CLIFF_SIZE, capture: [0], assets }));
  const [flat, face] = runGpu(gpu(), dir, calls, planted);
  const im = (reply: typeof flat, what: string) => finalOf(dir, framesOf(reply!, what)[0]!, what);
  const r = texelJudge(im(flat, 'the flat ground'), im(face, 'the 70° face'));
  console.log(`${AC[1]}${planted ? ` (planted ${planted})` : ''}: checker cell on flat ground ${r.flat.toFixed(3)} m; on the 70° face ${r.down.toFixed(3)} m down it (${(r.down / r.flat).toFixed(3)}×), ${r.across.toFixed(3)} m across it (${(r.across / r.flat).toFixed(3)}×)`);
  return r;
}

describe(`${AC[1]} a checker's texel size on a 70° face against flat ground`, () => {
  it(`${AC[1]} on the 70° face the checker's cell, down the face and across it, stays within 10% of its cell on flat ground`, () => {
    requireMetal();
    const r = measure();
    expect(r.failures, `the 70° face keeps the checker's texel size:\n  ${r.failures.join('\n  ')}`).toEqual([]);
  }, TIMEOUT);

  it(`${AC[1]} the planted cover_keeps_planar_uv stretches the face's cells 2.92× and fails, naming the stretch`, () => {
    requireMetal();
    const r = measure('cover_keeps_planar_uv');
    expect(r.failures.length, 'the judge fails the planted planar UV on the 70° face').toBeGreaterThan(0);
    const stretch = r.down / r.flat;
    expect(Math.abs(stretch / PLANAR_STRETCH - 1), `the planted planar UV measures ${stretch.toFixed(3)}× down the face, within 10% of the issue's ${PLANAR_STRETCH.toFixed(2)}×`).toBeLessThanOrEqual(0.1);
    expect(r.failures.some((f) => f.startsWith('down the face') && f.includes(`${stretch.toFixed(2)}×`)), `a failure names the stretch down the face, ${stretch.toFixed(2)}×: ${r.failures.join('; ')}`).toBe(true);
  }, TIMEOUT);
});
