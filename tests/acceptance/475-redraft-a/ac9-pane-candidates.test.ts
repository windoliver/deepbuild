import { describe, expect, it } from 'vitest';
import { AC, TIMEOUT, expectLight, fmt, frameAt, framesOf, linearRed, look, requireMetal, runWithRays, useDir, useGpu, type JsonObject, type Plane, type Planted } from '../475/helpers.ts';
import { PANE, paneDoc, type Drawn } from './fixtures.ts';

const gpu = useGpu();
const dir = useDir();
const [W, H] = PANE.view.size;

const drawCall = (d: Drawn): JsonObject =>
  ({ call: 'view3d', doc: d.doc, assets: d.assets, look: look(), size: PANE.view.size, class: 'export', frames: 1, capture: [0], targets: ['linear'], receipt: true });
const linearOf = (out: string, reply: JsonObject, what: string): Plane => linearRed(out, frameAt(framesOf(reply, what), 0, what), PANE.view.size, what);

function meanTransmittanceOverShadowRays(planted?: Planted): number {
  const out = dir();
  const [through, open] = runWithRays(gpu(), out, [drawCall(paneDoc(out, true)), drawCall(paneDoc(out, false))], planted);
  expectLight(through!, 'rays', 'the floor under the pane');
  expectLight(open!, 'rays', 'the floor with no pane');
  const under = linearOf(out, through!, 'the floor under the pane');
  const bare = linearOf(out, open!, 'the floor with no pane');
  let sum = 0;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) sum += under.at(x, y) / bare.at(x, y);
  return sum / (W * H);
}

const withinOnePercentOfHalf = (mean: number): boolean => Math.abs(mean - PANE.transmittance) <= 0.01 * PANE.transmittance;

describe(`${AC[9]} each candidate applied once per ray`, () => {
  it(`${AC[9]} 100,000 shadow rays through a pane of transmittance 0.5 crossed by 10,000 small triangles read a mean transmittance of 0.5 within 1%`, () => {
    requireMetal();
    const mean = meanTransmittanceOverShadowRays();
    expect(withinOnePercentOfHalf(mean), `the mean transmittance over ${W * H} shadow rays through the pane is ${fmt(mean)}; 0.5 within 1% wanted`).toBe(true);
  }, TIMEOUT);

  it(`${AC[9]} a planted candidate loop that applies a candidate twice reads about 0.25 and fails`, () => {
    requireMetal();
    const mean = meanTransmittanceOverShadowRays('candidate_applied_twice');
    expect(Math.abs(mean - 0.25) <= 0.025, `the planted candidate_applied_twice reads ${fmt(mean)}, about 0.25 (within 10%) wanted`).toBe(true);
    expect(withinOnePercentOfHalf(mean), `the check fails on the planted candidate_applied_twice, which reads ${fmt(mean)}`).toBe(false);
  }, TIMEOUT);
});
