import { test } from 'vitest';
import { asksOf, blocked, counted, CRITERION, MIN, must, openRefused, passFor, refusedIn, SECOND, UNCOVERED, waitUntil } from './helpers.ts';

const SCOPE = 'work through #100 and #101 with Codex and Claude Code, two at a time';

test(CRITERION[3], async () => {
  const { run, approval } = await openRefused({ scope: SCOPE, issues: 2, versions: { 'claude-code': UNCOVERED }, plan: { 100: { launches: ['replaced', 'hang'] }, 101: { launches: ['hang'] } } });
  const w = run.w;
  const live = await waitUntil(() => w.on(101).find((l) => l.agent === 'codex' && l.hanging !== undefined), 10 * MIN);
  if (!live) blocked(`#101's attempt in Codex never got to the middle of its turn: ${JSON.stringify(w.launches(true)).slice(0, 1200)}`);
  const refused = await waitUntil(async () => (await refusedIn(w, 'claude-code')).length > 0, 10 * MIN);
  if (!refused) blocked(`#100's second attempt, Claude Code's turn, was never refused on ${UNCOVERED}: ${w.hub.stderr().slice(-600)}`);
  await passFor(w, 20 * MIN, 30 * SECOND);
  const asks = await asksOf(w, approval);
  must(asks.length === 0, counted(asks, `20 minutes after Claude Code ${UNCOVERED} was refused, while Codex's attempt on #101 is live`));
  const still = w.on(101).find((l) => l.pid === live.pid);
  must(still !== undefined && still.ended === undefined, `Codex's attempt on #101 is live: ${JSON.stringify(still)}`);
  must((await refusedIn(w, 'claude-code')).length > 0, `Claude Code stays refused on ${UNCOVERED}`);
}, 90 * MIN);
