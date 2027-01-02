import { afterEach, expect, it } from 'vitest';
import { allEvents, cleanup, failureOf, heldOf, J, journeysOn, judgedAt, settle, shownHeld } from '../965/helpers.ts';
import { fastLaneEnded, inLoopSession, RECORDED_MS, STARTS_WITHIN_MS, TEST_MS } from './world.ts';

const AC1 = '#965.2723aec9';
const WAKE_UP_S = 60;
const WAITS_FOR_WAKE_UP = '1 check waits for the loop · wake-up';
const CLEANUP_MS = 60_000;

afterEach(cleanup, CLEANUP_MS);

async function threeScheduledTurns(plant?: string): Promise<void> {
  await inLoopSession({ plant }, async ({ hub, clock, session }) => {
    const snapshots: string[] = [];
    for (const turn of [1, 2, 3]) {
      await session.scheduled('/loop keep the cart total right');
      await session.editCart(turn);
      if (turn < 3) await session.wakeup(WAKE_UP_S);
      const wakesAt = clock.now() + WAKE_UP_S * 1000;
      const seen = await session.stop(`Pass ${turn} is done.`);
      const { stop } = await judgedAt(hub, session, turn, seen);
      const snapshot = stop.snapshot!;
      snapshots.push(snapshot);
      const fastEnd = await fastLaneEnded(hub, stop.claim);

      if (turn === 3) {
        const events = await settle(hub, (all) => journeysOn(all, snapshot).length > 0, STARTS_WITHIN_MS);
        const journeys = journeysOn(events, snapshot);
        expect(journeys.length, `stop 3: the turn that schedules no wake-up starts the journey on its own snapshot; held places: ${shownHeld(events)}`).toBe(1);
        expect(journeys[0]!.ts, 'stop 3: the journey starts once the fast-lane checks have ended').toBeGreaterThanOrEqual(fastEnd.ts);
        continue;
      }

      const events = await settle(hub, (all) => journeysOn(all, snapshot).length > 0 || heldOf(all, J, snapshot)?.reason === 'wake-up', RECORDED_MS);
      expect(journeysOn(events, snapshot).length, `stop ${turn}: no journey runs on its snapshot, since the next wake-up comes in 60 s`).toBe(0);
      expect(seen.block, `stop ${turn}: its reply ends the turn`).toBeUndefined();
      expect(seen.line, `stop ${turn}: its line names the held check and why`).toContain(WAITS_FOR_WAKE_UP);
      expect(stop.held?.ts ?? 0, `stop ${turn}: its reply comes once its fast-lane checks have ended`).toBeGreaterThanOrEqual(fastEnd.ts);
      expect(stop.held?.data.slow, `stop ${turn}: it is held for its fast-lane checks alone`).toBe(0);
      expect(heldOf(events, J, snapshot), `stop ${turn}: the record holds the journey's place on its snapshot; held places: ${shownHeld(events)}`).toMatchObject({ reason: 'wake-up', started_at: null, started_by: null, replaced_by: null });
      await clock.pass(wakesAt - clock.now());
    }

    const [first, second] = snapshots as [string, string];
    await settle(hub, (all) => heldOf(all, J, second)?.started_by != null, RECORDED_MS);
    const events = await allEvents(hub);
    expect(new Set(snapshots).size, 'each turn changes src/cart.ts, so each stop has its own snapshot').toBe(3);
    expect(heldOf(events, J, first), `stop 2: its snapshot takes the held place of stop 1; held places: ${shownHeld(events)}`).toMatchObject({ started_at: null, started_by: null, replaced_by: second });
    expect(heldOf(events, J, second), `stop 3: the held place of stop 2 is started by loop_paused; held places: ${shownHeld(events)}`).toMatchObject({ started_at: expect.any(Number), started_by: 'loop_paused', replaced_by: null });
    expect([first, second].map((snapshot) => journeysOn(events, snapshot).length), 'stop 3: still no journey ran on the first two snapshots').toEqual([0, 0]);
  });
}

it(`${AC1}: a /loop session's journey waits through two turns that schedule a wake-up and starts at the third, which schedules none (redraft b)`, async () => {
  await threeScheduledTurns();
}, TEST_MS);

it(`${AC1}: a runner that starts slow checks at every green stop fails at stop 1 (redraft b)`, async () => {
  expect(await failureOf(() => threeScheduledTurns('starts-on-every-green-stop')), 'the planted runner must fail, naming stop 1').toMatch(/^stop 1: no journey runs on its snapshot/);
}, TEST_MS);

it(`${AC1}: a runner that holds every loop check fails at stop 3 (redraft b)`, async () => {
  expect(await failureOf(() => threeScheduledTurns('holds-every-loop-check')), 'the planted runner must fail, naming stop 3').toMatch(/^stop 3: the turn that schedules no wake-up starts the journey/);
}, TEST_MS);
