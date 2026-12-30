import { describe, it } from 'vitest';
import { TIMEOUT, caught, criterion, none, prebuild, useTemp } from './helpers.ts';
import { heldFailures, playHeld } from './play.ts';

const C1 = criterion('#301.a27afd40', `With the pointer locked and fire held, the question card presenting at step 300 writes fire's release and a lock end with cause 2 at step 300, each carrying fire's press serial, and the click that closes the card at step 400, after fire is let go, writes no second release; a planted router that waits for the next input writes them at the return and fails, naming the entries, and one that also writes the return's release releases fire twice and fails, naming the entry`);

prebuild('deep-show');
const temp = useTemp();

describe(C1, () => {
  it(`${C1}: the card at step 300 writes fire's release and a cause 2 lock end at step 300, and closing it at step 400 writes nothing more`, () => {
    none(heldFailures(playHeld('card', temp())), 'the card presenting');
    caught(heldFailures(playHeld('card', temp(), { planted: 'router_waits_for_next_input' })), /fire's release lands at step 400, not step 300 .*"release":1/, 'router_waits_for_next_input');
    caught(heldFailures(playHeld('card', temp(), { planted: 'router_waits_for_next_input' })), /the lock end lands at step 400, not step 300 .*"lock_end"/, 'router_waits_for_next_input');
    caught(heldFailures(playHeld('card', temp(), { planted: 'router_releases_again_on_return' })), /fire's release is written 2 times, not once: .*step 300,.*"release":1.*step 400,.*"release":1/, 'router_releases_again_on_return');
  }, TIMEOUT);
});
