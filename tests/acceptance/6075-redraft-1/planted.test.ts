import { describe, test } from 'vitest';
import {
  AC1, AC2, CORPUS_PLANT, PLANT, TIMEOUT, corpusFailures, failsNaming, firstPressStep, hashFailures, movesJourney, pressedByPolicy, replica,
} from './helpers.ts';
import { PRESSES, asWritten, reordered } from './level.ts';

describe('the planted programs fail these criteria', () => {
  test(`${AC1} planted ${PLANT}: the replica comparison fails, naming the first step and the action`, async () => {
    const { play } = await replica(PLANT);
    const written = await play(asWritten(), movesJourney);
    const copied = await play(reordered(), movesJourney);
    failsNaming(hashFailures(written, copied, pressedByPolicy), [`step ${String(firstPressStep(written))}`, PRESSES[0]![0]], `planted ${PLANT}`);
  }, TIMEOUT);

  test(`${AC2} planted ${CORPUS_PLANT}: the stored-hash check fails, naming a logic game`, () => {
    failsNaming(corpusFailures(CORPUS_PLANT), ['logic_01_counter'], `planted ${CORPUS_PLANT}`);
  }, TIMEOUT);
});
