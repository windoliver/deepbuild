import { afterEach, expect, it } from 'vitest';
import { answered, cleanup, consume, cutPower, heldAtEnd, logOf, makeHome, openAs, resume, show, startHub, stopClean, subscribe } from './helpers.ts';
import type { Frame, Held, Line } from './helpers.ts';

const TAG = '#3924.39841d6f';
const TRIES = 3;
const RESUMED = 'subscribed as an ordinary resume';

afterEach(cleanup, 120_000);

interface Cut { held: Held; dropped: Frame[]; reply: Line; tries: number }

async function handedThenCut(): Promise<Cut> {
  for (let tries = 1; ; tries++) {
    const home = makeHome();
    const hub = await startHub(home, true);
    const consumer = await consume(hub, home);
    await cutPower(hub);
    const held = await heldAtEnd(consumer);
    const reopened = await startHub(home, false);
    const kept = new Set((await logOf(await openAs(reopened, 'cli'))).map((event) => event.id));
    const dropped = held.frames.filter((frame) => !kept.has(frame.id));
    if (!dropped.length && tries < TRIES) {
      await cleanup();
      continue;
    }
    const { reply } = await subscribe(await openAs(reopened, 'app'), held.cursor, held.scope);
    return { held, dropped, reply, tries };
  }
}

it(`${TAG} a consumer handed a stream event that a power cut then dropped is told to read a fresh snapshot when it subscribes again after its cursor, unless it was never handed one`, async () => {
  const { held, dropped, reply, tries } = await handedThenCut();
  const outcome = !dropped.length ? 'handed nothing the cut dropped' : answered(reply).snapshot ? 'told to read a fresh snapshot' : RESUMED;
  expect(outcome, `${TAG} before the power cut the consumer scoped to session ${held.scope} was handed ${show(held.frames)}; the record the hub reopened lacks ${show(dropped)} (${tries} of ${TRIES} tries); its stream.subscribe after ${held.cursor}, the last log_pos it holds, was answered ${JSON.stringify(reply)}`).not.toBe(RESUMED);
}, 900_000);

it(`${TAG} control: after a power cut a consumer whose cursor is an event the reopened record holds subscribes again as before and is sent the session's next event once it is durable`, async () => {
  const home = makeHome();
  const hub = await startHub(home, true);
  const consumer = await consume(hub, home);
  await cutPower(hub);
  const held = await heldAtEnd(consumer);
  const after = held.first.log_pos;
  const resumed = await resume(await startHub(home, true), held, after);
  expect({ lost: show(resumed.lost), ...answered(resumed.reply), next: resumed.next }, `${TAG} the consumer scoped to session ${held.scope} kept ${show([held.first])}, committed before a synchronous=FULL commit, and nothing after it; after the power cut its stream.subscribe after ${after} was answered ${JSON.stringify(resumed.reply)}`)
    .toEqual({ lost: 'nothing', subscribed: true, snapshot: false, next: true });
}, 600_000);

it(`${TAG} control: after a clean stop and start, which lose nothing, a consumer subscribes again after its cursor as before and is sent the session's next event once it is durable`, async () => {
  const home = makeHome();
  const hub = await startHub(home, true);
  const consumer = await consume(hub, home);
  await stopClean(hub);
  const held = await heldAtEnd(consumer);
  const resumed = await resume(await startHub(home, true), held, held.cursor);
  expect({ lost: show(resumed.lost), ...answered(resumed.reply), next: resumed.next }, `${TAG} before the clean stop the consumer scoped to session ${held.scope} was handed ${show(held.frames)}; after the start its stream.subscribe after ${held.cursor}, the last log_pos it holds, was answered ${JSON.stringify(resumed.reply)}`)
    .toEqual({ lost: 'nothing', subscribed: true, snapshot: false, next: true });
}, 600_000);
