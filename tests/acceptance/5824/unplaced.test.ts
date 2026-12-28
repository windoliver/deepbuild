import { describe, expect, it } from 'vitest';
import { FEATURES, LOCAL_TONE, PLAIN } from './fixture.ts';
import { AC, RECT_SUITE, TIMEOUT, answerFailures, drawIntoRectangle, failsNaming, none, refusalFailures, requireGpu, runRectSuite, useGpu } from './helpers.ts';

const bin = useGpu();

describe('#5824 view_rectangle refuses a scene whose passes do not take the view offset', () => {
  it(`${AC[1]} #458's fixture with one more feature that turns on a pass of the table is refused with unplaced_pass naming that pass and writes no target file: ${FEATURES.map((f) => f.pass).join(', ')}`, () => {
    requireGpu();
    none(FEATURES.flatMap((f) => refusalFailures(drawIntoRectangle(bin(), f), f)), 'each feature is refused, naming its pass, with nothing written');
  }, TIMEOUT);

  it(`${AC[1]} a planted guard that lets the look's local tone map through draws into the rectangle and fails, naming scene3d.local_tone`, () => {
    requireGpu();
    const planted = 'unplaced_guard_passes_local_tone';
    failsNaming(refusalFailures(drawIntoRectangle(bin(), LOCAL_TONE, planted), LOCAL_TONE), /answered with .*; it should be refused with "unplaced_pass" naming "scene3d\.local_tone"/, planted);
  }, TIMEOUT);

  it(`${AC[2]} #458's fixture with no such feature still answers, every target of its three draws written`, () => {
    requireGpu();
    none(answerFailures(drawIntoRectangle(bin(), PLAIN)), "#458's fixture answers");
  }, TIMEOUT);

  it(`${AC[2]} a planted guard that refuses the depth of field #5695 placed fails on #458's fixture, naming scene3d.dof`, () => {
    requireGpu();
    const planted = 'unplaced_guard_refuses_dof';
    failsNaming(answerFailures(drawIntoRectangle(bin(), PLAIN, planted)), /refused with "unplaced_pass" naming "scene3d\.dof"/, planted);
  }, TIMEOUT);

  it(`${AC[2]} ${RECT_SUITE}/ still passes 5 of 5`, () => {
    const run = runRectSuite();
    expect({ passed: run.passed, total: run.total }, `${run.said}\n  ${run.failed.join('\n  ')}`).toEqual({ passed: 5, total: 5 });
  }, TIMEOUT);
});
