import { describe, it } from 'vitest';
import { requireMetal, useDir, useGpu, writeJson } from '../448/helpers.ts';
import { AC, draw, duelDoc, frameAt, judgeReport, planeOf, settle, shadowFailures, viewCall, type Lux, type SunId, type Verdict } from './helpers.ts';

const bin = useGpu();
const dir = useDir();
const LUX: Lux = { sun_a: 100, sun_b: 400 };
const ORDERS: SunId[] = ['sun_a', 'sun_b'];

describe(`${AC[1]} of two casting suns at equal priority, the brighter owns the one shadow and the other is reported`, () => {
  it(`${AC[1]} sun_a at 100 lx and sun_b at 400 lx, in either item order: sun_b's shadow alone falls on the plane, frame 0 reports sun_a alone as losing its shadow, and both suns light the open plane`, () => {
    requireMetal();
    const out = dir();
    const calls = ORDERS.map((first) => viewCall(writeJson(out, `${first}-first`, duelDoc(`duel-${first}-first`, { first, lux: LUX, casting: ['sun_a', 'sun_b'] })), 1));
    const replies = draw(bin(), out, calls);
    const v: Verdict = { missing: [], failures: [] };
    ORDERS.forEach((first, i) => {
      const what = `${first} first`;
      const frame0 = frameAt(replies[i]!, 0, what);
      v.failures.push(...shadowFailures(planeOf(out, frame0, what), LUX, 'sun_b', what));
      judgeReport(frame0, 'sun_a', what, v);
    });
    settle(v, 'two casting suns, sun_b the brighter');
  }, 1_800_000);
});
