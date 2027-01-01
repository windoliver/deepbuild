import { test } from 'vitest';
import { asksOf, closeOf, counted, CRITERION, HOUR, ISSUES, MIN, must, newestCovered, oneAskAfterFifteenMinutes, openRefused, passFor, SECOND, startsOf, stepToForgeRead, THREE, UNCOVERED, waitUntil } from './helpers.ts';

test(CRITERION[1], async () => {
  const { run, approval } = await openRefused({ scope: THREE, issues: ISSUES.length, versions: { 'claude-code': UNCOVERED } });
  await oneAskAfterFifteenMinutes(run.w, approval, UNCOVERED);
  await passFor(run.w, 8 * HOUR, 15 * MIN);
  const asks = await asksOf(run.w, approval);
  must(asks.length === 1, counted(asks, `8 hours after the one ask, with every start still refused on ${UNCOVERED}`));
}, 240 * MIN);

test(CRITERION[2], async () => {
  const { run, approval } = await openRefused({ scope: THREE, issues: ISSUES.length, versions: { 'claude-code': UNCOVERED } });
  const ask = await oneAskAfterFifteenMinutes(run.w, approval, UNCOVERED);
  run.setVersion('claude-code', newestCovered('claude-code'));
  const tries = await waitUntil(async () => {
    const [first] = await startsOf(run.w);
    if (first) return first;
    await stepToForgeRead(run.w, 30 * SECOND);
    return undefined;
  }, 20 * MIN, 500);
  must(tries !== undefined, `no start went through in 20 minutes once claude-code was back on ${newestCovered('claude-code')}`);
  const closed = await waitUntil(() => closeOf(run.w, ask), 2 * MIN, 1000);
  const answered = (await run.w.events()).filter((e) => e.kind === 'ask.answered' && e.subject === `ask:${ask.id}`);
  must(closed !== undefined, `ask:${ask.id} is still open 2 minutes after #${String(tries.data.issue)} started; the run's asks: ${counted(await asksOf(run.w, approval), 'after the start')}`);
  must(answered.length === 0 && closed.kind !== 'ask.answered', `ask:${ask.id} closed with no answer from you, not by ${closed.kind}`);
  must(closed.log_pos > tries.log_pos, `ask:${ask.id} closed by the first start, after it: closed at ${closed.log_pos}, started at ${tries.log_pos}`);
}, 120 * MIN);
