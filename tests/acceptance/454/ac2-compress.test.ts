import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { AC, DEFECTS, ENGINE, TIMEOUT, TOOL, doneWith, failedWith, namesCount, plant, plantWrites, proof, reasonOf, runJob, shadingCounts, worldOf } from './helpers.ts';
import { chestGlb, zeroAreaFaceIds } from './meshes.ts';

const world = () => worldOf('ac2', { plugins: [ENGINE] });
const NONE = Object.fromEntries(DEFECTS.map((d) => [d, 0]));

function dracoTool(): string {
  const manifest = JSON.parse(readFileSync(join(ENGINE, 'deepbuild.json'), 'utf8')) as { job_tools?: { kind: string; tool: string }[] };
  const others = (manifest.job_tools ?? []).filter((t) => t.kind === 'compress' && t.tool !== TOOL.compress).map((t) => t.tool);
  expect(others.length, `packages/jobs/engine lists at most one compress tool beside ${TOOL.compress}, which runs draco (README: Surface choices): ${others.join(', ')}`).toBeLessThanOrEqual(1);
  return others[0] ?? TOOL.compress;
}

describe(`${AC[2]} the chest compressed passes geometry.shading on its decoded output, and a quantizer that collapses a sliver fails naming the face`, () => {
  it(`${AC[2]} the chest with a 2 mm sliver, compressed with meshopt and quantize on ${TOOL.compress} and with draco, is done each time with no defect in or out of geometry.shading`, async () => {
    const w = await world();
    const chest = chestGlb(true).bytes;
    const meshopt = await runJob(w, 'compress', TOOL.compress, { mesh: 'meshopt', quantize: true }, [{ name: 'mesh', bytes: chest }]);
    proof('ac2-meshopt.json', meshopt.value);
    doneWith(meshopt, 'the chest compressed with meshopt and quantize');
    expect({ in: shadingCounts(meshopt, 'input', 'meshopt'), out: shadingCounts(meshopt, 'output', 'meshopt') }, 'geometry.shading on the chest and on the decoded meshopt output').toEqual({ in: NONE, out: NONE });

    const draco = await runJob(w, 'compress', dracoTool(), { mesh: 'draco' }, [{ name: 'mesh', bytes: chest }]);
    proof('ac2-draco.json', draco.value);
    doneWith(draco, 'the chest compressed with draco');
    expect({ in: shadingCounts(draco, 'input', 'draco'), out: shadingCounts(draco, 'output', 'draco') }, 'geometry.shading on the chest and on the decoded draco output').toEqual({ in: NONE, out: NONE });
  }, TIMEOUT);

  it(`${AC[2]} the planted quantize-cm, which snaps the chest to a 1 cm grid and so collapses its sliver to zero area, fails naming degenerate_faces 1 and that face`, async () => {
    const w = await world();
    const { bytes: chest, sliver } = chestGlb(true);
    const params = { mesh: 'none', quantize: true };
    const tool = await plant(w, 'compress', 'quantize-cm', [chest]);
    const wrote = plantWrites(w, tool, params, { mesh: chest });
    const face = `0:${sliver}`;
    expect({ before: zeroAreaFaceIds(chest), after: zeroAreaFaceIds(wrote.mesh!) }, 'the faces of zero area before and after the planted quantizer, by this suite\'s own reading').toEqual({ before: [], after: [face] });

    const bad = await runJob(w, 'compress', tool, params, [{ name: 'mesh', bytes: chest }]);
    proof('ac2-sliver.json', { reply: bad.value, face });
    failedWith(bad, `the chest compressed on ${tool}`);
    const reason = reasonOf(bad);
    expect(namesCount(reason, 'degenerate_faces', 1), `the reason names degenerate_faces and its count 1: ${reason}`).toBe(true);
    expect(new RegExp(`(?<![\\d:])${face}(?![\\d:])`).test(reason), `the reason names the collapsed face ${face}: ${reason}`).toBe(true);
  }, TIMEOUT);
});
