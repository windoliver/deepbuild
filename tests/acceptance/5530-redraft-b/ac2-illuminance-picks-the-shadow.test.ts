import { describe, it } from 'vitest';
import { requireMetal, shown, useDir, useGpu, writeJson } from '../448/helpers.ts';
import {
  AC, budgetNotices, draw, duelDoc, frameAt, judgeReport, namedIn, planeOf, settle, shadowFailures, viewCall, type Lux, type SunId, type Verdict,
} from './helpers.ts';

const bin = useGpu();
const dir = useDir();
const EXCHANGED: Lux = { sun_a: 400, sun_b: 100 };
const ORDERS: SunId[] = ['sun_a', 'sun_b'];

describe(`${AC[2]} the shadow follows the illuminances, the report names the loser once, and a lone request keeps its shadow`, () => {
  it(`${AC[2]} with the illuminances exchanged, in either item order: sun_a's shadow alone falls, frame 0 names sun_b alone, and frames 1 and 2 of the unchanged view repeat no budget notice`, () => {
    requireMetal();
    const out = dir();
    const calls = ORDERS.map((first) => viewCall(writeJson(out, `${first}-first`, duelDoc(`exchanged-${first}-first`, { first, lux: EXCHANGED, casting: ['sun_a', 'sun_b'] })), 3));
    const replies = draw(bin(), out, calls);
    const v: Verdict = { missing: [], failures: [] };
    ORDERS.forEach((first, i) => {
      const what = `${first} first, the illuminances exchanged`;
      const frame0 = frameAt(replies[i]!, 0, what);
      v.failures.push(...shadowFailures(planeOf(out, frame0, what), EXCHANGED, 'sun_a', what));
      judgeReport(frame0, 'sun_b', what, v);
      for (const n of [1, 2]) {
        const again = budgetNotices(frameAt(replies[i]!, n, what));
        if (again.length > 0) v.failures.push(`${what}: frame ${n} of the unchanged view repeats the budget notice: ${shown(again)}`);
      }
    });
    settle(v, 'two casting suns, sun_a the brighter');
  }, 1_800_000);

  it(`${AC[2]} with only sun_b requesting a shadow, sun_a first and the brighter: sun_b's shadow falls and no notice names either sun`, () => {
    requireMetal();
    const out = dir();
    const doc = writeJson(out, 'only-b-casts', duelDoc('only-b-casts', { first: 'sun_a', lux: EXCHANGED, casting: ['sun_b'] }));
    const [reply] = draw(bin(), out, [viewCall(doc, 1)]);
    const what = 'sun_a first, only sun_b casting';
    const frame0 = frameAt(reply!, 0, what);
    const v: Verdict = { missing: [], failures: shadowFailures(planeOf(out, frame0, what), EXCHANGED, 'sun_b', what) };
    for (const notice of budgetNotices(frame0)) {
      const named = [...namedIn(notice, 'shadows'), ...namedIn(notice, 'lights')];
      if (named.length > 0) v.failures.push(`${what}: frame 0 reports ${named.join(', ')} as dropped: ${shown(notice)}`);
    }
    settle(v, 'one casting sun beside a brighter one that casts none');
  }, 1_800_000);
});
