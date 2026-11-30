import { describe, it } from 'vitest';
import { AC, GULLY_POINTS, LAPLACIAN, PLATE_ID, RIDGE_POINTS, TIMEOUT, at, coverPointsOf, fmt, framesOf, none, requireMetal, ridgesDoc, runGpu, useGpu, useOut, view3d, writeJson } from './helpers.ts';

const gpu = useGpu();
const out = useOut();

describe(`${AC[4]} curvature on a ridge and in a gully`, () => {
  it(`${AC[4]} at the ridge's centre line the curvature is +${LAPLACIAN} per m and at the gully's −${LAPLACIAN}, each within 10%`, () => {
    requireMetal();
    const dir = out();
    const asked = [...RIDGE_POINTS, ...GULLY_POINTS];
    const [reply] = runGpu(gpu(), dir, [view3d({ doc: writeJson(dir, 'ridges', ridgesDoc()), size: [320, 180], points: { item: PLATE_ID, at: asked } })]);
    const points = coverPointsOf(framesOf(reply!, 'the ridge and the gully')[0]!, asked, 1, 'the ridge and the gully');
    console.log(`${AC[4]}: curvature: ${points.map((p) => `${at(p.at)} ${fmt(p.curvature, 5)}`).join('; ')}`);
    const failures: string[] = [];
    points.forEach((p, k) => {
      const ridge = k < RIDGE_POINTS.length;
      const want = ridge ? LAPLACIAN : -LAPLACIAN;
      const where = ridge ? 'the ridge' : 'the gully';
      if (ridge ? !(p.curvature > 0) : !(p.curvature < 0)) failures.push(`${where} at ${at(p.at)}: curvature ${fmt(p.curvature, 5)}, not ${ridge ? 'positive' : 'negative'}`);
      else if (!(Math.abs(p.curvature - want) <= 0.1 * LAPLACIAN)) failures.push(`${where} at ${at(p.at)}: curvature ${fmt(p.curvature, 5)} per m, not the Laplacian's ${fmt(want, 4)} within 10%`);
    });
    none(failures, 'a ridge has positive curvature and a gully negative');
  }, TIMEOUT);
});
