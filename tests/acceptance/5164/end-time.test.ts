import { test } from 'vitest';
import { approveRace, attemptEvents, ISSUE, iso, judgeBestLanded, MIN, moveHubClockPast, must, mustFail, named, openRace, plantListed, proof, waitUntil, World } from './helpers.ts';

const SCORES = [9, 7, 8];
const PLANT = 'race-starts-past-bound';

const worldEnv = World.prototype.env;
World.prototype.env = function withAStepClock(this: World): NodeJS.ProcessEnv {
  return { ...worldEnv.call(this), DEEP_HUB_TEST_CLOCK_STEPS: '1' };
};

async function approvedUntil(w: World): Promise<{ ask: string; until: string }> {
  const until = new Date(Date.now() + 5 * MIN).toISOString();
  const { ask, approval } = await approveRace(w, `work through #100 with Claude Code and Codex, one at a time, tried up to 3 times, until ${until}`, 3);
  must(approval.data.until === Date.parse(until), `the approval records the end time ${until}: ${JSON.stringify(approval.data)}`);
  const first = await waitUntil(() => w.on(ISSUE)[0], 4 * MIN, 1000);
  if (!first) throw Error(`BLOCKED: no attempt on #${ISSUE} started within 4 minutes of the approval, before its end time ${until}`);
  await moveHubClockPast(w, Date.parse(until));
  w.go(ISSUE);
  return { ask, until };
}

async function judgeNoStartPastTheEnd(w: World, until: string): Promise<void> {
  await waitUntil(async () => w.on(ISSUE).length > 1 || attemptEvents(await w.events(), 'started').length > 1 || w.merged(ISSUE), 60 * MIN, 2000);
  const starts = attemptEvents(await w.events(), 'started');
  proof('the race attempts started', starts.map((e) => e.data));
  const past = w.on(ISSUE)[1];
  must(w.on(ISSUE).length === 1 && starts.length <= 1, `the race on #${ISSUE} started attempt 2${past ? ` (${past.agent}, at ${iso(past.started)})` : ''} past its end time ${until}, before its attempt bound of 3: ${starts.length} work.attempt starts`);
}

test(named(4), async () => {
  const w = await openRace({ launches: ['gated', 'work'], scores: SCORES });
  const { until } = await approvedUntil(w);
  await judgeNoStartPastTheEnd(w, until);
  await judgeBestLanded(w, SCORES.slice(0, 1), 9, `the one PASS before the end time ${until}`, 30 * MIN);

  must(plantListed(PLANT), `packages/hub/src/plant.ts lists no planted race ${PLANT}`);
  const planted = await openRace({ launches: ['gated', 'work'], scores: SCORES, plant: PLANT });
  const end = await approvedUntil(planted);
  await mustFail(`the planted race (DEEP_HUB_PLANT=${PLANT})`, () => judgeNoStartPastTheEnd(planted, end.until), [`end time ${end.until}`]);
}, 150 * MIN);
