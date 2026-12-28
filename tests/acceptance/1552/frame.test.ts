import { describe, expect, it } from 'vitest';
import {
  AC1, AC5, AC6, AC7, PLANTED, SCENE, failedFrameProblems, framesCall, framesOf, plantsField, reuseProblems, rowOf, run,
  useBuild, useDir, type Plant, type Planted,
} from './helpers.ts';

const bin = useBuild();
const dir = useDir();

const ONE: Plant[] = [{ frame: PLANTED, buffers: [{ label: 'only', status: 'error' }] }];
const FIRST_OF_THREE: Plant[] = [{ frame: PLANTED, buffers: [{ label: 'first', status: 'error' }, { label: 'second', status: 'completed' }, { label: 'third', status: 'completed' }] }];
const RUNNING_THEN_FAILED: Plant[] = [{ frame: PLANTED, buffers: [{ label: 'first', status: ['running', 'completed'] }, { label: 'second', status: 'error' }, { label: 'third', status: 'completed' }] }];
const SPREAD: Plant[] = [10, 14, 18, 22, 26, 30].map((frame) => ({ frame, buffers: [{ label: `failed-${frame}`, status: 'error' as const }] }));

const framesWith = (plants: Plant[], planted?: Planted) => framesOf(run(bin(), dir(), [framesCall(plantsField(plants))], planted)[0]!, `the frames call${planted ? ` (--planted ${planted})` : ''}`);

describe(`${AC1} a planted failed buffer on one frame abandons its slot and keeps the last good frame shown`, () => {
  it(`${AC1} the slot is abandoned, frame ${PLANTED - 1} stays shown, the error names the view and frame, and the next frame shows again`, () => {
    const f = framesWith(ONE);
    expect(failedFrameProblems(f, PLANTED), 'the failed frame never reads as finished').toEqual([]);
    expect(f.errors.map((e) => ({ view: e.view, frame: e.frame })), 'one error, naming the view and the frame').toEqual([{ view: SCENE, frame: PLANTED }]);
    expect(rowOf(f, PLANTED + 1).shown_frame, 'the next frame is shown').toBe(PLANTED + 1);
  }, 3_600_000);

  it(`${AC1} a view that trusts work-done (--planted trusts_work_done) shows the failed frame and fails`, () => {
    const f = framesWith(ONE, 'trusts_work_done');
    expect(failedFrameProblems(f, PLANTED), 'the check names the frame that was shown').toContain(`frame ${PLANTED} shows frame ${PLANTED}, not the last good frame ${PLANTED - 1}`);
  }, 3_600_000);
});

describe(`${AC5} an error in the first of three native buffers of one submission is caught`, () => {
  it(`${AC5} with the other two completing, the slot is abandoned and the error names the first buffer's label`, () => {
    const f = framesWith(FIRST_OF_THREE);
    expect(failedFrameProblems(f, PLANTED), 'the failed frame never reads as finished').toEqual([]);
    expect(f.errors.map((e) => ({ view: e.view, frame: e.frame, buffer: e.buffer })), 'one error, naming the first buffer').toEqual([{ view: SCENE, frame: PLANTED, buffer: 'first' }]);
  }, 3_600_000);

  it.each(['reads_last_buffer_only', 'reads_fence_only'] as const)(`${AC5} a check that only %s shows the frame and fails`, (planted) => {
    const f = framesWith(FIRST_OF_THREE, planted);
    expect(failedFrameProblems(f, PLANTED), `--planted ${planted} shows frame ${PLANTED}`).toContain(`frame ${PLANTED} shows frame ${PLANTED}, not the last good frame ${PLANTED - 1}`);
  }, 3_600_000);
});

describe(`${AC6} an error behind a buffer still running is reported on the same poll`, () => {
  it(`${AC6} with buffer 1 of 3 running and buffer 2 failed, the first poll reports buffer 2's failure`, () => {
    const f = framesWith(RUNNING_THEN_FAILED);
    expect(f.errors.map((e) => ({ frame: e.frame, buffer: e.buffer, poll: e.poll })), 'the failure is reported on the first poll').toEqual([{ frame: PLANTED, buffer: 'second', poll: 1 }]);
    expect(failedFrameProblems(f, PLANTED), 'the failed frame never reads as finished').toEqual([]);
  }, 3_600_000);

  it(`${AC6} a poll that stops at the first unfinished buffer (--planted poll_stops_at_first_unfinished) reports nothing on that poll and fails`, () => {
    const f = framesWith(RUNNING_THEN_FAILED, 'poll_stops_at_first_unfinished');
    expect(f.errors.filter((e) => e.poll === 1), 'the planted poll reports nothing on the first poll').toEqual([]);
  }, 3_600_000);
});

describe(`${AC7} an abandoned slot waits for a later submission's completion`, () => {
  it(`${AC7} each slot abandoned at frames 10 to 30 is handed out again only after a later frame's gpu_done`, () => {
    const f = framesWith(SPREAD);
    const abandoned = f.fences.filter((e) => e.event === 'abandon').map((e) => e.frame);
    expect(abandoned, 'each planted frame abandons its slot').toEqual(SPREAD.map((p) => p.frame));
    const reused = f.fences.filter((e) => e.event === 'abandon').filter((a) => f.fences.some((e) => e.event === 'render' && e.slot === a.slot && e.seq > a.seq));
    expect(reused.length, 'every abandoned slot is handed out again within the run').toBe(SPREAD.length);
    expect(reuseProblems(f.fences), 'no abandoned slot is handed out before a later completion').toEqual([]);
  }, 3_600_000);

  it(`${AC7} a pool that frees an abandoned slot at once (--planted frees_abandoned_at_once) fails, naming the slot`, () => {
    const problems = reuseProblems(framesWith(SPREAD, 'frees_abandoned_at_once').fences);
    expect(problems.length, 'the check fails the planted pool').toBeGreaterThan(0);
    expect(problems[0], 'the failure names the slot').toMatch(/^slot \d+ was handed out again/);
  }, 3_600_000);
});
