// #1520 AC2: two checks that run at the same time under the hub use one idle-sleep child, held until the later one ends.
// A typed turn changes src/cart.ts and stops green; the gate runner starts its two slow checks together (a 20 s one and
// a 70 s one) on the stop's snapshot, in the hub's two slow slots. Through the whole of both runs, `pmset -g assertions` read every 1.5 s shows one
// `caffeinate` of the hub's holding PreventUserIdleSystemSleep, the same process before and after the shorter run ends,
// and none 30 s after the longer run ends. Through the real hub, deep-hook and Claude Code payloads (README).
import { afterEach, expect, test } from 'vitest';
import { allEvents, cleanup, Clock, judgedAt, opened, Session, settle, sleep, stopHub, TASK, type Ev } from '../../965/helpers.ts';
import { AC2, ASSERTION, LONG, LONG_MS, sampler, SHORT, shownSample, startHub, world, type Sample } from './helpers.ts';

afterEach(cleanup, 60_000);

/** How long after a run's start the hub may take to show its assertion, and the slack of one reading. */
const START_SLACK = 5000;
const READ_SLACK = 2000;
/** The issue's release limit. */
const RELEASE = 30_000;

interface Span { check: string; run: string; start: number; end: number | undefined; outcome: string | undefined }
function spans(events: readonly Ev[], claim: string): Span[] {
  return events.filter((e) => e.kind === 'run.started' && e.data.claim === claim && (e.data.check === SHORT || e.data.check === LONG)).map((s) => {
    const done = events.find((e) => e.kind === 'run.finished' && e.data.run === s.data.run);
    return { check: String(s.data.check), run: String(s.data.run), start: s.ts, end: done?.ts, outcome: done ? String(done.data.outcome) : undefined };
  });
}
const shownSpan = (x: Span, t0: number): string => `${x.check} ${x.run} from +${((x.start - t0) / 1000).toFixed(1)} s to ${x.end === undefined ? 'still running' : `+${((x.end - t0) / 1000).toFixed(1)} s (${x.outcome})`}`;

test(`${AC2} two overlapping checks under the hub use one caffeinate child, held from the later start until the later one ends, and released within 30 s after`, async () => {
  const w = await world();
  const hub = await startHub(w);
  try {
    const clock = new Clock(hub);
    const s = new Session(w, clock);
    await s.start();
    await s.typed(TASK);
    await opened(hub, s);
    await s.editCart(1);
    const t0 = Date.now();
    const reading = sampler(hub);
    let samples: Sample[] = [];
    let both: Span[] = [];
    try {
      const seen = await s.stop('The cart total rounds each line to cents.');
      const { stop } = await judgedAt(hub, s, 1, seen);
      const finished = (e: Ev[]) => { const x = spans(e, stop.claim); return x.length === 2 && x.every((y) => y.end !== undefined); };
      const events = await settle(hub, finished, LONG_MS + 8 * 60_000);
      both = spans(events, stop.claim);
      if (!finished(events)) throw Error(`BLOCKED: the stop's two slow checks did not both start and end within ${LONG_MS / 60_000 + 8} minutes: ${both.map((x) => shownSpan(x, t0)).join('; ') || 'neither started'}; the line was "${seen.line}"`);
      const lastEnd = Math.max(...both.map((x) => x.end!));
      await sleep(Math.max(0, lastEnd + RELEASE + 10_000 - Date.now()));
    } finally {
      samples = await reading.stop();
    }

    const [first, later] = [...both].sort((a, b) => a.end! - b.end!) as [Span, Span];
    const laterStart = Math.max(first.start, later.start);
    const timeline = `runs: ${both.map((x) => shownSpan(x, t0)).join('; ')}; readings:\n  ${samples.map((x) => shownSample(x, t0)).join('\n  ')}`;
    console.log(`${AC2}\n  ${timeline}`);

    // The precondition: the two checks really ran at the same time, long enough to be read.
    if (!(laterStart + START_SLACK + READ_SLACK < first.end!)) throw Error(`BLOCKED: the two checks did not overlap long enough to read (${timeline.split('; readings')[0]})`);
    const inOverlap = samples.filter((x) => x.at >= laterStart + START_SLACK && x.at <= first.end! - READ_SLACK);
    const inTail = samples.filter((x) => x.at >= first.end! + READ_SLACK && x.at <= later.end! - READ_SLACK);
    const after = samples.filter((x) => x.at >= later.end! + RELEASE + READ_SLACK);
    if (!inOverlap.length || !inTail.length || !after.length) throw Error(`BLOCKED: too few readings (${inOverlap.length} while both ran, ${inTail.length} while only ${later.check} ran, ${after.length} after the release limit); ${timeline}`);

    const one = (x: Sample) => x.held.length === 1 && x.caffeinates.length === 1 && x.held[0]!.pid === x.caffeinates[0]!.pid;
    const bad = (xs: Sample[]) => xs.filter((x) => !one(x)).map((x) => shownSample(x, t0));
    expect(bad(inOverlap), `while ${first.check} and ${later.check} both ran, the hub must hold ${ASSERTION} through exactly one caffeinate child of its own; readings that don't (${timeline.split('; readings')[0]})`).toEqual([]);
    expect(bad(inTail), `after ${first.check} ended, while ${later.check} still ran, the hub's one caffeinate child must still hold ${ASSERTION}; readings that don't (${timeline.split('; readings')[0]})`).toEqual([]);
    const pids = [...new Set([...inOverlap, ...inTail].map((x) => x.caffeinates[0]!.pid))];
    expect(pids, `one child held for both runs, from the later start to the later end, never a second one or a restarted one; caffeinate PIDs seen`).toHaveLength(1);
    const most = Math.max(...samples.map((x) => x.caffeinates.length));
    expect(most, `at no reading may the hub run more than one caffeinate child; ${timeline}`).toBeLessThanOrEqual(1);
    expect(after.filter((x) => x.held.length > 0).map((x) => shownSample(x, t0)), `30 s after ${later.check}, the later check, ended, with nothing else running, the hub must hold no ${ASSERTION}; readings that still hold one`).toEqual([]);
  } finally {
    const events = await allEvents(hub).catch(() => [] as Ev[]);
    const late = events.filter((e) => /^(run|job)\./.test(e.kind) && e.ts > Date.now() - 5 * 60_000).map((e) => `${e.kind} ${String(e.data.check ?? e.data.job ?? '')} at ${e.ts}`);
    console.log(`${AC2} run and job events of the last 5 minutes: ${late.join('; ') || 'none'}`);
    await stopHub(hub);
  }
}, 20 * 60_000);
