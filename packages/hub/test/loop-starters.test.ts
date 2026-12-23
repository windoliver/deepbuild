// #965 starts the blind suite doesn't drive: your words sent from the app while a loop's turn runs start the journey at
// that turn's green stop, and a session that ends while its journey is held starts it. Through the real hub and
// deep-hook, on #965's acceptance world (tests/acceptance/965/helpers.ts).
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, expect, it } from 'vitest';
import {
  allEvents, cleanup, failureOf, heldOf, journeysOn, judgedAt, landing, opened, runStarted, shownHeld, startHub, stopHub, world,
  Clock, J, Session, TASK, WAKE_LINE, type Ev,
} from '../../../tests/acceptance/965/helpers.ts';
import { approveChecks } from './approve-checks.js';
import { client } from './hub.js';

afterEach(cleanup, 60_000);

async function begin(plant?: string) {
  const w = await world();
  const hub = await startHub(w, plant);
  await approveChecks(w.root, w.home, w.repo);
  const clock = new Clock(hub);
  const s = new Session(w, clock);
  await s.start();
  await s.typed(TASK);
  await opened(hub, s);
  await s.stop('I will keep the cart total right in a loop.');
  return { hub, s, clock };
}

/** AC1's /loop session, with the app's words in its second turn: that turn's stop starts the journey, and the third holds again. */
async function loop(plant?: string): Promise<void> {
  const { hub, s, clock } = await begin(plant);
  try {
    const snaps: Record<string, string | undefined> = {};
    for (let k = 1; k <= 3; k++) {
      await s.scheduled('/loop keep the cart total right');
      await s.editCart(k);
      if (k === 2) await (await client(hub.socket, readFileSync(join(hub.root, 'app', 'hub.token'), 'utf8').trim(), 'app'))('session.note', { session: s.id, text: 'Keep the rounding in one place.', request: `r${Date.now()}` });
      await s.wakeup(60);
      const seen = await s.stop(`Pass ${k}: the cart rounds each line.`);
      const { stop } = await judgedAt(hub, s, k, seen);
      snaps[`S${k}`] = stop.snapshot;
      let events: Ev[];
      if (k === 2) {
        events = await runStarted(hub, stop.snapshot);
        expect(journeysOn(events, stop.snapshot).map((x) => String(x.data.lane)), 'stop 2: your words in the loop\'s turn start the journey at its green stop, on S2').toEqual(['slow']);
        expect(heldOf(events, J, snaps.S1)?.started_by, `stop 2: the held place starts by your words: ${shownHeld(events)}`).toBe('words');
      } else {
        await landing();
        events = await allEvents(hub);
        expect(journeysOn(events, stop.snapshot), `stop ${k}: a loop's turn with none of your words holds the journey`).toEqual([]);
        expect(seen.line, `stop ${k}: its line names the held journey`).toContain(WAKE_LINE);
      }
      if (k < 3) await clock.pass(seen.at + 55_000 - clock.now());
    }
  } finally {
    await stopHub(hub);
  }
}

it('your words sent from the app while a loop\'s turn runs start the journey at its stop; the next turn holds again', async () => {
  await loop();
}, 420_000);

it('(wrong program) a runner that counts your words only when they start a turn (DEEP_HUB_PLANT=words-only-at-turn-start) fails at stop 2', async () => {
  const failure = await failureOf(() => loop('words-only-at-turn-start'));
  expect(failure, 'a runner that misses the app\'s words mid-turn must fail').toContain('stop 2');
}, 420_000);

it('a session that ends while its journey waits for the loop starts the journey', async () => {
  const { hub, s } = await begin();
  try {
    await s.scheduled('/loop keep the cart total right');
    await s.editCart(1);
    await s.wakeup(60);
    const seen = await s.stop('Pass 1: the cart rounds each line.');
    const { stop } = await judgedAt(hub, s, 1, seen);
    await landing();
    expect(journeysOn(await allEvents(hub), stop.snapshot), 'the turn scheduled its next wake-up, so the journey waits').toEqual([]);
    await s.hook('SessionEnd', { reason: 'prompt_input_exit' });
    const events = await runStarted(hub, stop.snapshot);
    expect(journeysOn(events, stop.snapshot).map((x) => String(x.data.lane)), 'the session ended, and its wake-up with it: the journey starts on S1').toEqual(['slow']);
    expect(heldOf(events, J, stop.snapshot)?.started_by, `the held place starts as the loop paused: ${shownHeld(events)}`).toBe('loop_paused');
  } finally {
    await stopHub(hub);
  }
}, 420_000);
