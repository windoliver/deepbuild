import { afterAll, describe, expect, it } from 'vitest';
import { AC1, SECONDS_RUNNING_THE_RELAY_CLOSES_AFTER, SHIPPED_FRAMES_PER_S, blockedOffWindows, floodPerSecond, longestRunPast, relayKit } from './helpers.ts';

const MINUTE = 60_000;
const kit = relayKit();
afterAll(() => kit.dispose());

describe(`${AC1} On Windows, the relay suite's rate case floods past frames_per_s and the shipped relay is closed for it, as on a Mac`, () => {
  it(`${AC1} the relay suite on the shipped relay passes its closing check: the flood is closed for its rate and its peer told`, async () => {
    blockedOffWindows();
    const suite = await kit.run();
    expect(suite.closing, `the relay suite's closing check on deep-relay (suite ${suite.status}, exit ${suite.exit})`).toEqual({ status: 'PASS', failures: [] });
  }, 60 * MINUTE);

  it(`${AC1} the relay suite's flood passes ${SHIPPED_FRAMES_PER_S} messages a second for ${SECONDS_RUNNING_THE_RELAY_CLOSES_AFTER} whole seconds running, counted as the relay with no limits receives them`, async () => {
    blockedOffWindows();
    const perSecond = floodPerSecond((await kit.noLimits()).log);
    expect(longestRunPast(perSecond, SHIPPED_FRAMES_PER_S), `messages a second the relay with no limits received on the flood's connection, from its join: [${perSecond.join(', ')}]`).toBeGreaterThanOrEqual(SECONDS_RUNNING_THE_RELAY_CLOSES_AFTER);
  }, 60 * MINUTE);

  it(`${AC1} (planted) the relay with no limits fails the relay suite's rate case: its flood isn't closed and its peer isn't told`, async () => {
    blockedOffWindows();
    const suite = await kit.noLimits();
    const rate = suite.closing.failures.filter((f) => /^past its rate limit, a copy of match [0-9a-f]{32} wasn't closed with its peer told \{.*"reason":\s*"rate"\}/.test(f));
    expect(rate, `the closing check's failures on deep-relay --planted no_limits (${suite.closing.status}): ${JSON.stringify(suite.closing.failures)}`).toHaveLength(1);
  }, 60 * MINUTE);
});
