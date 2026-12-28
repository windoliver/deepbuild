import { describe, expect, it } from 'vitest';
import {
  ROUNDTRIP_TIMES, TIMEOUT, bench, inconclusive, judgedRoundtrip, loaded, measuredPileRoundtrips, median, runsText, show, tilde, verdictText,
} from './helpers.ts';

const AC1 = 'AC1 #5129';

describe(`${AC1} the 200-box pile stack(5, 8, 5) after 120 steps against #4379's merge base`, () => {
  it(`${AC1} on a reference Mac the pile's checkpoint + restore p50 is at most ${ROUNDTRIP_TIMES}x the merge base's, and the same judge fails the merge base's roundtrip done three times`, async () => {
    const b = await bench();
    const r = measuredPileRoundtrips();
    const limit = ROUNDTRIP_TIMES * median(r.mergebase.runs);
    const verdict = judgedRoundtrip(b, limit, r.head, r.fingerprint);
    const twin = judgedRoundtrip(b, limit, r.twin, r.fingerprint);
    const reading = `merge base ${r.revs.mergebase.slice(0, 10)}, head ${r.revs.head.slice(0, 10)}; ${runsText('merge base', r.mergebase)}; ${runsText('head', r.head)}; ${runsText('threefold twin', r.twin)}; limit ${limit.toFixed(4)} ms; ${verdictText('head', verdict)}; ${verdictText('twin', twin)}; machine ${show(r.fingerprint)}`;
    console.log(`${AC1}: ${tilde(reading)}`);
    if (verdict.status === 'FAIL') expect.fail(`FAIL: ${tilde(reading)}`);
    if (verdict.status !== 'PASS' || loaded(r.mergebase)) inconclusive(reading);
    if (twin.status !== 'FAIL') inconclusive(`the threefold twin isn't failed by the same judge, so this run decides nothing: ${reading}`);
  }, TIMEOUT);
});
