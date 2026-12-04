import { readFileSync, writeFileSync } from 'node:fs';
import { afterEach, expect, it } from 'vitest';
import {
  allEvents, begin, cleanup, Clock, failureOf, journeysOn, judgedAt, landing, runStarted, Session, settle, shownHeld, startHub, stopHub, world,
  SECOND, TASK, WAKE_LINE, type Ev, type Hub, type Line, type Run,
} from '../965/helpers.ts';

afterEach(cleanup, 60_000); // deadline: stopping a test's hub and its sessions' processes fits in a minute; past that cleanup fails instead of hanging

type Second = 'deep_claim' | 'gh pr create' | 'words';

const LOOP_PROMPT = '/loop keep the cart total right';
const PR_ASK = `${TASK}, and open a pull request for it`;
const TYPED_MID_TURN = 'Keep the rounding in one place.';
const STARTER: Record<Second, string> = {
  'deep_claim': 'deep_claim, the claim',
  'gh pr create': 'gh pr create, the claim',
  'words': 'your words typed mid-turn, with no claim,',
};

const laneOf = (e: Ev): string => String(e.data.lane);

async function openedBy(hub: Hub, s: Session, text: string): Promise<string> {
  const taskOf = (events: readonly Ev[]): string | undefined => {
    const ask = events.find((e) => e.kind === 'user.ask' && e.session === s.id && e.data.text === text);
    const ref = Array.isArray(ask?.data.tasks) && ask!.data.tasks.length === 1 ? String(ask!.data.tasks[0]) : undefined;
    return ref !== undefined && events.some((e) => e.kind === 'definition.locked' && e.data.task_ref === ref) ? ref : undefined;
  };
  const ref = taskOf(await settle(hub, (events) => taskOf(events) !== undefined, 180_000)); // deadline: a typed ask's definition locks within seconds; three minutes covers a loaded machine
  if (!ref) throw Error(`BLOCKED: the typed ask "${text}" opened no task with a locked definition within 180 s; the hub's stderr ends ${JSON.stringify(hub.stderr().slice(-1200))}`);
  return ref;
}

async function sessionAsking(ask: string, plant: string | undefined): Promise<Run> {
  if (ask === TASK) return begin({ plant });
  const w = await world();
  const handed = JSON.parse(readFileSync(w.drafts, 'utf8')) as { drafts: Line[] };
  const drafts = [...handed.drafts, ...handed.drafts.filter((d) => d.ask === TASK).map((d) => ({ ...d, ask }))];
  writeFileSync(w.drafts, `${JSON.stringify({ drafts }, null, 2)}\n`);
  const hub = await startHub(w, plant);
  const clock = new Clock(hub);
  const s = new Session(w, clock);
  await s.start();
  await s.typed(ask);
  const ref = await openedBy(hub, s, ask);
  await s.stop('I will keep the cart total right in a loop.');
  return { w, hub, clock, s, ref };
}

async function loop(second: Second, plant?: string): Promise<void> {
  const { hub, s, clock, ref } = await sessionAsking(second === 'gh pr create' ? PR_ASK : TASK, plant);
  try {
    const snapshots: Record<string, string | undefined> = {};
    for (let k = 1; k <= 3; k++) {
      await s.scheduled(LOOP_PROMPT);
      await s.editCart(k);
      if (k === 2 && second === 'deep_claim') await s.deepClaim(ref);
      if (k === 2 && second === 'gh pr create') await s.prCreate();
      if (k === 2 && second === 'words') s.queue(TYPED_MID_TURN);
      await s.wakeup(60);
      const seen = await s.stop(`Pass ${k}: the cart rounds each line.`);
      const { stop } = await judgedAt(hub, s, k, seen);
      snapshots[`S${k}`] = stop.snapshot;
      if (k === 2) {
        const events = await runStarted(hub, stop.snapshot, 60_000); // deadline: a started journey's run lands in the record within seconds of the stop's reply; a minute covers a loaded machine
        expect(journeysOn(events, stop.snapshot).map(laneOf), `stop 2: ${STARTER[second]} in the loop's turn starts the 300 s journey at its green stop, on its snapshot S2; held places: ${shownHeld(events)}`).toEqual(['slow']);
        expect(journeysOn(events, snapshots.S1), `stop 2: no journey runs on the first turn's snapshot S1; held places: ${shownHeld(events)}`).toEqual([]);
      } else {
        await landing(); // deadline: a few seconds for a journey a wrong program starts at the stop to land in the record before it is read
        const events = await allEvents(hub);
        expect(journeysOn(events, stop.snapshot), `stop ${k}: a loop's turn with no claim and none of your words holds the journey, so none runs on S${k}; held places: ${shownHeld(events)}`).toEqual([]);
        expect(seen.line, `stop ${k}: its line names the journey held for the loop's wake-up`).toContain(WAKE_LINE);
      }
      if (k < 3) await clock.pass(seen.at + 55 * SECOND - clock.now()); // deadline: the hub's clock moves to just before the 60 s wake-up, when its scheduled prompt comes
    }
  } finally {
    await stopHub(hub);
  }
}

it('AC2 #965.5d7d9dbf a /loop turn that calls deep_claim starts the journey on its snapshot at its green stop, and the next turn\'s stop holds again', async () => {
  await loop('deep_claim');
}, 600_000); // deadline: three judged loop turns on a hub fit well inside ten minutes; past that the test fails instead of hanging

it('AC2 #965.5d7d9dbf (twin) the ask you typed also says to open a PR, and a /loop turn that runs gh pr create starts the journey on its snapshot at its green stop, and the next turn\'s stop holds again', async () => {
  await loop('gh pr create');
}, 600_000); // deadline: three judged loop turns on a hub fit well inside ten minutes; past that the test fails instead of hanging

it('AC2 #965.5d7d9dbf (twin) a message you type while a /loop turn runs, with no claim, starts the journey at that turn\'s green stop, and the next turn\'s stop holds again', async () => {
  await loop('words');
}, 600_000); // deadline: three judged loop turns on a hub fit well inside ten minutes; past that the test fails instead of hanging

it('AC2 #965.5d7d9dbf (wrong program) a runner that holds a claim\'s stop for the loop (DEEP_HUB_PLANT=holds-claim-stop-for-loop) fails the deep_claim session, naming the claim', async () => {
  const failure = await failureOf(() => loop('deep_claim', 'holds-claim-stop-for-loop'));
  expect(failure, 'a runner that holds the stop of a turn that claimed must fail, naming the claim').toContain('stop 2: deep_claim, the claim');
}, 600_000); // deadline: three judged loop turns on a hub fit well inside ten minutes; past that the test fails instead of hanging

it('AC2 #965.5d7d9dbf (wrong program) a runner that counts your words only when they start a turn (DEEP_HUB_PLANT=words-only-at-turn-start) fails the session where you type mid-turn, naming the stop', async () => {
  const failure = await failureOf(() => loop('words', 'words-only-at-turn-start'));
  expect(failure, 'a runner that misses words typed mid-turn must fail, naming the stop').toContain('stop 2: your words typed mid-turn');
}, 600_000); // deadline: three judged loop turns on a hub fit well inside ten minutes; past that the test fails instead of hanging
