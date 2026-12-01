import { describe, it } from 'vitest';
import { AC, NORTH_POINTS, PLATE_ID, SOUTH_POINTS, TIMEOUT, at, coverPointsOf, fmt, framesOf, none, pyramidDoc, requireMetal, runGpu, useGpu, useOut, view3d, writeJson } from './helpers.ts';

const gpu = useGpu();
const out = useOut();

describe(`${AC[3]} a where: aspect for north on a four-sided pyramid`, () => {
  it(`${AC[3]} the snow entry for north covers every point of the north face and none of the south face`, () => {
    requireMetal();
    const dir = out();
    const asked = [...NORTH_POINTS, ...SOUTH_POINTS];
    const [reply] = runGpu(gpu(), dir, [view3d({ doc: writeJson(dir, 'pyramid', pyramidDoc()), size: [320, 180], points: { item: PLATE_ID, at: asked } })]);
    const points = coverPointsOf(framesOf(reply!, 'the pyramid')[0]!, asked, 1, 'the pyramid');
    console.log(`${AC[3]}: snow weights: ${points.map((p) => `${at(p.at)} ${fmt(p.entries[0]!.weight, 4)}`).join('; ')}`);
    const failures: string[] = [];
    points.forEach((p, k) => {
      const w = p.entries[0]!.weight;
      if (k < NORTH_POINTS.length && !(w >= 1 - 1e-3)) failures.push(`north face ${at(p.at)}: the snow entry for north covers ${fmt(w, 6)} of it, not all`);
      if (k >= NORTH_POINTS.length && !(Math.abs(w) <= 1e-6)) failures.push(`south face ${at(p.at)}: the snow entry for north covers ${fmt(w, 6)} of it, not none`);
    });
    none(failures, 'a where: aspect for north covers the north face and none of the south');
  }, TIMEOUT);
});
