import { describe, expect, it } from 'vitest';
import { binaryFbx } from './fbx.ts';
import { glbWorldBounds, isGlb, khronosValidate, type Bounds, type Vec3 } from './glb.ts';
import {
  AC1, ASSET_TOOLS, TIMEOUT, install, installPrivateRunnerPlugin, kindsListed, openWorld, outputEntry, runJob, sha256, show, shown, startPrivateRunner, stored, storedFilesWhere,
  type World, type YourFile,
} from './helpers.ts';

const TOOL = 'fbx-convert@2020.3.7';
const LICENSE = { name: 'CC-BY-4.0', allows: ['export', 'report'] as const };
const CENTIMETRES = 1;
const Z_UP_FRONT_MINUS_Y = { upAxis: 2, upAxisSign: 1, frontAxis: 1, frontAxisSign: -1, coordAxis: 0, coordAxisSign: 1 };
const CORNERS_CM: Vec3[] = [];
for (const z of [2.5, 25]) for (const y of [-30, 7.5]) for (const x of [-12.5, 40]) CORNERS_CM.push([x, y, z]);
const QUADS = [[0, 2, 3, 1], [4, 5, 7, 6], [0, 1, 5, 4], [2, 6, 7, 3], [0, 4, 6, 2], [1, 3, 7, 5]];
const KEPT_FRACTION = 0.6;

const crate = binaryFbx({ name: 'crate', positions: CORNERS_CM, polygons: QUADS }, { unitScaleFactor: CENTIMETRES, ...Z_UP_FRONT_MINUS_Y });
const cut = crate.subarray(0, Math.floor(crate.length * KEPT_FRACTION));
const FILES: YourFile[] = [
  { name: 'crate.fbx', bytes: crate, license: LICENSE },
  { name: 'crate-cut.fbx', bytes: cut, license: LICENSE },
];

function zUpCentimetresToYUpMetres([x, y, z]: Vec3): Vec3 { return [x / 100, z / 100, -y / 100]; }
function boundsOf(points: Vec3[]): Bounds {
  const min = [0, 1, 2].map((k) => Math.min(...points.map((p) => p[k]!))) as Vec3;
  const max = [0, 1, 2].map((k) => Math.max(...points.map((p) => p[k]!))) as Vec3;
  return { min, max };
}
const withinRelative = (got: Vec3, want: Vec3, tolerance: number): boolean => want.every((v, k) => Math.abs(got[k]! - v) <= tolerance * Math.abs(v));

interface Converting { w: World; crateSha: string; cutSha: string }
let opened: Promise<Converting> | undefined;
function converting(): Promise<Converting> {
  opened ??= (async () => {
    const { w, shas: [crateSha, cutSha] } = await openWorld(FILES);
    const assetTools = await install(w, ASSET_TOOLS);
    expect(assetTools.code, `deep install packages/jobs/asset-tools loads it: ${shown(assetTools)}`).toBe(0);
    const kinds = await kindsListed(w);
    expect(kinds.find((k) => k.kind === 'convert')?.plugin, `deep_job lists the job kind convert from deepbuild/asset-tools; it lists ${kinds.map((k) => `${String(k.kind)} (${String(k.plugin)})`).join(', ')}`).toBe('deepbuild/asset-tools');
    const runner = await startPrivateRunner(TOOL);
    const plugin = await installPrivateRunnerPlugin(w, runner);
    expect(plugin.code, `the private runner's plug-in, joining ${runner.capabilities.join(', ')} to convert at run {url}, installs: ${shown(plugin)}`).toBe(0);
    return { w, crateSha: crateSha!, cutSha: cutSha! };
  })();
  return opened;
}

describe(`${AC1} an FBX in centimetres with Z up converts through the FBX writer's own tool to a .glb in metres with +Y up, and a truncated FBX fails`, () => {
  it(`${AC1} an FBX in centimetres with Z up converts to a .glb the Khronos validator passes with no errors, its bounds the source's in metres with +Y up within 1e-6 relative, with the source's license`, async () => {
    const { w, crateSha } = await converting();
    const ran = await runJob(w, 'convert', TOOL, { from: 'fbx', to: 'glb' }, [{ name: 'file', sha256: crateSha }]);
    expect(ran.value.status, `the convert of crate.fbx to .glb on ${TOOL} is done: ${ran.text.slice(0, 1500)}`).toBe('done');
    const mesh = outputEntry(ran, 'mesh');
    const glb = stored(w, mesh?.sha256);
    expect(glb && sha256(glb), `the evidence store holds the .glb under outputs.mesh.sha256 (${show(ran.value.outputs, 600)})`).toBe(mesh?.sha256);
    const validation = await khronosValidate(glb!);
    expect(validation, 'the Khronos glTF validator finds no errors in the .glb').toEqual({ numErrors: 0, errors: [] });
    const want = boundsOf(CORNERS_CM.map(zUpCentimetresToYUpMetres));
    const got = glbWorldBounds(glb!);
    expect(withinRelative(got.min, want.min, 1e-6) && withinRelative(got.max, want.max, 1e-6), `the .glb's world bounds ${show(got)} equal the source's in metres with +Y up ${show(want)} within 1e-6 relative`).toBe(true);
    expect(mesh?.license, `the .glb carries crate.fbx's license ${show(LICENSE)} (${show(ran.value.outputs, 600)})`).toEqual(LICENSE);
  }, TIMEOUT);

  it(`${AC1} a truncated FBX fails the convert, naming the file, and writes no asset`, async () => {
    const { w, cutSha } = await converting();
    const glbsBefore = storedFilesWhere(w, isGlb);
    const ran = await runJob(w, 'convert', TOOL, { from: 'fbx', to: 'glb' }, [{ name: 'file', sha256: cutSha }]);
    const reason = String(ran.value.reason ?? '');
    expect(ran.value.status, `the convert of the truncated crate-cut.fbx is failed: ${ran.text.slice(0, 1500)}`).toBe('failed');
    expect(reason.includes(cutSha) || reason.includes('crate-cut.fbx'), `the failure names the truncated file by its sha256 ${cutSha} or its name crate-cut.fbx: ${reason.slice(0, 1500)}`).toBe(true);
    expect(ran.value.outputs, 'the failed convert keeps no output').toBeUndefined();
    expect(storedFilesWhere(w, isGlb), 'the failed convert writes no .glb to the evidence store').toEqual(glbsBefore);
  }, TIMEOUT);
});
