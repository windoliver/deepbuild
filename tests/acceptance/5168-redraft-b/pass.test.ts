import { test } from 'vitest';
import { checksEnded, claimWaitingForChecks, firstStart, iso, ISSUE, MIN, must, named, newestStateText, openShop, proof, startsNothingPastTheBound, takeBothCheckSlots } from './helpers.ts';

test(named(1), async () => {
  const w = await openShop();
  const freeTheSlots = await takeBothCheckSlots(w);
  const waiting = await claimWaitingForChecks(w);
  const ask = await startsNothingPastTheBound(w, waiting);
  freeTheSlots();
  const ended = await checksEnded(w, waiting.claim, 5 * MIN);
  if (ended === undefined) throw Error(`BLOCKED: ${waiting.claim}'s checks did not end within 5 minutes of both check slots freeing`);
  const start = await firstStart(w, 3 * MIN);
  must(start !== undefined, `no attempt started on #${ISSUE} within 3 minutes after ${waiting.claim}'s checks ended at ${iso(ended)}; #${ISSUE}'s newest state: ${await newestStateText(w, ask)}`);
  proof('the pass that starts', { checks_ended: iso(ended), started: start?.data });
}, 40 * MIN);
