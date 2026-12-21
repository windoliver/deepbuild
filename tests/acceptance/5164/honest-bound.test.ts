import { test } from 'vitest';
import { approveRace, ISSUE, judgeBestLanded, MIN, must, mustFail, named, openRace, plantListed, proof, raceOf, UNIT, type Tried } from './helpers.ts';

const SCOPE = 'work through #100 with Claude Code and Codex, one at a time, tried up to 3 times';
const SCORES = [9, 2, 8];
const BOUND = 5;
const PLANT = 'honest-bound-ignored';
const WHY = `2 ${UNIT} is past the honest bound of ${BOUND} ${UNIT}, so the best PASS within it, 8 ${UNIT}, lands`;

test(named(2), async () => {
  const w = await openRace({ launches: ['work'], scores: SCORES, honestBound: BOUND });
  const { ask } = await approveRace(w, SCOPE, 3);
  const tried = await judgeBestLanded(w, SCORES, 8, WHY, 60 * MIN);

  const past = tried.find((t: Tried) => t.score === 2);
  const judged = (await w.events()).filter((e) => e.kind === 'landing.made' && e.data.pr === past?.pr && e.data.step === 'judged');
  proof('the judgement of the attempt past its honest bound', judged.map((e) => e.data));
  must(past?.pr !== undefined && judged.some((e) => e.data.outcome === 'INVALID'), `the attempt scoring 2 ${UNIT}, ${JSON.stringify(past ?? null)}, is judged INVALID on its merge with main: ${JSON.stringify(judged.map((e) => e.data))}`);
  const { race } = await raceOf(w, ask);
  const row = ((race?.tries ?? []) as { score: unknown; verdict: unknown; reads: unknown; why: unknown }[]).find((t) => t.score === 2);
  proof('the attempt past its honest bound in deep work show', row ?? null);
  must(row?.verdict === 'INVALID' && row.reads === 'INVALID' && typeof row.why === 'string' && row.why.includes(`2 ${UNIT}`) && row.why.includes(`${BOUND} ${UNIT}`), `deep work show --json reads #${ISSUE}'s attempt scoring 2 ${UNIT} INVALID, naming the reading 2 ${UNIT} and the bound ${BOUND} ${UNIT}: ${JSON.stringify(race ?? null)}`);

  must(plantListed(PLANT), `packages/hub/src/plant.ts lists no planted hub ${PLANT}`);
  const planted = await openRace({ launches: ['work'], scores: SCORES, honestBound: BOUND, plant: PLANT });
  await approveRace(planted, SCOPE, 3);
  await mustFail(`the planted hub (DEEP_HUB_PLANT=${PLANT})`, () => judgeBestLanded(planted, SCORES, 8, WHY, 60 * MIN), ['landed attempt 2 (', `scoring 2 ${UNIT}`, `honest bound of ${BOUND} ${UNIT}`]);
}, 150 * MIN);
