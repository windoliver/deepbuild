import { expect, test } from 'vitest';
import { MIN, must, mustFail, SHOP, waitUntil, type World } from '../1332/helpers.ts';
import type { ClaudeSession } from '../352/helpers.ts';
import { approvedRun, EIGHT, named, noAttemptOn, open, SEVEN, startedOn, stillLives, waitsForYourSession, yourSession } from './helpers.ts';

const SCOPE = `work through #${SEVEN} and #${EIGHT} with Claude Code, two at a time`;
const readsOfTheSet = (w: World, since: number): number =>
  w.forge.calls.filter((c) => c.at >= since && c.method === 'GET' && c.path === `/repos/${SHOP}/issues/${SEVEN}/dependencies/blocked_by`).length;

interface Restarted { w: World; yours: ClaudeSession; run: string; since: number }
async function restartedWhileItWaits(plant?: string): Promise<Restarted> {
  const w = await open(plant);
  const yours = await yourSession(w, `issue-${SEVEN}`);
  const run = await approvedRun(w, SCOPE);
  const further = await waitUntil(async () => startedOn(await w.events(), EIGHT).length > 0, 20 * MIN);
  must(further === true, `BLOCKED: the run started no attempt on #${EIGHT}`);
  await waitsForYourSession(w, run, SEVEN, yours);
  await w.restartHub();
  return { w, yours, run, since: Date.now() };
}
async function nothingStartsAcrossIt({ w, yours, run, since }: Restarted): Promise<void> {
  const passed = await waitUntil(() => w.on(SEVEN).length > 0 || readsOfTheSet(w, since) >= 2, 15 * MIN);
  must(passed === true, 'BLOCKED: the restarted hub never read the set from the forge twice');
  await noAttemptOn(w, SEVEN, yours);
  await waitsForYourSession(w, run, SEVEN, yours);
  await stillLives(w, yours);
}

test(named(6), async () => {
  await nothingStartsAcrossIt(await restartedWhileItWaits());

  const planted = await restartedWhileItWaits('runs-open-before-map');
  const early = await waitUntil(() => planted.w.on(SEVEN)[0], 15 * MIN);
  expect(early, `the planted hub started nothing on #${SEVEN}, so it proves nothing`).toBeDefined();
  await mustFail('a hub that opens its runs before the map', () => nothingStartsAcrossIt(planted), [`#${SEVEN}`]);
}, 75 * MIN);
