import { describe, expect, it } from 'vitest';
import type { ExtensionHost } from '../../../packages/extension-host/src/index.ts';
import { BEAT, timer } from './packages.ts';
import { AC, clock, closeHost, MINUTE, openHost, openWorld, restarted, SECOND, setUp, timeOfDay, YOU, type Clock, type World } from './world.ts';

const T0 = timeOfDay('10:00:00');

async function tickAt(h: ExtensionHost, c: Clock, at: number): Promise<void> {
  c.set(at);
  await h.tick();
  await h.idle();
}
const dispatchedTimes = async (h: ExtensionHost): Promise<number[]> => (await h.runs(BEAT)).flatMap((r) => (r.dispatched === null ? [] : [r.dispatched])).sort((a, b) => a - b);
async function nextRunOf(h: ExtensionHost): Promise<number | null> {
  const row = (await h.schedules()).find((r) => r.name === BEAT);
  if (!row) throw Error(`set-up: the schedules list holds ${BEAT}`);
  return row.next;
}

async function registeredEvery60sThenAgainEvery10s(c: Clock): Promise<{ w: World; h: ExtensionHost }> {
  const w = await openWorld(c);
  const h = await openHost(w);
  await setUp(h, timer('1.0.0', 60 * SECOND));
  await tickAt(h, c, T0);
  if ((await dispatchedTimes(h)).length !== 1) throw Error(`set-up: version 1's schedule runs once at 10:00:00: ${JSON.stringify(await h.runs(BEAT))}`);
  await setUp(h, timer('2.0.0', 10 * SECOND));
  return { w, h };
}

async function tickEvery10sUntilItRunsAgain(h: ExtensionHost, c: Clock): Promise<number> {
  const before = (await dispatchedTimes(h)).length;
  const from = c.now();
  for (let at = from + 10 * SECOND; at <= from + 2 * MINUTE; at += 10 * SECOND) {
    await tickAt(h, c, at);
    if ((await dispatchedTimes(h)).length > before) return at;
  }
  throw Error('set-up: the schedule runs again within two minutes of its second registration');
}

describe(`${AC[3]} A schedule registered again takes its new declaration's cadence, and only your edit is saved as yours`, () => {
  it(`${AC[3]} registered at every 60 s, dropped and registered again at every 10 s with no saved settings, its next run is 10 s on`, async () => {
    const c = clock(T0);
    const { h } = await registeredEvery60sThenAgainEvery10s(c);
    const ranAt = await tickEvery10sUntilItRunsAgain(h, c);
    const next = await nextRunOf(h);
    expect(next === null ? null : next - ranAt, 'ms from its run under the second registration to its next run').toBe(10 * SECOND);
    await tickAt(h, c, ranAt + 10 * SECOND);
    expect((await dispatchedTimes(h)).at(-1)! - ranAt, 'ms from that run to the one after it').toBe(10 * SECOND);
  }, 240_000);

  it(`${AC[3]} a later save carries no cadence, so after a restart it still runs every 10 s`, async () => {
    const c = clock(T0);
    const { w, h } = await registeredEvery60sThenAgainEvery10s(c);
    await h.resumeSchedule(YOU, BEAT);
    await tickAt(h, c, T0 + 10 * SECOND);
    await closeHost(h);
    const after = await restarted(w);
    const restartAt = T0 + 20 * SECOND;
    const before = (await dispatchedTimes(after.h)).length;
    for (let n = 0; n < 6; n++) await tickAt(after.h, c, restartAt + n * 10 * SECOND);
    const ran = (await dispatchedTimes(after.h)).slice(before);
    expect(ran.length, `runs in the minute after the restart, ticked every 10 s: at ms ${ran.map((t) => t - restartAt).join(', ')} after it`).toBeGreaterThanOrEqual(5);
  }, 240_000);
});
