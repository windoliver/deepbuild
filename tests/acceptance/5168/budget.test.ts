import { expect, test } from 'vitest';
import { control } from '../29/h-d.ts';
import { load, withinBudget } from '../1332/helpers.ts';
import { attemptWith, MIN, named, openClaim, openWorld, pageOf, pausedRun, SECOND, WAITED, writesTheRecord, type World } from './helpers.ts';

const CLAIMS = 200;
const BUDGET_MS = 20;
const READS = 30;

const medianRead = async (w: World): Promise<number> => {
  const times: number[] = [];
  for (let i = 0; i < READS; i++) {
    const from = performance.now();
    await control(w.hub, 'work.show', {});
    times.push(performance.now() - from);
  }
  return times.sort((a, b) => a - b)[READS / 2]!;
};

test(named(5), async (ctx) => {
  const w = await openWorld([{}]);
  const ask = await pausedRun(w, 'work through #100 with Claude Code');
  const sessions: string[] = [];
  const at = Date.now() - 60 * MIN;
  await writesTheRecord(w, async (append) => {
    for (let i = 0; i < CLAIMS; i++) sessions.push((await attemptWith(append, w, { ask, issue: 1001 + i, attempt: 1, at: at + i, stretches: [{ worked: 10 * MIN, held: SECOND }] })).session);
  });
  const without = await medianRead(w);

  const oldest = Date.now() - WAITED;
  const claims: string[] = [];
  await writesTheRecord(w, async (append) => {
    for (const [i, session] of sessions.entries()) claims.push(await openClaim(append, session, oldest + i * SECOND, `.deepbuild/checks/i${1001 + i}.sh`));
  });
  const { queue, text } = pageOf(await control(w.hub, 'work.show', {}), ask);
  expect(queue, `the reading holds all ${CLAIMS} waiting claims: ${text}`).toMatchObject({ claims: CLAIMS, claim: claims[0] });
  expect(queue!.oldest_ms, 'the age of the oldest').toBeGreaterThanOrEqual(WAITED);

  const under = load();
  const reading = (await medianRead(w)) - without;
  console.log(`#5168 AC5: reading the queue for ${CLAIMS} open claims added ${reading.toFixed(2)} ms to a ${without.toFixed(2)} ms page (median of ${READS}), at a 1-minute load of ${under.toFixed(1)}`);
  withinBudget(ctx, reading, BUDGET_MS, `reading the queue for ${CLAIMS} open claims`, under);
}, 20 * MIN);
