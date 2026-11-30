import { describe, expect, it } from 'vitest';
import {
  AC, PLATE_ID, TIMEOUT, VEE_POINTS, at, besideCrease, checkerAsset, coverPointsOf, framesOf, none, requireMetal, runGpu, useGpu, useOut, veeDoc,
  view3d, weightFailures, writeJson, type Planted,
} from './helpers.ts';

const gpu = useGpu();
const out = useOut();

function judge(planted?: Planted): { failures: string[]; p: number } {
  const dir = out();
  const [reply] = runGpu(gpu(), dir, [view3d({ doc: writeJson(dir, 'vee', veeDoc()), size: [320, 180], points: { item: PLATE_ID, at: VEE_POINTS }, assets: checkerAsset(dir) })], planted);
  const frame = framesOf(reply!, 'the four planes')[0]!;
  const points = coverPointsOf(frame, VEE_POINTS, 1, 'the four planes');
  const r = weightFailures(points);
  console.log(`${AC[2]}${planted ? ` (planted ${planted})` : ''}: p = ${r.p.toFixed(4)}; ${points.map((q) => `${at(q.at)} ${q.entries[0]!.triplanar?.map((w) => w.toFixed(5)).join('/') ?? 'uv0'}`).join('; ')}`);
  return r;
}

describe(`${AC[2]} triplanar weights over the geometric normal, summed to 1`, () => {
  it(`${AC[2]} at every point the triplanar weights sum to 1 within 1e-5, as |n|^p of the geometric normal normalized`, () => {
    requireMetal();
    none(judge().failures, 'the triplanar weights');
  }, TIMEOUT);

  it(`${AC[2]} the planted triplanar_by_shaded_normal fails at a point beside a crease, naming it`, () => {
    requireMetal();
    const { failures } = judge('triplanar_by_shaded_normal');
    expect(failures.length, 'the judge fails weights taken from the shaded normal').toBeGreaterThan(0);
    const named = VEE_POINTS.filter(besideCrease).filter((p) => failures.some((f) => f.startsWith(`point ${at(p)}`)));
    expect(named.length, `a failure names a point beside a crease: ${failures.slice(0, 8).join('; ')}`).toBeGreaterThan(0);
  }, TIMEOUT);
});
