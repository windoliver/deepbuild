import { test } from 'vitest';
import { approveRace, attemptEvents, ISSUE, MIN, must, mustFail, named, openRace, plantListed, proof, waitUntil, type World } from './helpers.ts';

const SCOPE = 'work through #100 with Claude Code, one at a time, tried up to 2 times';
const SCORES = [9, 7];
const REPEATS = 'race-repeats-a-try';
const ALLOWED = 'same-try-allowed';

async function judgeSameTryRefused(w: World): Promise<void> {
  const refusedOf = async () => (await w.events()).filter((e) => e.kind === 'start.refused' && e.data.bound === 'same_try' && e.data.issue === ISSUE);
  await waitUntil(async () => (await refusedOf()).length > 0 || attemptEvents(await w.events(), 'started').length > 1, 45 * MIN, 2000);
  const starts = attemptEvents(await w.events(), 'started').map((e) => e.data);
  proof('the race attempts started', starts);
  const tryOf = (d: { agent?: unknown; model?: unknown; brief?: unknown }): string => JSON.stringify([d.agent, d.model ?? null, d.brief]);
  starts.forEach((d, i) => {
    const earlier = starts.slice(0, i).find((e) => tryOf(e) === tryOf(d));
    must(!earlier, `attempt ${String(d.attempt)} of #${ISSUE} started with the same agent ${String(d.agent)}, model ${String(d.model ?? null)} and brief ${String(d.brief)} as attempt ${String(earlier?.attempt)}: a start that differs in none of agent, model or brief is the same try`);
  });
  const refused = await refusedOf();
  proof('the refused starts', refused.map((e) => e.data));
  const reason = String(refused[0]?.data.reason ?? '');
  must(refused.length > 0, `the planted start of #${ISSUE} with its last attempt's agent, model and brief is refused by the start's bounds (start.refused, bound same_try); the record holds none, and the race's starts were ${JSON.stringify(starts)}`);
  must(/\bagent, model or brief\b/i.test(reason) && /\battempt\s*#?1\b/i.test(reason), `the refusal names the earlier attempt (attempt 1) and that the new one must differ in agent, model or brief: "${reason}"`);
}

test(named(3), async () => {
  must(plantListed(REPEATS), `packages/hub/src/plant.ts lists no planted run ${REPEATS}, the planted start this criterion names`);
  const w = await openRace({ launches: ['work'], scores: SCORES, plant: REPEATS });
  await approveRace(w, SCOPE, 2);
  await judgeSameTryRefused(w);

  must(plantListed(ALLOWED), `packages/hub/src/plant.ts lists no planted hub ${ALLOWED}`);
  const planted = await openRace({ launches: ['work'], scores: SCORES, plant: ALLOWED });
  await approveRace(planted, SCOPE, 2);
  await mustFail(`the planted hub (DEEP_HUB_PLANT=${ALLOWED})`, () => judgeSameTryRefused(planted), ['started with the same agent', 'model', 'brief']);
}, 120 * MIN);
