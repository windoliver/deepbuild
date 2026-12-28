import { mkdtempSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  AC2, PLANTED, SCENE, blocked, failedFrameProblems, failedRenderProblems, filesIn, framesCall, framesOf, machineModel,
  renderCall, renderOf, rowOf, run, useBuild, useDir, type Planted,
} from './helpers.ts';

const bin = useBuild();
const dir = useDir();

function overLimitRun(planted?: Planted) {
  const out = mkdtempSync(join(dir(), 'over-limit-'));
  const [frames, render] = run(bin(), out, [framesCall({ over_limit_at: PLANTED }), renderCall(PLANTED, { over_limit: true })], planted);
  const f = framesOf(frames!, 'the frames call with an over-limit pass');
  const row = rowOf(f, PLANTED);
  expect(row.over_limit_ms, `frame ${PLANTED} ran the over-limit compute pass and reports how long it ran`).not.toBeNull();
  const reading = { model: machineModel(), over_limit_ms: row.over_limit_ms, failed: !row.drawn, errors: f.errors };
  console.log(`${AC2} reading: ${JSON.stringify(reading)}`);
  return { f, reading, render: renderOf(render!), written: filesIn(out) };
}

describe(`${AC2} a compute pass past the GPU's time limit, run for real with a window on screen`, () => {
  it(`${AC2} the view keeps frame ${PLANTED - 1} and the canonical render of frame ${PLANTED} reports the failure and leaves no file; BLOCKED if the OS never fails the pass`, () => {
    const { f, reading, render, written } = overLimitRun();
    if (reading.failed === false && f.errors.length === 0) blocked(`the OS never failed the over-limit pass on ${reading.model} (${reading.over_limit_ms} ms)`);
    expect(failedFrameProblems(f, PLANTED), 'the failed frame never reads as finished').toEqual([]);
    expect(f.errors.map((e) => ({ view: e.view, frame: e.frame })), 'the error names the view and frame').toEqual([{ view: SCENE, frame: PLANTED }]);
    expect(failedRenderProblems(render, PLANTED, written), 'the canonical render reports the failure and writes nothing').toEqual([]);
  }, 3_600_000);

  it(`${AC2} a reader that ignores status (--planted reads_ignoring_status) writes a file and fails, naming the frame`, () => {
    const { reading, render, written } = overLimitRun('reads_ignoring_status');
    if (reading.failed === false && reading.errors.length === 0) blocked(`the OS never failed the over-limit pass on ${reading.model} (${reading.over_limit_ms} ms)`);
    const problems = failedRenderProblems(render, PLANTED, written);
    expect(problems.some((p) => p.startsWith(`frame ${PLANTED}: the render wrote `)), `the check fails the planted reader, naming frame ${PLANTED}: ${problems.join('; ')}`).toBe(true);
  }, 3_600_000);
});
