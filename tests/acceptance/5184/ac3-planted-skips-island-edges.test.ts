import { describe, it } from 'vitest';
import { EVERY_STEP, LATE, SKIPS_ISLAND_EDGES, STRIKE_STEPS, floorDoc, strike, strikeRelay } from './fixtures.ts';
import { AC, FULL, TIMEOUT, failsNaming, playMatch, playPlanted, strikeFailures, useBuilds, useChildren, useTemp } from './helpers.ts';

const builds = useBuilds({ show: [FULL] });
useChildren();
const temp = useTemp();
const document = floorDoc({ hash_every: EVERY_STEP });
const DIVERGES = new RegExp(`restored for step ${LATE} hashes to \\S+, not|full-state hashes differ first at match step`);

describe(`${AC[3]} a filtered recorder that skips the contact graph edges of an island that wakes inside the window`, () => {
  it(`${AC[3]} the planted ${SKIPS_ISLAND_EDGES} restores the struck island's edges wrong across the strike and fails criterion 2's judge on the full-world hash`, async () => {
    const onTime = await playMatch(builds.show(), temp(), 'AC3 every message on time', { document, steps: STRIKE_STEPS, plays: strike() });
    const twin = await playPlanted(builds.show(), temp(), 'AC3 player 2 late across the strike', { document, steps: STRIKE_STEPS, plays: strike(), relay: strikeRelay });
    failsNaming(strikeFailures(twin[0]!, onTime[0]!, 'AC3'), [DIVERGES], 'the recorder that skips a woken island\'s edges');
  }, TIMEOUT);
});
