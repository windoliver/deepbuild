import { expect, test } from 'vitest';
import { approveRunWhereClaudeAnswers, attemptsStarted, blocked, claudeAnswers, COVERED, FIRST, hangingAttempt, MIN, must, openShop, refusedCalls, refusedInARow, rowOf, SECOND, SECOND_ISSUE, stepClock, UNCOVERED, versionCalls, waitAfterRefusal, waitUntil } from './helpers.ts';

const SCOPE = `work through #${FIRST} and #${SECOND_ISSUE} with Claude Code, one at a time`;
const REFUSALS = 5;
const WAIT = waitAfterRefusal(REFUSALS);
const WATCHED = 30 * SECOND;
const SHORTEST_FIRST_WAIT = 8 * SECOND;
const LONGEST_FIRST_WAIT = 90 * SECOND;

test('#6357.5b533588 The agent goes back to a covered version. The first issue starts at the next try, as attempt 1, and the wait is 10 s again after that', async () => {
  const w = await openShop({ [FIRST]: { launches: ['hang'] }, [SECOND_ISSUE]: { launches: ['hang'] } });
  const ask = await approveRunWhereClaudeAnswers(w, SCOPE, UNCOVERED);
  await refusedInARow(w, REFUSALS);
  claudeAnswers(w, COVERED);

  const refused = refusedCalls(w).at(-1)!;
  const covered = () => versionCalls(w).find((c) => c.version === COVERED && c.at > refused.at);
  const early = await waitUntil(covered, WATCHED, 250);
  const waited = early ? early.at - refused.at : WAIT;
  must(waited >= WAIT - 2 * SECOND, `Claude Code was tried again ${waited / SECOND} s after refusal ${REFUSALS} in a row, before the next try, which is ${WAIT / SECOND} s after it`);

  await stepClock(w, WAIT);
  await waitUntil(async () => (await attemptsStarted(w, ask)).length > 0, 5 * MIN);
  const started = (await attemptsStarted(w, ask)).map((d) => ({ issue: d.issue, attempt: d.attempt }));
  expect(started, `the next try with Claude Code ${COVERED} starts #${FIRST} as attempt 1; its row reads ${await rowOf(w, ask, FIRST)}`).toEqual([{ issue: FIRST, attempt: 1 }]);

  const live = await hangingAttempt(w, FIRST);
  const before = refusedCalls(w).length;
  claudeAnswers(w, UNCOVERED);
  w.kill(live);
  const refusedAgain = await waitUntil(() => refusedCalls(w)[before], 10 * MIN, 250) ?? blocked('no start was tried after attempt 1 was killed');
  const next = await waitUntil(() => refusedCalls(w)[before + 1], LONGEST_FIRST_WAIT, 250);
  const wait = next && next.at - refusedAgain.at;
  must(wait !== undefined && wait >= SHORTEST_FIRST_WAIT && wait <= LONGEST_FIRST_WAIT, `the first refusal after a start waits 10 s again; the next try came ${wait === undefined ? `not within ${LONGEST_FIRST_WAIT / SECOND} s` : `${wait / SECOND} s after it`}`);
}, 60 * MIN);
