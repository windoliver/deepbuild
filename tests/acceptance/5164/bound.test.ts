import { test } from 'vitest';
import { approveRace, attemptEvents, ISSUE, iso, judgeBestLanded, MIN, must, mustFail, named, openRace, plantListed, proof, raceOf, waitUntil, type World } from './helpers.ts';

const SCOPE = 'work through #100 with Claude Code and Codex, one at a time, tried up to 2 times';
const SCORES = [9, 7, 8];
const PLANT = 'race-starts-past-bound';

async function judgeNoStartPastTheBound(w: World, ask: string): Promise<void> {
  const settled = async () => w.merged(ISSUE) && w.state(ISSUE) === 'closed' && (await raceOf(w, ask)).race?.settled === true;
  await waitUntil(async () => w.on(ISSUE).length > 2 || attemptEvents(await w.events(), 'started').length > 2 || (await settled()), 60 * MIN, 2000);
  const starts = attemptEvents(await w.events(), 'started');
  proof('the race attempts started', starts.map((e) => e.data));
  const past = w.on(ISSUE)[2];
  must(w.on(ISSUE).length <= 2 && starts.length <= 2, `the race on #${ISSUE} started attempt 3${past ? ` (${past.agent}, at ${iso(past.started)})` : ''} past its attempt bound of 2, tried up to 2 times: ${starts.length} work.attempt starts, ${w.on(ISSUE).length} agents started`);
  must(await settled(), `the race on #${ISSUE} settles once its 2 attempts have ended, and its best PASS lands`);
}

test(named(4), async () => {
  const w = await openRace({ launches: ['work'], scores: SCORES });
  const { ask } = await approveRace(w, SCOPE, 2);
  await judgeNoStartPastTheBound(w, ask);
  await judgeBestLanded(w, SCORES.slice(0, 2), 7, 'the best of the 2 attempts the bound allows', 5 * MIN);

  must(plantListed(PLANT), `packages/hub/src/plant.ts lists no planted race ${PLANT}`);
  const planted = await openRace({ launches: ['work'], scores: SCORES, plant: PLANT });
  const approved = await approveRace(planted, SCOPE, 2);
  await mustFail(`the planted race (DEEP_HUB_PLANT=${PLANT})`, () => judgeNoStartPastTheBound(planted, approved.ask), ['attempt bound of 2']);
}, 150 * MIN);
