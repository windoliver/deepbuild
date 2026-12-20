import { describe, expect, it } from 'vitest';
import { AC1, TIMEOUT, hashFailures, lastLevelStep, leftLevel, none, replica } from './helpers.ts';
import { PRESSES, asWrittenShell, reorderedShell } from './level.ts';

const FINISH_AT = Math.max(...PRESSES.map((p) => p.at));

describe(`${AC1} the replica plays a logic level and its copy with reordered actions to the same hashes`, () => {
  it(`${AC1} the same journey through the level gives the same full-state hash at every step whatever order its actions control writes its actions in`, async () => {
    const play = await replica();
    const asWritten = await play(asWrittenShell());
    const reordered = await play(reorderedShell());
    for (const [what, run] of [['as written', asWritten], ['reordered', reordered]] as const) {
      expect([leftLevel(run.rows), lastLevelStep(run.rows) >= FINISH_AT, lastLevelStep(run.rows) < FINISH_AT + 30], `the level with its actions ${what} reads Finish by its index by name at level step ${FINISH_AT} and is done`).toEqual([true, true, true]);
    }
    none(hashFailures(asWritten.rows, reordered.rows), 'the replica, actions as written against reordered');
  }, TIMEOUT);
});
