import { describe, expect, it } from 'vitest';
import {
  AC, CHANNEL, DEG_TOLERANCE, PIN, TIMEOUT, TWO_SECONDS, WRIST, auditOf, channelPlacedHinge, check, failureFailures, isObject,
  limitFailures, physics, prebuild, reversedLimits, show,
} from './helpers.ts';

prebuild(['shipped']);
const ID = AC[5];

describe(`${ID} reversed limits are refused, and a channel-placed body's fix is text`, () => {
  it(`${ID} a joint with limits {min: 60, max: 10} is refused at check, naming the joint`, () => {
    const [reply] = physics([check(reversedLimits())]);
    const issues = Array.isArray(reply?.['issues']) ? reply['issues'].filter(isObject) : [];
    const refusals = issues.filter((i) => i['severity'] === 'error' && Array.isArray(i['ids']) && i['ids'].includes(WRIST));
    expect(refusals.length, `the check refuses the reversed limits naming ${WRIST}; its issues: ${show(issues)}`).toBeGreaterThan(0);
  }, TIMEOUT);

  it(`${ID} a hinge whose second body a channel places fails at step 0 with its fix as text, no patch, saying a channel places it`, () => {
    const a = auditOf(channelPlacedHinge(), TWO_SECONDS);
    const f = limitFailures(a)[0];
    const failures = failureFailures(f, { joint: PIN, measured: 0, limit: 10, tolerance: DEG_TOLERANCE, unit: '°' }, 'the channel-placed hinge');
    const fix = f?.['fix'];
    if (typeof fix !== 'string') failures.push(`its fix is ${show(fix)}, not text`);
    else if (!fix.includes('channel') && !fix.includes(CHANNEL)) failures.push(`its fix doesn't say a channel places the body: ${show(fix)}`);
    expect(failures, `${failures.join('\n')}\nall failures: ${show(a.failures)}`).toEqual([]);
  }, TIMEOUT);
});
