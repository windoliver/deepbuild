import { describe, expect, it } from 'vitest';
import {
  AC, BAR, DEG_TOLERANCE, PIN, TIMEOUT, TWO_SECONDS, applied, auditOf, bakeOf, coordinateFailures, hingedBar, limitFailures,
  oneLimitFailure, patchOf, prebuild, show, stillFailures, turnedAboutFailures,
} from './helpers.ts';

prebuild(['shipped']);
const ID = AC[1];
const EXPECTED = { joint: PIN, measured: 0, limit: 10, tolerance: DEG_TOLERANCE, unit: '°' };

describe(`${ID} a bar hinged to the world, written at 0° with limits 10° to 60°, fails the audit at step 0 with a patch`, () => {
  it(`${ID} the audit over 2 s holds one limit failure at step 0 naming pin, 0° and 10°, and no energy or joint-error failure for the solver's turn`, () => {
    const a = auditOf(hingedBar(), TWO_SECONDS);
    const failures = oneLimitFailure(a, EXPECTED, 'the unpatched bar');
    expect(failures, `${failures.join('\n')}\nall failures: ${show(a.failures)}`).toEqual([]);
  }, TIMEOUT);

  it(`${ID} the failure's patch turns the bar 10° about the hinge, after which the audit passes and the bar turns less than 0.01° in 2 s`, () => {
    const w = hingedBar();
    const f = limitFailures(auditOf(w, TWO_SECONDS))[0];
    const ops = patchOf(f);
    expect(typeof ops, `the limit failure's fix is a patch: ${typeof ops === 'string' ? ops : ''}; failure ${show(f)}`).not.toBe('string');
    const patched = applied(w, ops as Exclude<typeof ops, string>);
    const failures = turnedAboutFailures(w, patched, BAR, [0, 0, 0], 10, 'the patch');
    const after = auditOf(patched, TWO_SECONDS);
    if (after.verdict !== 'PASS' || after.failures.length) failures.push(`the patched world's audit reads ${after.verdict}: ${show(after.failures)}`);
    const baked = bakeOf(patched, TWO_SECONDS, [PIN]);
    failures.push(...coordinateFailures(baked, PIN, 10, DEG_TOLERANCE, '°'), ...stillFailures(baked, BAR));
    expect(failures, `${failures.join('\n')}\nthe patch: ${show(ops)}`).toEqual([]);
  }, TIMEOUT);
});
