import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  answer, blockOf, builtOrBlocked, Claude, cleanup, decisionsOf, doctorStopHold, hubReadings, makeWorld, openAsk, seconds,
  setStopTimeout, setUp, shownRuns, startHub, within, type Hub, type World,
} from './helpers.ts';

const AT_ONCE_MS = 10_000;
const STOP_WORDS = 'I asked you which colour the banner should be; I will change it once you answer.';

describe('#18.cfd217f8 the stop-hold relation against Claude Code\'s Stop hook entry timeout', () => {
  let w: World;
  let hub: Hub;

  beforeAll(async () => {
    builtOrBlocked();
    w = makeWorld();
    await setUp(w);
    setStopTimeout(w, 60);
    hub = await startHub(w);
  }, 900_000);
  afterAll(cleanup, 120_000);

  it('#18.cfd217f8 at hub start, a 60 s Stop entry against the 60 s hold reads the stop-hold relation broken, naming both values, with stop holds watch-only', async () => {
    const readings = await hubReadings(hub);
    expect(readings, 'the hub\'s health names the stop-hold relation once it has started').not.toEqual([]);
    const broken = readings.filter((r) => /\bbroken\b/i.test(r));
    expect(broken, `the stop-hold relation reads broken at hub start with a 60 s Stop entry: ${JSON.stringify(readings)}`).not.toEqual([]);
    expect(broken.some((r) => seconds(r, 60) >= 2), `the broken reading names both values, the 60 s hold and the entry's 60 s timeout: ${JSON.stringify(broken)}`).toBe(true);
    expect(broken.some((r) => /watch[- ]only/i.test(r)), `the broken reading says Claude Code's stop holds are watch-only: ${JSON.stringify(broken)}`).toBe(true);
  }, 120_000);

  it('#18.cfd217f8 deep doctor reads the stop-hold relation broken at a 60 s Stop entry, naming both values', async () => {
    const { items, all } = await doctorStopHold(w);
    expect(items, `deep doctor has an item for the stop-hold relation among its ${all} items`).not.toEqual([]);
    const failed = items.filter((i) => i.level === 'fail');
    expect(failed, `deep doctor fails the stop-hold item at a 60 s Stop entry: ${JSON.stringify(items)}`).not.toEqual([]);
    expect(failed.some((i) => /\bbroken\b/i.test(i.evidence) && seconds(i.evidence, 60) >= 2), `the failed item's reading says broken and names the 60 s hold and the 60 s timeout: ${JSON.stringify(failed)}`).toBe(true);
  }, 360_000);

  it('#18.cfd217f8 at a 60 s Stop entry Claude Code\'s stop is let through at once with no decision, never held to the 60 s cut', async () => {
    const claude = new Claude(w);
    const ask = await openAsk(claude);
    const stop = claude.fire('Stop', { stop_hook_active: false, last_assistant_message: STOP_WORDS });
    await stop.started;
    const early = await within(stop.ran, AT_ONCE_MS);
    await answer(hub, ask, 'teal');
    const runs = await stop.ran;
    await claude.exit();
    expect(early.done, `the stop is let through within ${AT_ONCE_MS} ms, not held while the relation is broken: ${shownRuns(runs)}`).toBe(true);
    expect(runs.some((r) => r.timedOut), `no Stop entry runs to Claude Code's 60 s cut: ${shownRuns(runs)}`).toBe(false);
    expect(decisionsOf(runs), `the watch-only stop's reply carries no decision: ${shownRuns(runs)}`).toEqual([]);
    expect(blockOf(runs), `the watch-only stop is not sent back with the answer: ${shownRuns(runs)}`).toBeUndefined();
  }, 360_000);

  it('#18.cfd217f8 raised to 65 s, the stop-hold relation holds in the hub\'s reading and in deep doctor, naming 60 s and 65 s', async () => {
    setStopTimeout(w, 65);
    const readings = await hubReadings(hub);
    expect(readings.filter((r) => /\bbroken\b/i.test(r)), `no stop-hold reading stays broken at a 65 s Stop entry: ${JSON.stringify(readings)}`).toEqual([]);
    expect(readings.some((r) => seconds(r, 60) >= 1 && seconds(r, 65) >= 1), `the hub's stop-hold reading names the 60 s hold and the 65 s timeout: ${JSON.stringify(readings)}`).toBe(true);
    const { items } = await doctorStopHold(w);
    expect(items.filter((i) => i.level === 'fail'), `deep doctor fails no stop-hold item at a 65 s Stop entry: ${JSON.stringify(items)}`).toEqual([]);
    expect(items.some((i) => i.level === 'ok' && seconds(i.evidence, 60) >= 1 && seconds(i.evidence, 65) >= 1), `deep doctor's stop-hold item is ok and names 60 s and 65 s: ${JSON.stringify(items)}`).toBe(true);
  }, 360_000);

  it('#18.cfd217f8 at a 65 s Stop entry the stop is held again and carries the answer given while it is held', async () => {
    const claude = new Claude(w);
    const ask = await openAsk(claude);
    const stop = claude.fire('Stop', { stop_hook_active: false, last_assistant_message: STOP_WORDS });
    await stop.started;
    const early = await within(stop.ran, AT_ONCE_MS);
    await answer(hub, ask, 'teal');
    const runs = await stop.ran;
    await claude.exit();
    expect(early.done, `the stop is still held ${AT_ONCE_MS} ms on, as the relation holds again: ${shownRuns(runs)}`).toBe(false);
    expect(runs.some((r) => r.timedOut), `the held stop ends before Claude Code's 65 s cut: ${shownRuns(runs)}`).toBe(false);
    expect(blockOf(runs) ?? '', `the held stop's reply sends the turn on with the answer, teal: ${shownRuns(runs)}`).toMatch(/teal/i);
  }, 360_000);
});
