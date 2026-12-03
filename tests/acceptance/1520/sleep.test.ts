// AC5: the Mac sleeps for 2 h in the middle of a check. The sleep is stepped with the hub's test clock
// (DEEP_HUB_TEST_CLOCK_STEPS=1 and `test.clock` {advance_ms}, #965): the hub's clock jumps 2 h while the wall clock
// doesn't, which is what the hub's 1 s beat sees when the Mac wakes. The check is a fixture run (run.start, 40 s,
// deadline 10 minutes), stepped 10 s after it starts. Read back: the record (events.read) holds one `machine.slept`
// spanning the 2 h; the run's page, `deep read run:<id>`, says it paused, "the Mac slept 2 h"; and the run's
// `run.finished` reads as it ran (passed), not failed, timed out or overran because of the gap.
import { expect, test } from 'vitest';
import {
  AC5, HOUR, allEvents, control, deep, finishedOf, load, makeHome, must, said, settle, shown, sleep, startCheck, startHub, startedOf, stopHub,
  type Ev, type Line,
} from './helpers.ts';

/** The run's span from start to deadline, and the step: the step is far past the deadline, so a hub that counts it stops the run. */
const RUN_S = 40;
const DEADLINE_MS = 600_000;
const STEP_MS = 2 * HOUR;

/** A machine.slept's data spans the 2 h step: two of its times 2 h apart, or a duration of 2 h (within 5 minutes). */
function spansStep(e: Ev): boolean {
  const near = (ms: number) => ms >= STEP_MS - 60_000 && ms <= STEP_MS + 300_000;
  const numbers = Object.values(e.data ?? {}).filter((v): v is number => typeof v === 'number');
  return numbers.some(near) || numbers.some((a) => numbers.some((b) => near(b - a)));
}

test(`${AC5} the test clock stepped 2 h in the middle of a check: one machine.slept, the run's page says it paused, and the check isn't failed or timed out for the gap`, async () => {
  const h = makeHome();
  const hub = await startHub(h, { DEEP_HUB_TEST_CLOCK_STEPS: '1' });
  try {
    const check = await startCheck(hub, h.work, 'fixture-gap', RUN_S, { deadline_ms: DEADLINE_MS });
    const started = await settle(hub, (all) => startedOf(all, check.run) !== undefined, 120_000);
    must(startedOf(started, check.run) !== undefined, `BLOCKED: the fixture check ${check.run} never started (${load()})`);
    await sleep(10_000);
    must(!finishedOf(await allEvents(hub), check.run), `INCONCLUSIVE: ${check.check} ended before the step, so the sleep wasn't in the middle of it (${load()})`);
    const stepped: Line = await control(hub, 'test.clock', { advance_ms: STEP_MS });
    console.log(`#1520 AC5: the hub's clock stepped 2 h to ${String(stepped.now)} while ${check.run} ran`);
    const events = await settle(hub, (all) => finishedOf(all, check.run) !== undefined, 600_000);
    const finished = finishedOf(events, check.run);
    must(finished !== undefined, `BLOCKED: ${check.check} (${check.run}) never finished within 10 minutes (${load()})`);
    // The beat may record the sleep a beat or two after the step: read again once more after 5 s.
    await sleep(5000);
    const all = await allEvents(hub);

    const slept = all.filter((e) => e.kind === 'machine.slept');
    expect(slept.map(said), 'the record holds exactly one machine.slept for the 2 h step').toHaveLength(1);
    expect(spansStep(slept[0]!), `the machine.slept holds the sleep's start and end, 2 h apart: ${said(slept[0])}`).toBe(true);

    const outcome = String(finished.data.outcome);
    expect(outcome, `the check ${check.check} (${check.run}) ran 40 s of a 10-minute deadline; its result must not read as failed or timed out because of the 2 h gap: ${said(finished)}`).toBe('passed');
    const stops = all.filter((e) => /^run\.(overran|timed_out|deadline|stopped|killed)/.test(e.kind) && JSON.stringify(e.data ?? {}).includes(check.run.slice(4)));
    expect(stops.map(said), `nothing stopped ${check.check} (${check.run}) at its deadline for the gap`).toEqual([]);

    const page = await deep(h, ['read', check.run, '--root', h.root]);
    must(page.code === 0, `BLOCKED: deep read ${check.run} must print the run's page: ${shown(page)}`);
    expect(page.stdout, `the run's page (deep read ${check.run}) says it paused, the Mac slept 2 h`).toMatch(/paused/i);
    expect(page.stdout, `the run's page (deep read ${check.run}) names the sleep's length, 2 h`).toMatch(/slept 2\s?h/i);
  } finally {
    await stopHub(hub);
  }
}, 1_200_000);
