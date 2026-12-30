import { test } from 'vitest';
import { approveRunWhereClaudeAnswers, attemptsStarted, blocked, COVERED, FIRST, hangingAttempt, MIN, must, openShop, refusedInARow, rowOf, SECOND_ISSUE, UNCOVERED, waitUntil } from './helpers.ts';

const SCOPE = `work through #${FIRST} and #${SECOND_ISSUE} with Claude Code and Codex, two at a time`;
const REFUSALS = 6;
const WELL_BEFORE_THE_NEXT_TRY = 3 * MIN;

test("#6357.91c0c3d7 With two approved agents, one on a version its facts don't cover, the issues whose turn is the other agent's start as they do today", async () => {
  const w = await openShop({ [FIRST]: { launches: ['hang'] }, [SECOND_ISSUE]: { launches: ['hang'] } });
  const ask = await approveRunWhereClaudeAnswers(w, SCOPE, COVERED, UNCOVERED);
  const live = await hangingAttempt(w, FIRST);
  if (live.agent !== 'claude-code') blocked(`#${FIRST}'s attempt 1 is ${live.agent}'s, so its next turn is not Codex's`);
  await refusedInARow(w, REFUSALS);

  w.kill(live);
  const next = await waitUntil(async () => (await attemptsStarted(w, ask)).find((d) => d.issue === FIRST && d.attempt === 2), WELL_BEFORE_THE_NEXT_TRY);
  must(next?.agent === 'codex', `it is Codex's turn on #${FIRST}, and Claude Code ${UNCOVERED} is what waits; ${next ? `attempt 2 started in ${String(next.agent)}` : `no attempt 2 started within ${WELL_BEFORE_THE_NEXT_TRY / MIN} min`}, and #${FIRST}'s row reads ${await rowOf(w, ask, FIRST)}`);
}, 60 * MIN);
