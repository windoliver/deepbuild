import { mkdtempSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { AC3, PLANTED, failedRenderProblems, filesIn, renderCall, renderOf, run, useBuild, useDir, type Planted } from './helpers.ts';

const bin = useBuild();
const dir = useDir();

const FAILED = { plant_buffers: [{ frame: PLANTED, buffers: [{ label: 'only', status: 'error' }] }] };

function rendered(extra: object, planted?: Planted) {
  const out = mkdtempSync(join(dir(), 'render-'));
  const reply = run(bin(), out, [renderCall(PLANTED, extra as never)], planted)[0]!;
  return { render: renderOf(reply), written: filesIn(out) };
}

describe(`${AC3} a frame with a failed buffer is never settled and never feeds a content key or a receipt`, () => {
  it(`${AC3} the canonical render of frame ${PLANTED} settles and writes its file, and with its buffer failed it reports gpu_failed, unsettled, with no content key, receipt or file`, () => {
    const good = rendered({});
    expect(good.render.settled, `the healthy render settles: ${good.render.message}`).toBe(true);
    expect(good.render.pixel_hash, 'the healthy render has a content key').toMatch(/^[0-9a-f]{64}$/);
    expect(good.written, 'the healthy render writes the one file it names').toEqual([good.render.file]);
    const failed = rendered(FAILED);
    expect(failedRenderProblems(failed.render, PLANTED, failed.written), 'the failed frame feeds nothing').toEqual([]);
  }, 3_600_000);

  it(`${AC3} a view that trusts work-done (--planted trusts_work_done) settles the failed frame and fails`, () => {
    const failed = rendered(FAILED, 'trusts_work_done');
    expect(failedRenderProblems(failed.render, PLANTED, failed.written), 'the check names the frame').toContain(`frame ${PLANTED}: the render reads settled`);
  }, 3_600_000);
});
