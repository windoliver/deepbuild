import { describe, expect, it, type TestContext } from 'vitest';
import {
  LOAD_AT_REST, RUNS, SHOWN, TASKS, commonRuns, int, judged, machineReading, obj, record, requireMac, str, synthetic,
  type JsonObject,
} from '../854/redraft-3300/helpers.ts';
import { referenceMacProblem } from './helpers.ts';

const TASK = TASKS.idle;

type IdleReading = { skip: string } | { opened: number[] };

function openedFramesOnceShown(report: JsonObject, what: string): IdleReading {
  const verdict = judged(report);
  const window = obj(verdict['window'], `${what}: the judge's verdict.window`);
  if (str(window['status'], `${what}: verdict.window.status`) !== 'PASS') {
    return { skip: `INCONCLUSIVE (the window was not shown throughout): ${str(window['reason'], `${what}: verdict.window.reason`)}` };
  }
  return { opened: commonRuns(report, what).map((run, r) => int(run['opened_frames'], `${what}: run ${r + 1}: opened_frames`)) };
}

const headlessRun = (): JsonObject => ({
  opened_frames: 0, seconds: 5, frames: 0, drawn: [], wakeups: 0, cpu_ms: 3, cpu_fraction: 3 / 5_000,
  window: { state: 'headless', shown_ms: 0 }, loadStart: LOAD_AT_REST, loadEnd: LOAD_AT_REST,
});
const shownRun = (): JsonObject => ({
  opened_frames: 1, seconds: 60.01, frames: 0, drawn: [], wakeups: 0, cpu_ms: 6, cpu_fraction: 6 / 60_010,
  window: { ...SHOWN }, loadStart: LOAD_AT_REST, loadEnd: LOAD_AT_REST,
});

function expectOpenedOnEveryShownRun(ctx: TestContext, planted: boolean): void {
  requireMac(ctx);
  const problem = referenceMacProblem();
  if (problem) ctx.skip(`INCONCLUSIVE (not a reference Mac): ${problem}`);
  const what = planted ? `${TASK.id} --planted ${TASK.planted}` : TASK.id;
  const reading = openedFramesOnceShown(record('idle', planted).report, what);
  console.log(`${what}: ${JSON.stringify(reading)}; ${machineReading()}`);
  if ('skip' in reading) return ctx.skip(reading.skip);
  expect(reading.opened.length, `${what}: five runs`).toBe(RUNS);
  reading.opened.forEach((n, r) => expect(n, `${what}: run ${r + 1}: the shown window drew the document when it opened, before the still minute`).toBeGreaterThanOrEqual(1));
}

describe(`#3370 canvas-idle reads a window that was never shown as INCONCLUSIVE, and a shown window as drawn when it opened`, () => {
  it(`#3370.dcd9c8a2 a reading whose every run's window was never shown (headless) skips as INCONCLUSIVE with the judge's reason, never FAIL`, () => {
    const report = { ...synthetic('idle'), runs: Array.from({ length: RUNS }, () => headlessRun()) };
    const verdict = judged(report);
    const shown = JSON.stringify(verdict).slice(0, 2000);
    expect(verdict['status'], `the lane reads five headless runs as INCONCLUSIVE, not FAIL: ${shown}`).toBe('INCONCLUSIVE');
    const window = obj(verdict['window'], 'verdict.window');
    expect(window['status'], `verdict.window: ${shown}`).toBe('INCONCLUSIVE');
    const reason = str(window['reason'], 'verdict.window.reason');
    for (let r = 1; r <= RUNS; r++) expect(reason, `the judge's reason names run ${r} as headless`).toMatch(RegExp(`run ${r}: headless(?![\\w])`));
    expect(openedFramesOnceShown(report, `${TASK.id} made up, headless`), 'the reading skips with the judge\'s reason before it reads opened_frames').toEqual({ skip: `INCONCLUSIVE (the window was not shown throughout): ${reason}` });
  }, 600_000);

  it(`#3370.dcd9c8a2 a reading with one run's window never shown skips as INCONCLUSIVE naming that run, and its twin shown throughout reads each run's opened frames`, () => {
    const once = { ...synthetic('idle'), runs: Array.from({ length: RUNS }, (_, i) => (i === 2 ? headlessRun() : shownRun())) };
    const reading = openedFramesOnceShown(once, `${TASK.id} made up, run 3 headless`);
    expect('skip' in reading, `a reading with run 3 headless skips: ${JSON.stringify(reading)}`).toBe(true);
    const skip = (reading as { skip: string }).skip;
    expect(skip, 'the skip names run 3 as headless').toMatch(/run 3: headless/);
    expect(skip, 'the skip names no shown run').not.toMatch(/run [1245]:/);
    expect(judged(once)['status'], 'the lane reads it INCONCLUSIVE, not FAIL').toBe('INCONCLUSIVE');
    const twin = { ...synthetic('idle'), runs: Array.from({ length: RUNS }, () => shownRun()) };
    expect(openedFramesOnceShown(twin, `${TASK.id} made up, shown`), 'five shown runs are read, each with the frame it opened with').toEqual({ opened: [1, 1, 1, 1, 1] });
  }, 600_000);

  it(`#3370.115c19c6 on an unlocked reference Mac with the window shown, the shipped idle task's window draws the document when it opens in every run; elsewhere, or with the window not shown, it skips INCONCLUSIVE with the reason`, (ctx) => {
    expectOpenedOnEveryShownRun(ctx, false);
  }, 3_600_000);

  it(`#3370.115c19c6 on an unlocked reference Mac with the window shown, the idle task with the clock planted to arm each vsync draws the document when it opens in every run; elsewhere, or with the window not shown, it skips INCONCLUSIVE with the reason`, (ctx) => {
    expectOpenedOnEveryShownRun(ctx, true);
  }, 3_600_000);
});
