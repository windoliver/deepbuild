import { describe, expect, it } from 'vitest';
import { REMESH_QUAD, bumpSphere } from './castle.ts';
import { glb, merge, readGlb, twoSidedError } from './fixtures/planted/mesh.mjs';
import { AC, TIMEOUT, brief, hubOf, installPlanted, jsonOf, mustBeDone, ok, proof, runJob, statusOf, writeInput } from './helpers.ts';

const PLANTED = 'half-error@1.0.0';
const CHECK = 'remesh.error';

describe(`${AC[10]} a remesh records the error it measures, never the tool's, and holds it to max_error`, () => {
  it(`${AC[10]} the planted ${PLANTED} that reports half the measured error has the measured error in the receipt, and fails ${CHECK} naming max_error when max_error sits between the two`, async () => {
    const hub = await hubOf(['remesh']);
    const source = bumpSphere();
    const input = writeInput(hub, 'bump-sphere.glb', glb([source]));
    ok(await installPlanted(hub, 'remesh', PLANTED, { mode: 'half_error' }), `the planted ${PLANTED} installed and listed for remesh`);
    const run = await runJob(hub, 'remesh', REMESH_QUAD, [{ name: 'mesh', path: input.path }], PLANTED);
    const d = await mustBeDone(hub, run, `the quad remesh on ${PLANTED}`, ['mesh', 'report']);
    const measured = twoSidedError(merge(readGlb(d.files.mesh!)), source);
    const told = Number(jsonOf(d.files.report!, `${PLANTED}'s report`).error);
    const recorded = Number(d.receipt.error);
    proof('ac10-recorded.json', { reply: run.outcome.value, measured, told, recorded });
    expect(Math.abs(told - measured / 2), `the plant's report says half this suite's measure (${measured}): ${told}`).toBeLessThan(0.05 * measured);
    expect(Math.abs(recorded - measured), `the receipt's error is the measured ${measured}, within 25%, not the tool's ${told}: ${brief(run)}`).toBeLessThanOrEqual(0.25 * measured);

    const cap = 0.7 * measured;
    const capped = await runJob(hub, 'remesh', { ...REMESH_QUAD, max_error: cap }, [{ name: 'mesh', path: input.path }], PLANTED);
    proof('ac10-capped.json', { reply: capped.outcome.value, cap });
    expect({ status: statusOf(capped.outcome), check: capped.outcome.value.check }, `the remesh with max_error ${cap}, above the tool's ${told} and under the measured ${measured}: ${brief(capped)}`).toEqual({ status: 'failed', check: CHECK });
    expect(String(capped.outcome.value.reason ?? ''), 'the reason names max_error').toMatch(/max_error/);
  }, TIMEOUT);
});
