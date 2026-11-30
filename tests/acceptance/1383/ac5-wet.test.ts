import { describe, it } from 'vitest';
import { AC, PLATE_ID, SOIL_BASE, SOIL_ROUGHNESS, TIMEOUT, WET_POINTS, at, coverPointsOf, fmt, framesOf, none, requireMetal, runGpu, useGpu, useOut, view3d, wetDoc, writeJson, type CoverPoint, type V3 } from './helpers.ts';

const gpu = useGpu();
const out = useOut();

describe(`${AC[5]} wet at amount 1 on a 0.8 roughness cover`, () => {
  it(`${AC[5]} at wet amount 1 roughness 0.8 evaluates to 0.4 and the base colour to 0.7×; without modify they stay 0.8 and 1×`, () => {
    requireMetal();
    const dir = out();
    const [wet, dry] = runGpu(gpu(), dir, [true, false].map((w) => view3d({ doc: writeJson(dir, w ? 'wet' : 'dry', wetDoc(w)), size: [320, 180], points: { item: PLATE_ID, at: WET_POINTS } })));
    const read = (reply: typeof wet, what: string): CoverPoint[] => coverPointsOf(framesOf(reply!, what)[0]!, WET_POINTS, 1, what);
    const failures: string[] = [];
    const judge = (points: CoverPoint[], what: string, factor: { base: number; rough: number }): void => {
      const base = SOIL_BASE.map((c) => c * factor.base) as V3;
      const rough = SOIL_ROUGHNESS * factor.rough;
      for (const p of points) {
        console.log(`${AC[5]}: ${what} ${at(p.at)}: base colour ${p.base.map((c) => fmt(c, 5)).join(', ')}, roughness ${fmt(p.roughness, 5)}`);
        if (!(Math.abs(p.roughness - rough) <= 1e-4)) failures.push(`${what} ${at(p.at)}: roughness ${fmt(p.roughness, 5)}, not ${fmt(rough, 2)}`);
        if (!p.base.every((c, i) => Math.abs(c - base[i]!) <= 1e-4)) failures.push(`${what} ${at(p.at)}: base colour ${p.base.map((c) => fmt(c, 5)).join(', ')}, not ${base.map((c) => fmt(c, 3)).join(', ')} (${factor.base}× the soil's)`);
      }
    };
    judge(read(wet, 'the wet ground'), 'wet at amount 1', { base: 0.7, rough: 0.5 });
    judge(read(dry, 'the dry ground'), 'without modify', { base: 1, rough: 1 });
    none(failures, 'wet multiplies base colour by 1 − 0.3a and roughness by 1 − 0.5a');
  }, TIMEOUT);
});
