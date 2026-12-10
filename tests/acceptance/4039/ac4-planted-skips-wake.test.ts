import { describe, it } from 'vitest';
import { EVERY_STEP, LATE, SKIPS_WAKE, STRIKE_STEPS, strike, strikeRelay, yardDoc } from './fixtures.ts';
import { AC, FULL, TIMEOUT, failsNaming, playMatch, strikeFailures, useBuilds, useChildren, useTemp } from './helpers.ts';

const builds = useBuilds({ show: [FULL] });
useChildren();
const temp = useTemp();
const document = yardDoc({ hash_every: EVERY_STEP });

describe(`${AC[4]} a filtered recorder that skips a body's sleep-to-awake transition`, () => {
  it(`${AC[4]} the planted ${SKIPS_WAKE} leaves a struck body awake after the rollback across the strike and fails criterion 2's judge`, async () => {
    const onTime = await playMatch(builds.show(), temp(), 'AC4 every message on time', { document, steps: STRIKE_STEPS, plays: strike() });
    const twin = await playMatch(builds.show(), temp(), 'AC4 player 2 late across the strike', { document, steps: STRIKE_STEPS, plays: strike(), relay: strikeRelay, planted: SKIPS_WAKE });
    failsNaming(strikeFailures(twin[0]!, onTime[0]!, 'AC4'), [new RegExp(`wall_\\d\\d is awake after the rollback to step ${LATE}`)], 'the recorder that skips wake transitions');
  }, TIMEOUT);
});
