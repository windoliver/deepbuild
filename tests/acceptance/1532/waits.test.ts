import { afterEach, expect, it } from 'vitest';
import { continuesOf, failureOf, sessionsWaitForTheReset } from './judge.ts';
import { cleanup, MINUTE, world } from './world.ts';

afterEach(cleanup, 2 * MINUTE);

const FIVE = ['folder-1', 'folder-2', 'folder-3', 'folder-4', 'folder-5'];

it('AC1 #1532.c4b26fde five Claude Code sessions on one account stop with error rate_limit while its 5-hour reading is 100% used and resets in 2 h: one task opens, no continue is recorded, and all five resume within 60 s of the reset', async () => {
  await sessionsWaitForTheReset(await world(), FIVE, 100);
}, 5 * MINUTE);

it('AC1 #1532.c4b26fde a hub that continues one of the five before the reset (DEEP_HUB_PLANT=continues-before-reset) fails, naming the session', async () => {
  const w = await world({ plant: 'continues-before-reset' });
  const failure = await failureOf(() => sessionsWaitForTheReset(w, FIVE, 100));
  const named = /session ([0-9a-f-]{36}) was continued before the reset/.exec(failure)?.[1];
  expect(named, `the judgment fails on the planted hub, naming the session it continued: ${failure || 'it passed'}`).toBeDefined();
  expect(await continuesOf(w, named!), `the session the failure names, ${named}, is one the planted hub continued`).not.toEqual([]);
}, 5 * MINUTE);

it('AC2 #1532.36eaa405 the same stop with the last reading at 97%, since the request that crossed the limit never reported, also waits for the reset', async () => {
  await sessionsWaitForTheReset(await world(), ['folder-1'], 97);
}, 5 * MINUTE);

it('AC2 #1532.36eaa405 the same stop with the last reading at 95%, the share as drafted, also waits for the reset', async () => {
  await sessionsWaitForTheReset(await world(), ['folder-1'], 95);
}, 5 * MINUTE);
