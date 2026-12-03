// AC1: while a fixture check runs under the hub, the hub's child holds PreventUserIdleSystemSleep, and none is held
// 30 s after it ends (AC2's overlapping checks are in ac2-redraft/ and ac2-redraft-2/). The check is a run the
// supervisor starts through run.start (`/bin/sleep`), read back through events.read; the assertions through `pmset -g assertions`.
import { expect, test } from 'vitest';
import {
  AC1, allEvents, finishedOf, heldWords, hubHeld, load, makeHome, must, sampleUntil, sleep, startCheck, startHub, startedOf, stopHub,
  type Sample,
} from './helpers.ts';

/** How long after a run's start the hub may take to have its child hold the assertion, on a machine loaded far past its cores. */
const GRACE_MS = 5000;
/** The issue's release window, and the margin this test leaves for one pmset read. */
const RELEASE_MS = 30_000;
const MARGIN_MS = 1000;

const during = (samples: Sample[], from: number, to: number) => samples.filter((s) => s.at >= from && s.at + s.took <= to);

test(`${AC1} a fixture check running 60 s: the hub's child holds PreventUserIdleSystemSleep the whole run, and nothing 30 s after it ends`, async () => {
  const h = makeHome();
  const hub = await startHub(h);
  try {
    const before = hubHeld(hub.pid);
    expect(before.held, `with nothing running the hub holds no idle-sleep assertion yet: ${heldWords(before)}`).toEqual([]);
    const check = await startCheck(hub, h.work, 'fixture-sixty', 60);
    let finished = false;
    const samples = await sampleUntil(hub.pid, async () => (finished = finishedOf(await allEvents(hub), check.run) !== undefined), 2000);
    const ended = Date.now();
    const events = await allEvents(hub);
    const started = startedOf(events, check.run);
    must(finished && started !== undefined, `BLOCKED: the fixture check ${check.run} never started and finished in the record: ${events.filter((e) => e.kind.startsWith('run.')).map((e) => e.kind).join(', ')}`);
    const inRun = during(samples, check.at + GRACE_MS, ended - 2000);
    must(inRun.length >= 5, `INCONCLUSIVE: only ${inRun.length} pmset reads fell inside the 60 s run (${load()})`);
    const gaps = inRun.filter((s) => s.held.length === 0);
    expect(gaps.map((s) => `at ${s.at - check.at} ms into the run`), `the hub's child must hold ${'PreventUserIdleSystemSleep'} for the whole run of ${check.check} (${check.run}); `
      + `pmset showed none held by the hub at these reads (of ${inRun.length})`).toEqual([]);
    const children = new Set(inRun.flatMap((s) => s.held.map((x) => x.pid)));
    expect(children.size, `one child holds it through the run: ${[...children].join(', ')}`).toBe(1);

    await sleep(Math.max(0, ended + RELEASE_MS + MARGIN_MS - Date.now()));
    const after = hubHeld(hub.pid);
    expect(after.held.map((x) => `${x.line} [${x.args}]`), `30 s after ${check.check} (${check.run}) ended the hub must hold no idle-sleep assertion; the assertion left behind`).toEqual([]);
  } finally {
    await stopHub(hub);
  }
}, 1_200_000);
