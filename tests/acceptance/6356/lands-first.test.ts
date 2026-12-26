import { expect, test } from 'vitest';
import { history, MIN, mustFail, named, openWorld, PLANTS, started, startRun, TOTAL, waitsFor, waitUntil, type World } from './helpers.ts';

const SEVEN = 100;
const EIGHT = 101;
const NINE = 102;
const SCOPE = `work through #${SEVEN}, #${EIGHT} and #${NINE} with Claude Code, three at a time`;
const BY_SEVEN = 'export const total = 7;\n';
const BY_EIGHT = 'export const total = 8;\n';

const threeIssues = (plant?: string): Promise<World> => openWorld([
  { paths: 'src/cart/**', turn: { holds: true, files: { [TOTAL]: BY_SEVEN } } },
  { paths: TOTAL, turn: { files: { [TOTAL]: BY_EIGHT } } },
  { paths: 'docs/**', turn: { holds: true, files: { 'docs/cart.md': '# The cart\n' } } },
], plant);

async function eightWaitsForSeven(w: World): Promise<void> {
  await started(w, SEVEN);
  await started(w, NINE);
  await waitsFor(w, EIGHT, SEVEN, { row: TOTAL, pair: TOTAL });
}

test(named(1), async () => {
  const w = await threeIssues();
  await startRun(w, SCOPE);
  await eightWaitsForSeven(w);

  w.go(SEVEN);
  await waitUntil(() => w.merged(SEVEN), 20 * MIN, 1000);
  expect(w.merged(SEVEN), `#${SEVEN}'s change lands`).toBe(true);
  await started(w, EIGHT);
  const start = await waitUntil(async () => (await w.events()).find((e) => e.kind === 'start.started' && e.data.issue === EIGHT), MIN, 1000);
  const base = await w.git(w.forge.bareRepo, 'show', `${start!.data.base}:${TOTAL}`).catch((error: Error) => error.message);
  expect(base, `#${EIGHT} starts from ${start!.data.base}, a base that holds #${SEVEN}'s change to ${TOTAL}`).toBe(BY_SEVEN);

  await waitUntil(() => w.merged(EIGHT), 20 * MIN, 1000);
  expect(w.merged(EIGHT), `#${EIGHT}'s change lands`).toBe(true);
  const events = await w.events();
  console.log(history(events));
  expect(events.filter((e) => e.kind === 'landing.made' && e.data.step === 'sent_back' && e.data.issue === EIGHT).map((e) => e.data.files), `#${EIGHT} needs no conflict round`).toEqual([]);
  expect(events.filter((e) => e.kind === 'work.attempt' && e.data.step === 'started' && e.data.issue === EIGHT).length, `#${EIGHT} lands on its first attempt`).toBe(1);

  const planted = await threeIssues(PLANTS.readsNoPaths);
  await startRun(planted, SCOPE);
  await mustFail('a run that reads no planned paths', () => eightWaitsForSeven(planted), [`#${SEVEN}`, `#${EIGHT}`, TOTAL]);
  for (const n of [SEVEN, EIGHT, NINE]) await started(planted, n);
}, 90 * MIN);
