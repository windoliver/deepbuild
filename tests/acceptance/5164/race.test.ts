import { test } from 'vitest';
import { approveRace, attemptEvents, BASE_SCORE, ISSUE, judgeBestLanded, MIN, must, mustFail, named, openRace, plantListed, proof, raceOf, UNIT } from './helpers.ts';

const SCOPE = 'work through #100 with Claude Code and Codex, one at a time, tried up to 3 times';
const SCORES = [9, 7, 8];
const PLANT = 'race-lands-first-pass';

test(named(1), async () => {
  const w = await openRace({ launches: ['work'], scores: SCORES });
  const { ask } = await approveRace(w, SCOPE, 3);
  const tried = await judgeBestLanded(w, SCORES, 7, 'lower is better', 60 * MIN);

  const ends = attemptEvents(await w.events(), 'ended');
  for (const lost of [9, 8]) {
    must(ends.some((e) => e.data.cause === 'replaced by a better score' && e.data.score === lost), `the attempt that passed with ${lost} ${UNIT} ends replaced by a better score, carrying its score: ${JSON.stringify(ends.map((e) => e.data))}`);
  }
  const { ran, race } = await raceOf(w, ask);
  proof('the race in deep work show', race ?? null);
  must(race?.bound === 3 && race.started === 3 && race.passes === 3 && race.settled === true && race.unit === UNIT && race.better === 'lower', `deep work show --json gives #${ISSUE}'s race with bound 3, 3 started, 3 PASSes, settled, unit ${UNIT}, lower is better: ${JSON.stringify(race ?? null)} (${ran.stderr.slice(-400)})`);
  must(race.best?.score === 7 && race.base === BASE_SCORE, `the race reads its best score 7 beside the base's ${BASE_SCORE}: ${JSON.stringify(race)}`);
  const reads = new Map(((race.tries ?? []) as { score: unknown; reads: unknown }[]).map((t) => [t.score, t.reads]));
  must(reads.get(7) === 'landed' && reads.get(9) === 'replaced' && reads.get(8) === 'replaced', `the race's tries read landed for 7 and replaced for 9 and 8: ${JSON.stringify(race.tries)}; the attempts: ${JSON.stringify(tried)}`);

  must(plantListed(PLANT), `packages/hub/src/plant.ts lists no planted hub ${PLANT}`);
  const planted = await openRace({ launches: ['work'], scores: SCORES, plant: PLANT });
  await approveRace(planted, SCOPE, 3);
  await mustFail(`the planted hub (DEEP_HUB_PLANT=${PLANT})`, () => judgeBestLanded(planted, SCORES, 7, 'lower is better', 60 * MIN), ['landed attempt 1 (', `scoring 9 ${UNIT}`, `scoring 7 ${UNIT}`]);
}, 150 * MIN);
