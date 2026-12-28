import { describe, expect, it } from 'vitest';
import {
  AC, BAR, DEG_TOLERANCE, ELBOW, ELBOW_AT, LOWER, PIN, SHOULDER, TIMEOUT, TWO_SECONDS, UPPER, applied, auditOf, bakeOf,
  coordinateFailures, failureFailures, gapFailures, hingedBar, limitFailures, oneLimitFailure, patchOf, prebuild, show, turnedAboutFailures, twoLinkChain,
} from './helpers.ts';

prebuild(['shipped']);
const ID = AC[2];

describe(`${ID} an articulated hinge written past its limit fails the same way, and a chain's patch carries the body below`, () => {
  it(`${ID} the bar on an articulated hinge fails at step 0 naming pin, 0° and 10°, with a patch that turns it 10° about the hinge`, () => {
    const w = hingedBar({ articulated: true });
    const a = auditOf(w, TWO_SECONDS);
    const failures = oneLimitFailure(a, { joint: PIN, measured: 0, limit: 10, tolerance: DEG_TOLERANCE, unit: '°' }, 'the articulated bar');
    const ops = patchOf(limitFailures(a)[0]);
    if (typeof ops === 'string') failures.push(`the articulated bar: ${ops}`);
    else failures.push(...turnedAboutFailures(w, applied(w, ops), BAR, [0, 0, 0], 10, 'the articulated bar\'s patch'));
    expect(failures, `${failures.join('\n')}\nall failures: ${show(a.failures)}`).toEqual([]);
  }, TIMEOUT);

  it(`${ID} in a chain of two articulated hinges whose first is written 10° past its limit, the patch turns both bodies, every joint's anchors meet within 1 mm and the elbow still reads ${ELBOW_AT}°`, () => {
    const w = twoLinkChain();
    const a = auditOf(w, TWO_SECONDS);
    const failures = failureFailures(limitFailures(a)[0], { joint: SHOULDER, measured: 0, limit: 10, tolerance: DEG_TOLERANCE, unit: '°' }, 'the chain');
    const ops = patchOf(limitFailures(a)[0]);
    expect(typeof ops, `the chain's limit failure carries a patch: ${typeof ops === 'string' ? ops : ''}; failures ${show(a.failures)}`).not.toBe('string');
    const patched = applied(w, ops as Exclude<typeof ops, string>);
    failures.push(...gapFailures(patched, [SHOULDER, ELBOW]));
    failures.push(...turnedAboutFailures(w, patched, UPPER, [0, 0, 0], 10, 'the chain\'s patch'), ...turnedAboutFailures(w, patched, LOWER, [0, 0, 0], 10, 'the chain\'s patch'));
    const baked = bakeOf(patched, 1, [SHOULDER, ELBOW]);
    failures.push(...coordinateFailures(baked, SHOULDER, 10, DEG_TOLERANCE, '°'), ...coordinateFailures(baked, ELBOW, ELBOW_AT, DEG_TOLERANCE, '°'));
    expect(failures, `${failures.join('\n')}\nthe patch: ${show(ops)}`).toEqual([]);
  }, TIMEOUT);
});
