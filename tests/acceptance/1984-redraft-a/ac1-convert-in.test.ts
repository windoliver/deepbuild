import { describe, expect, it } from 'vitest';
import { boxFbxCentimetresZUp, cornersOf, decodeDraco, dracoGlb, dracoPayload, wavyGrid, type Vec3 } from './fixtures.ts';
import { bounds, readGlb, triangleCorners, validate } from './gltf.ts';
import { AC1, DECODE_TOOL, FBX_TOOL, TIMEOUT, convertIn, heldOrBlocked, openWorld, output, privateRunnerModules, sha256, show, stored, storedGlbs, type World } from './helpers.ts';

const LICENSE = { name: 'CC-BY-4.0 crate by the fixture author', allows: ['export', 'report'] as const };
const CRATE_MIN: Vec3 = [-10, 20, 5];
const CRATE_MAX: Vec3 = [30, 60, 125];
const CRATE = 'crate-cm-zup.fbx';
const CUT = 'crate-cut.fbx';
const TERRACE = 'terrace-draco.glb';

interface Opened { w: World; draco3d: any; terrace: Buffer; crate: Buffer }
let opened: Promise<Opened> | undefined;
function world(): Promise<Opened> {
  opened ??= (async () => {
    const { draco3d } = privateRunnerModules();
    const crate = boxFbxCentimetresZUp(CRATE_MIN, CRATE_MAX);
    const terrace = (await dracoGlb(draco3d, wavyGrid(7, 5, [-0.37, 0.12, 0.4], [1.58, 0.61, 1.9]), 11)).glb;
    const w = await openWorld([
      { name: CRATE, bytes: crate, license: LICENSE },
      { name: CUT, bytes: crate.subarray(0, Math.floor(crate.length / 2)), license: LICENSE },
      { name: TERRACE, bytes: terrace, license: LICENSE },
    ]);
    return { w, draco3d, terrace, crate };
  })();
  return opened;
}

const metresYUp = ([x, y, z]: Vec3): Vec3 => [x / 100, z / 100, -y / 100];

describe(`${AC1} convert in: files become a .glb in metres with +Y up, compressed meshes decoded`, () => {
  it(`${AC1} an FBX in centimetres with Z up converts on the FBX writer's own tool to a .glb the validator passes, with the source's bounds in metres with +Y up and its license, and a truncated FBX fails naming the file and writes no asset`, async () => {
    const { w } = await world();
    heldOrBlocked(w, FBX_TOOL);
    const ran = await convertIn(w, FBX_TOOL, { from: 'fbx', to: 'glb' }, CRATE);
    expect(ran.value.status, `the convert of ${CRATE} on ${FBX_TOOL} is done: ${ran.text.slice(0, 1500)}`).toBe('done');
    const mesh = output(ran, 'mesh');
    const glb = stored(w, mesh.sha256);
    expect(glb && sha256(glb), `the evidence store holds the .glb under outputs.mesh.sha256 (${show(ran.value.outputs)})`).toBe(mesh.sha256);
    const report = await validate(glb!);
    expect(report.errors, `the Khronos validator finds no error in the converted .glb: ${show(report.messages, 1500)}`).toBe(0);
    const got = bounds(triangleCorners(readGlb(glb!)).world);
    const a = metresYUp(CRATE_MIN);
    const b = metresYUp(CRATE_MAX);
    const want = { min: [0, 1, 2].map((k) => Math.min(a[k]!, b[k]!)), max: [0, 1, 2].map((k) => Math.max(a[k]!, b[k]!)) };
    const tolerance = 1e-6 * Math.max(...want.min.map(Math.abs), ...want.max.map(Math.abs));
    for (const side of ['min', 'max'] as const) for (let k = 0; k < 3; k++) {
      expect(Math.abs(got[side][k]! - want[side][k]!), `the .glb's world bounds ${show(got)} are the source's in metres with +Y up ${show(want)} within 1e-6 relative (${side}[${k}])`).toBeLessThanOrEqual(tolerance);
    }
    expect(mesh.license, `the converted asset carries the source's license (${show(mesh)})`).toEqual({ name: LICENSE.name, allows: [...LICENSE.allows] });

    const before = storedGlbs(w);
    const cut = await convertIn(w, FBX_TOOL, { from: 'fbx', to: 'glb' }, CUT);
    expect(cut.value.status, `the convert of the truncated ${CUT} fails: ${cut.text.slice(0, 1500)}`).toBe('failed');
    const reason = String(cut.value.reason ?? '');
    expect(reason.includes(CUT) || reason.includes(w.sources[CUT]!), `the failure names the file, ${CUT} or its sha256: ${reason}`).toBe(true);
    expect(output(cut, 'mesh').sha256, `the failed convert answers no mesh: ${show(cut.value.outputs)}`).toBeUndefined();
    expect(storedGlbs(w), 'the failed convert writes no .glb into the evidence store').toEqual(before);
  }, TIMEOUT);

  it(`${AC1} a .glb whose meshes require KHR_draco_mesh_compression converts in to a .glb that requires no extension, whose positions equal the source's decoded positions bit for bit`, async () => {
    const { w, draco3d, terrace } = await world();
    heldOrBlocked(w, DECODE_TOOL);
    const ran = await convertIn(w, DECODE_TOOL, { from: 'gltf', to: 'glb' }, TERRACE);
    expect(ran.value.status, `the convert of ${TERRACE} on ${DECODE_TOOL} is done: ${ran.text.slice(0, 1500)}`).toBe('done');
    const mesh = output(ran, 'mesh');
    const glb = stored(w, mesh.sha256);
    expect(glb && sha256(glb), `the evidence store holds the .glb under outputs.mesh.sha256 (${show(ran.value.outputs)})`).toBe(mesh.sha256);
    const copy = readGlb(glb!);
    expect(copy.json.extensionsRequired ?? [], 'the converted .glb requires no extension').toEqual([]);
    const corners = triangleCorners(copy);
    expect(new Set(corners.localTypes), 'the converted positions are 32-bit floats, as the decoded source is').toEqual(new Set([5126]));
    const { compressed, attributeId } = dracoPayload(terrace);
    const decoded = await decodeDraco(draco3d, compressed, attributeId);
    const want = Buffer.from(new Float32Array(cornersOf(decoded.positions, decoded.indices)).buffer);
    const got = Buffer.from(new Float32Array(corners.local).buffer);
    expect(got.length, 'the converted .glb holds as many triangle corners as the decoded source').toBe(want.length);
    expect(got.equals(want), 'each triangle corner position equals the source decoded by draco3d bit for bit').toBe(true);
  }, TIMEOUT);
});
