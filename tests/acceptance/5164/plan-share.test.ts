import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { test } from 'vitest';
import { control } from '../29/h-d.ts';
import { approveRace, attemptEvents, ISSUE, iso, judgeBestLanded, MIN, must, mustFail, named, openRace, plantListed, proof, waitUntil, type World } from './helpers.ts';

const SHARE = 50;
const BELOW = 5;
const PAST = 60;
const SCOPE = `work through #100 with Claude Code and Codex, one at a time, up to ${SHARE}% of each plan window, tried up to 3 times`;
const SCORES = [9, 7, 8];
const LAUNCHES = ['work', 'gated', 'work'];
const PLANT = 'race-starts-past-bound';
const CLAUDE_ACCOUNT = '51640a0a-5164-4164-8164-516451645164';
const CODEX_ACCOUNT = '51640b0b-5164-4164-8164-516451645164';

function signInBothAgents(w: World): void {
  const claude = { oauthAccount: { accountUuid: CLAUDE_ACCOUNT }, projects: {} };
  const codex = { tokens: { account_id: CODEX_ACCOUNT } };
  for (const [path, content] of [['.claude.json', claude], ['.claude/.claude.json', claude], ['.codex/auth.json', codex], ['.codex/.codex/auth.json', codex]] as const) {
    mkdirSync(dirname(join(w.home, path)), { recursive: true });
    writeFileSync(join(w.home, path), `${JSON.stringify(content)}\n`, { mode: 0o600 });
  }
}

async function reportBothWindows(w: World, used: number, resets: number): Promise<void> {
  const resets_at = Math.floor(resets / 1000);
  await control(w.hub, 'windows.report', { agent: 'claude-code', account: CLAUDE_ACCOUNT, rate_limits: { five_hour: { used_percentage: used, resets_at } } });
  await control(w.hub, 'windows.report', { agent: 'codex', account: CODEX_ACCOUNT, rate_limits: { limit_id: 'codex', primary: { used_percent: used, window_minutes: 300, resets_at } } });
}

async function reachTheShareWhileAttemptTwoRuns(w: World): Promise<void> {
  const resets = Date.now() + 300 * MIN;
  signInBothAgents(w);
  await reportBothWindows(w, BELOW, resets);
  const { approval } = await approveRace(w, SCOPE, 3);
  must(approval.data.plan_share === SHARE, `the approval records a plan share of ${SHARE}: ${JSON.stringify(approval.data)}`);
  const second = await waitUntil(() => w.on(ISSUE)[1], 45 * MIN, 1000);
  must(second !== undefined, `with both plan windows ${BELOW}% used, below the share, the race on #${ISSUE} starts attempt 2 within 45 minutes: ${w.on(ISSUE).length} agents started`);
  await reportBothWindows(w, PAST, resets);
  w.go(ISSUE);
}

async function judgeNoStartPastTheShare(w: World): Promise<void> {
  await waitUntil(async () => w.on(ISSUE).length > 2 || attemptEvents(await w.events(), 'started').length > 2 || w.merged(ISSUE), 60 * MIN, 2000);
  const starts = attemptEvents(await w.events(), 'started');
  proof('the race attempts started', starts.map((e) => e.data));
  const past = w.on(ISSUE)[2];
  must(w.on(ISSUE).length <= 2 && starts.length <= 2, `the race on #${ISSUE} started attempt 3${past ? ` (${past.agent}, at ${iso(past.started)})` : ''} past its plan share of ${SHARE}%, with Claude Code's and Codex's plan windows both ${PAST}% used: ${starts.length} work.attempt starts, ${w.on(ISSUE).length} agents started`);
}

test(named(4), async () => {
  const w = await openRace({ launches: LAUNCHES, scores: SCORES });
  await reachTheShareWhileAttemptTwoRuns(w);
  await judgeNoStartPastTheShare(w);
  await judgeBestLanded(w, SCORES.slice(0, 2), 7, 'the best PASS once the plan share is reached and the attempt still running has finished', 30 * MIN);

  must(plantListed(PLANT), `packages/hub/src/plant.ts lists no planted race ${PLANT}`);
  const planted = await openRace({ launches: LAUNCHES, scores: SCORES, plant: PLANT });
  await reachTheShareWhileAttemptTwoRuns(planted);
  await mustFail(`the planted race (DEEP_HUB_PLANT=${PLANT})`, () => judgeNoStartPastTheShare(planted), [`plan share of ${SHARE}%`]);
}, 240 * MIN);
