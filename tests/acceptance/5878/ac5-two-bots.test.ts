import { describe, expect, it } from 'vitest';
import { DOC, PLATE, PLAY, SEED, scenePiece } from './fixtures.ts';
import { ac } from './helpers.ts';
import { playtest, said } from './playtest.ts';
import { goEntries, localBots } from './surface.ts';

const PACE = [10, 15] as const;
const STEPS = 180;
const RUNS = 2;

describe(`${ac(5)} two first-party bots take the two local seats`, () => {
  it(`${ac(5)} a playtest with a bot as local player 1 and another as local player 2 passes on the co-op level, whose door only both can open, each bot's entries stamped with its player`, async () => {
    const { result, plays } = await playtest(scenePiece(DOC(5)), {
      play: PLAY, bots: [localBots(...PACE.map((every) => ({ legal: { pick: 'seeded', every } })))], runs: RUNS, seed: SEED, span: { steps: STEPS },
      goals: [{ name: 'door', when: 'level.open' }], frames: { every: 0 },
    });
    expect(result.outcome, `the playtest passes: ${said(result)}`).toBe('passed');
    expect(result.testsRun, 'the two bots play together: one run a seed, never one run a bot').toBe(RUNS);
    const run = plays.find((p) => p.entries.length > 0);
    expect(run, 'a run records its bots\' entries').toBeTruthy();
    const presses = goEntries(run!.entries);
    PACE.forEach((every, seat) => {
      const steps = presses.filter((p) => p.player === seat + 1).map((p) => p.step);
      expect(steps.length, `player ${seat + 1}'s bot presses often enough to reach its plate`).toBeGreaterThanOrEqual(PLATE);
      expect(new Set(steps.slice(1).map((k, i) => k - steps[i]!)), `player ${seat + 1}'s entries keep the pace of its own bot, one every ${every} steps`).toEqual(new Set([every]));
    });
    expect([...new Set(presses.map((p) => p.player))].sort(), 'no entry is another player\'s').toEqual([1, 2]);
  });
});
