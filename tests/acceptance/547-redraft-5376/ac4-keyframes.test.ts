import { afterAll, beforeAll, expect, it } from 'vitest';
import { CACHE_BUDGET, FUEL_BUDGET, KEYFRAME_STEPS, STEPS } from './match.ts';
import { ID, builtLogic, cacheBytes, ended, fmt, playedMatch, seekLine, seekPass, shown, type Played } from './helpers.ts';

let played: Played | undefined;

beforeAll(async () => {
  played = await playedMatch(await builtLogic());
}, 1_800_000);

afterAll(async () => {
  await ended(played);
}, 120_000);

it(`${ID} each of 20 seeded seeks into the recorded 72,000-step 300-unit match at 30 Hz restores a keyframe at most 10 s of play back, under the 512 MiB cache budget, and lands on the straight run's state`, async () => {
  const p = played!;
  console.log(`${ID} the match's step fuel over ${fmt(p.fuel.steps)} steps: least ${fmt(p.fuel.least)}, mean ${fmt(Math.round(p.fuel.mean))}, most ${fmt(p.fuel.most)}, against budget.fuel ${fmt(FUEL_BUDGET)}`);
  expect(p.failedAt, `the match runs every step without a trap; it failed at step ${p.failedAt}`).toBeNull();
  expect(p.fuel.steps, 'the match records each of its steps').toBe(STEPS);

  const kept = cacheBytes(p.cache);
  console.log(`${ID} the cache holds ${fmt(kept)} bytes of keyframes after the match, against its ${fmt(CACHE_BUDGET)}-byte budget`);
  expect(kept, `the keyframes the cache holds stay within its ${fmt(CACHE_BUDGET)}-byte budget`).toBeLessThanOrEqual(CACHE_BUDGET);

  const seeks = await seekPass(p);
  for (const s of seeks) console.log(`${ID} ${seekLine(s)}`);
  expect(seeks.filter((s) => s.reply['ok'] !== true).map((s) => `seek ${s.n} to step ${fmt(s.to)}: ${shown(s.reply)}`), 'every seek is answered').toEqual([]);
  expect(seeks.filter((s) => !(s.from <= s.to + 1 && s.rerun <= KEYFRAME_STEPS)).map(seekLine),
    `each seek restores a keyframe at most ${KEYFRAME_STEPS} steps, 10 s of play, before it`).toEqual([]);
  expect(seeks.filter((s) => JSON.stringify(s.hash) !== JSON.stringify(p.straight.get(s.to)))
    .map((s) => `seek ${s.n} to step ${fmt(s.to)} gives ${shown(s.hash)}, the straight run ${shown(p.straight.get(s.to))}`),
  'each seek lands on the full-state hash the straight run had at its step').toEqual([]);
});
