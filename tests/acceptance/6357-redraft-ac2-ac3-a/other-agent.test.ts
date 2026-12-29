import { expect, test } from 'vitest';
import { MIN, must, waitUntil, type Launch } from '../1332/helpers.ts';
import { ask, CRITERION, hanging, ISSUES, need, open, rowText, startedAttempts, UNCOVERED, type Scene } from './helpers.ts';

const [FIRST, SECOND_ISSUE, THIRD] = ISSUES;
const SCOPE = `work through ${ISSUES.map((n) => `#${n}`).join(', ')} with Claude Code and Codex, one at a time`;

async function startsInItsTurn({ w }: Scene, issue: number): Promise<Launch> {
  const launch = await waitUntil(() => w.on(issue)[0], 4 * MIN);
  must(launch !== undefined, `#${issue} never started: its turn is claude-code's, on a covered version, and only codex is on ${UNCOVERED}; its row is ${await rowText(w, issue)}`);
  return hanging(w, launch);
}

test(CRITERION.other, async () => {
  const s = await open();
  const approve = await ask(s.w, SCOPE);
  await approve();
  const first = await hanging(s.w, need(await waitUntil(() => s.w.on(FIRST)[0], 5 * MIN), `the run never started #${FIRST}`));

  s.codex.leaveFacts();
  s.w.kill(first);
  const second = await startsInItsTurn(s, SECOND_ISSUE);
  s.w.kill(second);
  await startsInItsTurn(s, THIRD);

  need((await s.w.events()).find((e) => e.kind === 'start.refused' && e.data.agent === 'codex' && String(e.data.reason).includes(UNCOVERED)), `the record holds no refused start of codex on ${UNCOVERED}, so nothing waited beside them`);
  await waitUntil(async () => (await startedAttempts(s.w)).length >= ISSUES.length, MIN);
  expect(await startedAttempts(s.w), "each issue starts once, as attempt 1 in claude-code, and codex's turns start nothing").toEqual(ISSUES.map((issue) => ({ issue, attempt: 1, agent: 'claude-code' })));
}, 30 * MIN);
