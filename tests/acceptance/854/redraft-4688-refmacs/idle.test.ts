import { existsSync } from 'node:fs';
import { isAbsolute, join } from 'node:path';
import { describe, expect, it, type TestContext } from 'vitest';
import {
  IDLE_SECONDS, REPO, RUNS, TASKS, arr, commonRuns, int, judgeWithin, judged, judgedWindowNotShown, laneVerdict, mentions, num, obj, record, referenceMacProblem,
  requireMac, runWithWindowNotShown, str, synthetic, targetOf, IDLE_AT_REST, LOAD_AT_REST, SHOWN, type JsonObject, type NotShownState, type Recorded,
} from './helpers.ts';

const ID = '#854.022ea575';
const RELEASE = '#854.926cdce7';
const TASK = TASKS.idle;

interface Run { opened: number; seconds: number; frames: number; drawn: { frame: number; at_ms: number }[]; wakeups: number; cpu_ms: number; cpu_fraction: number }
type SkipAsInconclusive = (reason: string) => never;

function runsOf(report: JsonObject, what: string, skip: SkipAsInconclusive): Run[] {
  const runs = commonRuns(report, what);
  expect(report['seconds'], `${what}: each run watches the still document for 60 s`).toBe(IDLE_SECONDS);
  const fixture = str(report['fixture'], `${what}: fixture`);
  expect(existsSync(isAbsolute(fixture) ? fixture : join(REPO, fixture)), `${what}: the still document is a fixture file in the checkout: ${fixture}`).toBe(true);
  const notShown = judgedWindowNotShown(report);
  if (notShown !== null) skip(`${what}: ${notShown}`);
  return runs.map((run, r) => {
    const at = `${what}: run ${r + 1}`;
    const out: Run = {
      opened: int(run['opened_frames'], `${at}: opened_frames`), seconds: num(run['seconds'], `${at}: seconds`), frames: int(run['frames'], `${at}: frames`),
      drawn: arr(run['drawn'], `${at}: drawn`).map((d, k) => { const o = obj(d, `${at}: drawn[${k}]`); return { frame: int(o['frame'], `${at}: drawn[${k}].frame`), at_ms: num(o['at_ms'], `${at}: drawn[${k}].at_ms`) }; }),
      wakeups: int(run['wakeups'], `${at}: wakeups`), cpu_ms: num(run['cpu_ms'], `${at}: cpu_ms`), cpu_fraction: num(run['cpu_fraction'], `${at}: cpu_fraction`),
    };
    expect(out.opened, `${at}: the window drew the document when it opened, before the still minute`).toBeGreaterThanOrEqual(1);
    expect(out.seconds, `${at}: the window was watched for at least 60 s`).toBeGreaterThanOrEqual(IDLE_SECONDS);
    expect(out.drawn.length, `${at}: drawn lists every frame drawn`).toBe(out.frames);
    expect(out.drawn.every((d) => d.at_ms >= 0 && d.at_ms <= out.seconds * 1000), `${at}: each frame drawn is timed within the run`).toBe(true);
    expect(out.cpu_ms, `${at}: cpu_ms is CPU time read from the process`).toBeGreaterThanOrEqual(0);
    expect(out.cpu_fraction, `${at}: cpu_fraction is cpu_ms over the run's ${out.seconds} s`).toBeCloseTo(out.cpu_ms / (out.seconds * 1000), 6);
    return out;
  });
}

const skipping = (ctx: TestContext): SkipAsInconclusive => (reason) => ctx.skip(reason);

let shipped: Recorded | undefined;
let planted: Recorded | undefined;
const shippedRuns = (ctx: TestContext): Run[] => runsOf((shipped ??= record('idle')).report, TASK.id, skipping(ctx));
const plantedRuns = (ctx: TestContext): Run[] => runsOf((planted ??= record('idle', true)).report, `${TASK.id} --planted ${TASK.planted}`, skipping(ctx));

class SkippedAsInconclusive extends Error {}

function inconclusiveReasonOf(report: JsonObject, what: string): string | null {
  try {
    runsOf(report, what, (reason) => { throw new SkippedAsInconclusive(reason); });
    return null;
  } catch (thrown) {
    if (thrown instanceof SkippedAsInconclusive) return thrown.message;
    throw thrown;
  }
}

function idleReadingWithRunNotShown(run: number, state: NotShownState): JsonObject {
  const report = synthetic('idle');
  report['runs'] = arr(report['runs'], 'made-up runs').map((shown, r) => (r + 1 === run ? runWithWindowNotShown(state) : shown));
  return report;
}

function namesFrames(reason: string, run: Run): boolean {
  return mentions(reason, run.frames) && RegExp(`frame\\s*${run.drawn[0]!.frame}(?!\\d)`).test(reason);
}

describe(`${ID} a still document draws 0 frames and makes at most 1 wakeup a minute over 60 s, under 0.1% of a core; a planted clock that arms a frame each vsync fails, naming the frames it drew`, () => {
  it(`${ID} ${RELEASE} on a release build and the real clock, the task watches a window showing a still document for 60 s a run, five runs, reading frames drawn, wakeups and CPU from the process, and the window draws 0 frames in every run`, (ctx) => {
    requireMac(ctx);
    const runs = shippedRuns(ctx);
    expect(shipped!.ms, 'five runs of 60 s on the real clock take at least five minutes').toBeGreaterThanOrEqual(RUNS * IDLE_SECONDS * 1000);
    runs.forEach((run, r) => expect(run.frames, `run ${r + 1}: a still document draws 0 frames (it drew ${run.drawn.slice(0, 5).map((d) => `frame ${d.frame} at ${d.at_ms} ms`).join(', ')})`).toBe(0));
    console.log(`${ID} wakeups ${runs.map((r) => r.wakeups).join(', ')}; CPU ${runs.map((r) => `${(r.cpu_fraction * 100).toFixed(4)}%`).join(', ')}`);
  }, 3_600_000);

  it(`${ID} on the reference Mac every run makes at most 1 wakeup in its minute and uses under 0.1% of a core, and the lane's judge passes the task on those same runs`, (ctx) => {
    const problem = referenceMacProblem();
    if (problem) ctx.skip(`INCONCLUSIVE (reading only): ${problem}`);
    const runs = shippedRuns(ctx);
    judgeWithin(ctx, `${TASK.id} wakeups`, runs.map((r) => r.wakeups), TASK.targets.wakeups);
    judgeWithin(ctx, `${TASK.id} CPU, a fraction of a core`, runs.map((r) => r.cpu_fraction), TASK.targets.cpu_fraction);
    const verdict = judged(shipped!.report);
    for (const [name, pick] of [['frames', (r: Run) => r.frames], ['wakeups', (r: Run) => r.wakeups], ['cpu_fraction', (r: Run) => r.cpu_fraction]] as const) {
      const target = targetOf(verdict, name);
      expect(target.limit, `the judge holds ${name} to the issue's number`).toBe(TASK.targets[name]);
      target.runs.forEach((v, i) => expect(v, `the judge judges run ${i + 1}'s ${name}`).toBeCloseTo(pick(runs[i]!), 6));
    }
    laneVerdict(ctx, verdict, 'PASS');
  }, 3_600_000);

  it(`${ID} a planted clock that arms a frame each vsync draws at least one frame a second of the still minute, and the lane fails it on any machine, naming the frames it drew`, (ctx) => {
    requireMac(ctx);
    const runs = plantedRuns(ctx);
    runs.forEach((run, r) => expect(run.frames, `run ${r + 1}: a frame each vsync draws at least 60 frames in the minute`).toBeGreaterThanOrEqual(IDLE_SECONDS));
    const verdict = judged(planted!.report);
    expect(verdict['status'], `the lane fails the planted clock: ${JSON.stringify(verdict).slice(0, 2000)}`).toBe('FAIL');
    expect(targetOf(verdict, 'frames').status, 'on the frames drawn').toBe('FAIL');
    const reason = str(verdict['reason'], 'verdict.reason');
    expect(namesFrames(reason, runs[0]!), `the failure names the frames drawn: run 1's ${runs[0]!.frames}, from frame ${runs[0]!.drawn[0]!.frame}: ${reason.slice(0, 1500)}`).toBe(true);
  }, 3_600_000);

  it(`${ID} the lane's judge fails a reading that drew frames while still, naming them, and passes its twin that drew none`, () => {
    const within = judged(synthetic('idle'));
    expect(within['status'], `a reading within every target on a reference Mac passes: ${JSON.stringify(within).slice(0, 1500)}`).toBe('PASS');
    const report = synthetic('idle');
    const drew = { opened_frames: 1, seconds: 60.01, frames: 3, drawn: [{ frame: 1207, at_ms: 20_000 }, { frame: 1208, at_ms: 40_000 }, { frame: 1209, at_ms: 59_000 }], wakeups: 3, cpu_ms: 9, cpu_fraction: 9 / 60_010, window: { ...SHOWN }, loadStart: LOAD_AT_REST, loadEnd: LOAD_AT_REST, idle: IDLE_AT_REST };
    report['runs'] = Array.from({ length: 5 }, () => drew);
    const verdict = judged(report);
    expect(verdict['status'], `three frames in a still minute fail: ${JSON.stringify(verdict).slice(0, 1500)}`).toBe('FAIL');
    expect(targetOf(verdict, 'frames').status, 'on the frames drawn').toBe('FAIL');
    const reason = str(verdict['reason'], 'verdict.reason');
    expect(namesFrames(reason, { opened: 1, seconds: 60.01, frames: 3, drawn: drew.drawn, wakeups: 3, cpu_ms: 9, cpu_fraction: 9 / 60_010 }), `the failure names the 3 frames, from frame 1207: ${reason.slice(0, 1500)}`).toBe(true);
  }, 600_000);

  it(`${ID} a reading with one run's window headless, hidden or covered skips as INCONCLUSIVE naming that run before any frame drawn when it opened is asserted, and its twin with every window shown is read on`, () => {
    const what = `a made-up ${TASK.id} reading`;
    for (const [run, state] of [[2, 'headless'], [3, 'hidden'], [5, 'covered']] as const) {
      const reason = inconclusiveReasonOf(idleReadingWithRunNotShown(run, state), what);
      expect(reason, `run ${run} ${state}: the reading skips as INCONCLUSIVE instead of being read on`).not.toBeNull();
      expect(reason!, `run ${run} ${state}: the skip says INCONCLUSIVE`).toMatch(/INCONCLUSIVE/);
      expect(reason!, `run ${run} ${state}: the skip gives the judge's reason, naming the run and its window`).toContain(`run ${run}: ${state}`);
      for (let other = 1; other <= RUNS; other += 1) {
        if (other !== run) expect(reason!, `run ${run} ${state}: the skip names only the run whose window was not shown, not run ${other}`).not.toMatch(RegExp(`run ${other}: `));
      }
    }
    const twin = synthetic('idle');
    expect(arr(twin['runs'], 'twin runs').every((r) => obj(r, 'twin run')['opened_frames'] === 1), 'the twin drew the document when each window opened').toBe(true);
    expect(inconclusiveReasonOf(twin, what), 'the twin with every window shown is read on, not skipped').toBeNull();
  }, 600_000);
});
