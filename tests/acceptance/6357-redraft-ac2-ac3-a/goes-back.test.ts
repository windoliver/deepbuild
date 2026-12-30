import { expect, test } from 'vitest';
import { MIN, must, waitUntil } from '../1332/helpers.ts';
import { ask, CRITERION, hanging, ISSUES, need, open, rowText, SECOND, startedAttempts, UNCOVERED, type Scene, type Try } from './helpers.ts';

const FIRST = ISSUES[0];
const SCOPE = `work through ${ISSUES.map((n) => `#${n}`).join(', ')} with Claude Code, one at a time`;
const LONGEST_WAIT = 5 * MIN;
const TRIES_TO_LONGEST_WAIT = 5;
const FIRST_WAIT = 10 * SECOND;
const PROBE_START = SECOND;

async function refusedUntilTheLongestWait(): Promise<Scene> {
  const s = await open();
  s.claude.leaveFacts();
  const approve = await ask(s.w, SCOPE);
  let before = s.claude.tries().length;
  await approve();
  need(await waitUntil(() => s.claude.tries()[before], 5 * MIN, 100), `the run never asked claude-code on ${UNCOVERED} for its version`);
  need(await waitUntil(async () => (await s.w.events()).find((e) => e.kind === 'start.refused' && String(e.data.reason).includes(UNCOVERED)), MIN), `the record holds no refused start naming ${UNCOVERED}`);
  for (let n = 1; n <= TRIES_TO_LONGEST_WAIT; n++) {
    before = s.claude.tries().length;
    need(await s.clock.stepUntil(() => s.claude.tries()[before], LONGEST_WAIT), `no try ${n + 1} came within ${LONGEST_WAIT / MIN} min of the one before`);
  }
  return s;
}
async function theNextTry({ clock, claude }: Scene): Promise<Try | undefined> {
  return clock.stepUntil(() => claude.tries().find((t) => t.version !== UNCOVERED), LONGEST_WAIT + MIN);
}

test(`${CRITERION.back}: the start`, async () => {
  const s = await refusedUntilTheLongestWait();
  s.claude.goBack();
  const early = await waitUntil(async () => (await startedAttempts(s.w))[0], 30 * SECOND);
  must(early === undefined, `#${early?.issue} started as attempt ${early?.attempt} at once, not at the next try, which was minutes away after ${TRIES_TO_LONGEST_WAIT + 1} refusals of ${UNCOVERED}`);

  const tried = await theNextTry(s);
  must(tried !== undefined, `claude-code is on a covered version again and no try came in ${LONGEST_WAIT / MIN} min: #${FIRST}'s row is ${await rowText(s.w, FIRST)}`);
  await waitUntil(async () => (await startedAttempts(s.w)).length > 0, 3 * MIN);
  expect(await startedAttempts(s.w), `the next try starts #${FIRST}, the first issue, as attempt 1, and no other in its one slot`).toEqual([{ issue: FIRST, attempt: 1, agent: 'claude-code' }]);
}, 30 * MIN);

test(`${CRITERION.back}: the wait after it`, async () => {
  const s = await refusedUntilTheLongestWait();
  s.claude.goBack();
  need(await theNextTry(s), 'claude-code went back to a covered version and no try came');
  const attempt = await hanging(s.w, need(await waitUntil(() => s.w.launches()[0], 3 * MIN), 'the try on the covered version started no agent'));

  s.claude.leaveFacts();
  const before = s.claude.tries().length;
  s.w.kill(attempt);
  const refused = need(await waitUntil(() => s.claude.tries()[before], 5 * MIN, 100), `the run never tried again once attempt 1 on #${attempt.issue} was killed`);
  const again = (): Try | undefined => s.claude.tries()[before + 1];
  if (!(await waitUntil(again, 5 * SECOND, 100))) await s.clock.step();
  const next = await waitUntil(again, MIN, 100);
  must(next !== undefined, `the wait is not 10 s again after a start: no try came within ${Math.round((s.clock.hubTime(Date.now()) - s.clock.hubTime(refused.at)) / SECOND)} s of the first refusal after it`);
  const waited = s.clock.hubTime(next.at) - s.clock.hubTime(refused.at);
  must(waited >= FIRST_WAIT - PROBE_START, `the first wait after a start is 10 s, and claude-code on ${UNCOVERED} was asked for its version again after ${(waited / SECOND).toFixed(1)} s`);
}, 30 * MIN);
