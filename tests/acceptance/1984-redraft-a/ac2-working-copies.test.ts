import { describe, expect, it } from 'vitest';
import { cornersOf, dracoGlb, meshoptKtx2Glb, uastcKtx2, wavyGrid, type Grid } from './fixtures.ts';
import { readGlb, triangleCorners, validate } from './gltf.ts';
import { AC2, DECODE_TOOL, REPO, TIMEOUT, convertIn, heldOrBlocked, openWorld, output, privateRunnerModules, sha256, show, stored, type World } from './helpers.ts';

const LICENSE = { name: 'yours', allows: [] };
const DRACO = 'quarry-draco.glb';
const MESHOPT = 'dune-meshopt-ktx2.glb';

interface Delivered { bytes: Buffer; original: Grid; step: number }
interface Opened { w: World; files: Record<string, Delivered> }
let opened: Promise<Opened> | undefined;
function world(): Promise<Opened> {
  opened ??= (async () => {
    const { draco3d, meshoptimizer } = privateRunnerModules();
    const draco = await dracoGlb(draco3d, wavyGrid(8, 6, [-1.05, 0.33, -0.72], [2.4, 0.85, 1.65]), 14);
    const meshopt = await meshoptKtx2Glb(await meshoptimizer(), wavyGrid(9, 6, [2.25, -0.8, -1.3], [3.1, 0.47, 2.6]), await uastcKtx2(REPO));
    const files = { [DRACO]: { bytes: draco.glb, original: draco.original, step: draco.step }, [MESHOPT]: { bytes: meshopt.glb, original: meshopt.original, step: meshopt.step } };
    const w = await openWorld(Object.entries(files).map(([name, f]) => ({ name, bytes: f.bytes, license: LICENSE })));
    return { w, files };
  })();
  return opened;
}

async function convertsIntoAWorkingCopy(name: string): Promise<void> {
  const { w, files } = await world();
  heldOrBlocked(w, DECODE_TOOL);
  const delivered = files[name]!;
  const ran = await convertIn(w, DECODE_TOOL, { from: 'gltf', to: 'glb' }, name);
  expect(ran.value.status, `the convert of ${name} on ${DECODE_TOOL} is done: ${ran.text.slice(0, 1500)}`).toBe('done');
  const mesh = output(ran, 'mesh');
  const copy = stored(w, mesh.sha256);
  expect(copy && sha256(copy), `the evidence store holds the working copy under outputs.mesh.sha256 (${show(ran.value.outputs)})`).toBe(mesh.sha256);
  const report = await validate(copy!);
  expect(report.errors, `the Khronos validator finds no error in the working copy of ${name}: ${show(report.messages, 1500)}`).toBe(0);
  const got = triangleCorners(readGlb(copy!)).world;
  const want = cornersOf(delivered.original.positions, delivered.original.indices);
  expect(got.length, `the working copy of ${name} holds the source's ${want.length / 3} triangle corners`).toBe(want.length);
  const worst = want.reduce((most, v, i) => Math.max(most, Math.abs(v - got[i]!)), 0);
  expect(worst, `every position of the working copy is the source's within its quantization step ${delivered.step}`).toBeLessThanOrEqual(delivered.step);
  expect(mesh.sha256, 'the working copy is a new file by its own hash').not.toBe(w.sources[name]);
  expect(stored(w, w.sources[name])?.equals(delivered.bytes), `the delivered ${name} stays in the evidence store as it came`).toBe(true);
}

describe(`${AC2} compressed .glb files convert into working copies, the delivered file kept as it came`, () => {
  it(`${AC2} a Draco .glb converts into a working copy that the validator passes, with positions the source's within its quantization step, while the delivered file stays as it came`, () => convertsIntoAWorkingCopy(DRACO), TIMEOUT);
  it(`${AC2} a meshopt .glb with KTX2 images converts into a working copy that the validator passes, with positions the source's within its quantization step, while the delivered file stays as it came`, () => convertsIntoAWorkingCopy(MESHOPT), TIMEOUT);
});
