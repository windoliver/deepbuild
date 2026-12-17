import { describe, expect, it } from 'vitest';
import {
  CRITERIA, DARK_SKY, HOUSE, PLAIN_LOOK, type GpuPlanted, type Pinhole, type V3, camera, failsNaming, houseDayDoc, inSunPool, linearOf, none, only,
  rayAt, requireMetal, runGpu, towardSun, useDir, useGpu, view3dCall, writeJson,
} from './helpers.ts';

const bin = useGpu();
const dir = useDir();
const INSIDE: Pinhole = { position: [-2, 2.2, -2.5], target: [-2, 0, 2.6], fov: 60, size: [480, 320] };
const SUN = towardSun(HOUSE.sunRot);
const WANT = (HOUSE.rho * HOUSE.sun * SUN[1]) / Math.PI;

function poolProblems(contact: boolean, planted?: GpuPlanted): string[] {
  const out = dir();
  const what = `the pool with contact ${contact ? 'on' : 'removed'}${planted ? ` under --planted ${planted}` : ''}`;
  const doc = houseDayDoc({ contact, sky: DARK_SKY, cam: camera(INSIDE.position, INSIDE.target, INSIDE.fov, { near: 0.1, far: 200 }) });
  const [reply] = runGpu(bin(), out, [view3dCall({ doc: writeJson(out, 'house', doc), look: PLAIN_LOOK, size: INSIDE.size, targets: ['linear'] })], planted);
  const img = linearOf(out, only(reply!, what), INSIDE.size, what);
  let judged = 0;
  const problems: string[] = [];
  for (let y = 0; y < INSIDE.size[1]; y++) for (let x = 0; x < INSIDE.size[0]; x++) {
    const d = rayAt(INSIDE, x + 0.5, y + 0.5);
    if (d[1] >= -1e-6) continue;
    const t = -INSIDE.position[1] / d[1];
    const p: V3 = [INSIDE.position[0] + t * d[0], 0, INSIDE.position[2] + t * d[2]];
    if (!inSunPool(p, SUN, 0.1)) continue;
    judged++;
    const got = img.at(x, y, 0);
    if (!(Math.abs(got / WANT - 1) <= 0.02)) problems.push(`${what}: the floor at (${x}, ${y}) reads ${got.toFixed(1)} nits, not the sun's ρE cosθ/π ${WANT.toFixed(1)} within 2%`);
  }
  expect(judged, `${what}: at least 500 floor pixels lie in the sun's pool`).toBeGreaterThanOrEqual(500);
  return problems;
}

describe(`${CRITERIA.pool} a contact shadow never shadows the sunlit floor it marches from`, () => {
  it(`${CRITERIA.pool} the house's sun pool under the left window reads ρE cosθ/π (2,700.9 nits) within 2% with contact on, as it does with contact removed`, () => {
    requireMetal();
    expect(WANT).toBeCloseTo(2700.9, 0);
    none(poolProblems(false), 'the pool with contact removed');
    none(poolProblems(true), 'the pool with contact on');
  }, 1_800_000);

  it(`${CRITERIA.planted} a planted contact march that counts the receiver's own depth fails naming the pool`, () => {
    requireMetal();
    failsNaming(poolProblems(true, 'contact_counts_receiver'), ['the pool'], 'the planted contact_counts_receiver');
  }, 1_800_000);
});
