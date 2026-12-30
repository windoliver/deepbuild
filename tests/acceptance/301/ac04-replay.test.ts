import { describe, it } from 'vitest';
import { TIMEOUT, caught, criterion, none, prebuild, useTemp } from './helpers.ts';
import { RATES, hashFailures, playHeld, presenceFailures, type Leaving } from './play.ts';

const C4 = criterion('#301.516def6d', `Each fixture replayed at 30, 60 and 120 frames a second gives one input track hash; a planted router that stamps them at the next frame instead of the moment input left gives another hash at 30 than at 120 and fails, naming the entry`);

prebuild('deep-show');
const temp = useTemp();

function replay(leaving: Leaving, rates: readonly number[], planted?: string): string[] {
  const runs = rates.map((hz) => ({ fps: hz, ...playHeld(leaving, temp(), { hz, between: true, ...(planted ? { planted } : {}) }) }));
  return [...(planted ? [] : runs.flatMap(presenceFailures)), ...hashFailures(`the ${leaving} fixture`, runs)];
}

describe(C4, () => {
  it(`${C4}: the card, focus, window and ask fixtures each give one input track hash at 30, 60 and 120 frames a second`, () => {
    for (const leaving of ['card', 'focus', 'window', 'ask'] as const) none(replay(leaving, RATES), `the ${leaving} fixture replayed`);
    caught(replay('card', [30, 120], 'router_ends_held_at_next_frame'), /at 30 the entry \{control: moves, step \d+, t \d+, value \{"(?:release|lock_end)"/, 'router_ends_held_at_next_frame');
  }, TIMEOUT * 4);
});
