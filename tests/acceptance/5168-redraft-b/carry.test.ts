import { test } from 'vitest';
import { approvedAfterWaiting, firstStart, ISSUE, judgeOpenPulls, MIN, moveMainPastTheCheck, must, mustHoldFiveMinutes, named, newestStateText, openShop, proof, runOf, runsOfClaim, shown, takeBothCheckSlots, waitUntil, WAITED_MIN } from './helpers.ts';

test(named(4), async () => {
  const w = await openShop();
  const first = await judgeOpenPulls(w);
  if (first.code !== 0) throw Error(`BLOCKED: deep land judge did not judge PR #1 on main: ${shown(first)}`);
  await moveMainPastTheCheck(w);
  const freeTheSlots = await takeBothCheckSlots(w);
  const from = (await w.events()).at(-1)?.log_pos ?? 0;
  void judgeOpenPulls(w);
  const made = await waitUntil(async () => (await w.events()).find((e) => e.kind === 'claim.made' && e.log_pos > from), 5 * MIN);
  if (!made) throw Error('BLOCKED: no claim was made on PR #1\'s merge with the moved main within 5 minutes');
  const claim = `claim:${made.id}`;
  const { ask, approval } = await approvedAfterWaiting(w, made.ts);
  const start = await firstStart(w, 3 * MIN);
  const { ran, run } = await runOf(w, ask);
  freeTheSlots();
  const judged = await waitUntil(async () => (await w.events()).find((e) => e.kind === 'landing.made' && e.data.step === 'judged' && e.data.claim === claim), 5 * MIN);
  const events = await w.events();
  const own = runsOfClaim(events, claim);
  proof(`${claim} on the moved main`, { held: events.filter((e) => e.kind === 'check.held' && e.data.claim === claim).map((e) => e.data), own_runs: own.length, judged: judged?.data });
  if (!judged || own.length) throw Error(`BLOCKED: ${claim} is no claim whose checks all carry: ${judged ? `it ran ${own.map((e) => String(e.data.run)).join(', ')} of its own` : 'it was not judged within 5 minutes of both check slots freeing'}`);
  mustHoldFiveMinutes(ask, approval);
  proof('the reading', run?.queue ?? null);
  must(!!run?.queue && (run.queue.oldest_ms === null || run.queue.oldest_ms === 0), `${claim}, whose checks all carry, was made ${WAITED_MIN} min before the run's first pass and adds nothing to the queue's age: deep work show --json reads its queue ${JSON.stringify(run?.queue ?? null)} (${shown(ran)})`);
  must(start !== undefined, `with only ${claim}, whose checks all carry, made ${WAITED_MIN} min before, the run started no attempt on #${ISSUE} within 3 minutes of its approval; #${ISSUE}'s newest state: ${await newestStateText(w, ask)}`);
}, 40 * MIN);
