import { describe, it } from 'vitest';
import { TIMEOUT, caught, criterion, listed, none, prebuild, useTemp } from './helpers.ts';
import { heldFailures, playHeld, playNothingHeld } from './play.ts';

const C3 = criterion('#301.e1f9068f', `An ask an agent opens at step 500 lands the releases at step 500, never later, and an ask opened while nothing is held writes nothing; a planted router that stamps them at the agent's next call fails, naming the step`);

prebuild('deep-show');
const temp = useTemp();

describe(C3, () => {
  it(`${C3}: an ask at step 500 lands the releases at step 500 with cause 2, and an ask with nothing held writes nothing`, () => {
    none(heldFailures(playHeld('ask', temp())), 'the ask opening');
    const written = playNothingHeld(temp());
    none(written.length === 0 ? [] : [`an ask with nothing held writes ${listed(written)}`], 'the ask with nothing held');
    caught(heldFailures(playHeld('ask', temp(), { planted: 'router_ends_at_next_agent_call' })), /fire's release lands at step 520, not step 500 /, 'router_ends_at_next_agent_call');
  }, TIMEOUT);
});
