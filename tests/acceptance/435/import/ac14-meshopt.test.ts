import { describe, expect, it } from 'vitest';
import { none, useDir, useGpu } from '../../423/helpers.ts';
import { cornersOf } from '../../1984-redraft-a/fixtures.ts';
import { readGlb, triangleCorners } from '../../1984-redraft-a/gltf.ts';
import { DECODE_TOOL, convertIn, heldOrBlocked, openWorld, output, privateRunnerModules, show, stored } from '../../1984-redraft-a/helpers.ts';
import { khrMeshoptGlb } from './fixtures.ts';
import { AC, TIMEOUT, admittedMesh, probeOne, refusalFailures, sha256 } from './helpers.ts';

const gpu = useGpu();
const dir = useDir();
const RIDGE = 'ridge-khr-meshopt.glb';

describe(`${AC[14]} KHR_meshopt_compression is refused at probe and converts in`, () => {
  it(`${AC[14]} a .glb requiring KHR_meshopt_compression is refused extension_required at probe and converts in through the convert job with positions within its quantization step`, async () => {
    const fixture = await khrMeshoptGlb(await privateRunnerModules().meshoptimizer());
    none(refusalFailures(probeOne(gpu(), dir(), fixture.glb, 'the KHR_meshopt_compression .glb'), 'extension_required', '/extensionsRequired/0', ['KHR_meshopt_compression'], 'the KHR_meshopt_compression .glb'), 'the probe refuses KHR_meshopt_compression, naming it');

    const w = await openWorld([{ name: RIDGE, bytes: fixture.glb, license: { name: 'yours', allows: [] } }]);
    heldOrBlocked(w, DECODE_TOOL);
    const ran = await convertIn(w, DECODE_TOOL, { from: 'gltf', to: 'glb' }, RIDGE);
    expect(ran.value.status, `the convert of ${RIDGE} on ${DECODE_TOOL} is done: ${ran.text.slice(0, 1500)}`).toBe('done');
    const mesh = output(ran, 'mesh');
    const copy = stored(w, mesh.sha256);
    expect(copy && sha256(copy), `the evidence store holds the converted copy under outputs.mesh.sha256 (${show(ran.value.outputs)})`).toBe(mesh.sha256);
    const got = triangleCorners(readGlb(copy!)).world;
    const want = cornersOf(fixture.positions, fixture.indices);
    expect(got.length, `the converted copy holds the source's ${want.length / 3} triangle corners`).toBe(want.length);
    const worst = want.reduce((most, v, i) => Math.max(most, Math.abs(v - got[i]!)), 0);
    expect(worst, `every converted position is the source's within its quantization step ${fixture.step}`).toBeLessThanOrEqual(fixture.step);
    admittedMesh(probeOne(gpu(), dir(), copy!, 'the converted copy'), 'the converted copy');
  }, TIMEOUT);
});
