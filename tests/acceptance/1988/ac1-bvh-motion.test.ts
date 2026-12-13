import { describe, expect, it } from 'vitest';
import { BVH_FRAMES, BVH_FRAME_TIME, bvhToGlb, humanoidBvh, skinName, testSkinGlb } from './bvh.ts';
import { animationNamed, direction, isGlb, nodeNamed, positionOf, readGlb, within, worldMatrices, type Vec3 } from './glb.ts';
import {
  AC1, ASSET_TOOLS, HUMANOID_REQUIRED, TIMEOUT, install, installPlantedRunnerPlugin, installPrivateRunnerPlugin, kindsListed, openWorld, outputEntry, retargetClip, runJob, sha256, show, shown,
  startPlantedRunner, startPrivateRunner, stored, storedFilesWhere, type PlantedTool, type World, type YourFile,
} from './helpers.ts';

const TOOL = 'bvh-convert@1.0.0';
const PLANTED: PlantedTool = { tool: 'bvh-hips-xyz-order@1.0.0', path: '/bvh-hips-xyz-order', convert: (file) => bvhToGlb(file.toString('utf8'), 'XYZ') };
const LICENSE = { name: 'CC-BY-4.0', allows: ['export', 'report'] as const };
const BVH = humanoidBvh();
const FILES: YourFile[] = [
  { name: 'walk.bvh', bytes: Buffer.from(BVH), license: LICENSE },
  { name: 'test-skin.glb', bytes: testSkinGlb(), license: LICENSE },
];
const PLUS_Z: Vec3 = [0, 0, 1];
const MINUS_X: Vec3 = [-1, 0, 0];
const FRAME_SECONDS = Array.from({ length: BVH_FRAMES }, (_, i) => i * BVH_FRAME_TIME);

function spineDirections(glb: Buffer, clip: string, hips: string, spine: string): Vec3[] {
  const g = readGlb(glb);
  const channels = animationNamed(g, clip);
  if (!channels) throw Error(`the .glb holds no animation named ${clip}; it holds ${show((g.json.animations ?? []).map((a: { name?: string }) => a.name))}`);
  const h = nodeNamed(g, hips);
  const s = nodeNamed(g, spine);
  return FRAME_SECONDS.map((t) => { const world = worldMatrices(g, channels, t); return direction(positionOf(world.get(h)!), positionOf(world.get(s)!)); });
}
const pointsAlong = (dirs: Vec3[], want: Vec3): boolean => dirs.length === BVH_FRAMES && dirs.every((d) => within(d, want, 1e-6));

interface Opened { w: World; bvhSha: string; skinSha: string }
let opened: Promise<Opened> | undefined;
function world(): Promise<Opened> {
  opened ??= (async () => {
    const { w, shas: [bvhSha, skinSha] } = await openWorld(FILES);
    const assetTools = await install(w, ASSET_TOOLS);
    expect(assetTools.code, `deep install packages/jobs/asset-tools loads it: ${shown(assetTools)}`).toBe(0);
    const kinds = await kindsListed(w);
    expect(kinds.find((k) => k.kind === 'convert')?.plugin, `deep_job lists convert from deepbuild/asset-tools; it lists ${kinds.map((k) => `${String(k.kind)} (${String(k.plugin)})`).join(', ')}`).toBe('deepbuild/asset-tools');
    return { w, bvhSha: bvhSha!, skinSha: skinSha! };
  })();
  return opened;
}

interface Converted extends Opened { glbSha: string; glb: Buffer }
let converting: Promise<Converted> | undefined;
function converted(): Promise<Converted> {
  converting ??= (async () => {
    const o = await world();
    const runner = await startPrivateRunner(TOOL);
    const plugin = await installPrivateRunnerPlugin(o.w, runner);
    expect(plugin.code, `the private runner's plug-in, joining ${runner.capabilities.join(', ')} to convert, installs: ${shown(plugin)}`).toBe(0);
    const ran = await runJob(o.w, 'convert', TOOL, { from: 'bvh', to: 'glb' }, [{ name: 'file', sha256: o.bvhSha }]);
    expect(ran.value.status, `the convert of walk.bvh to .glb on ${TOOL} is done: ${ran.text.slice(0, 1500)}`).toBe('done');
    const glbSha = String(outputEntry(ran, 'mesh')?.sha256);
    const glb = stored(o.w, glbSha);
    expect(glb && sha256(glb), `the evidence store holds the .glb under outputs.mesh.sha256 (${show(ran.value.outputs, 600)})`).toBe(glbSha);
    return { ...o, glbSha, glb: glb! };
  })();
  return converting;
}

async function boneMap(w: World, sha: string, name: string): Promise<Buffer> {
  const ran = await runJob(w, 'bone_map', 'humanoid-map@1.0.0', { profiles: ['humanoid'], require: HUMANOID_REQUIRED }, [{ name: 'mesh', sha256: sha }]);
  expect(ran.value.status, `the bone_map of ${name} on humanoid-map@1.0.0 is done: ${ran.text.slice(0, 1500)}`).toBe('done');
  const map = stored(w, outputEntry(ran, 'bone_map')?.sha256);
  expect(map, `the evidence store holds ${name}'s bone map (${show(ran.value.outputs, 600)})`).not.toBeNull();
  return map!;
}

describe(`${AC1} a humanoid BVH whose hips list Zrotation Xrotation Yrotation converts with its spine along +Z, retargets onto a skin, and a planted X, Y, Z convert fails`, () => {
  it(`${AC1} the BVH keyed Z 90° and X 90° on the hips converts to a .glb whose spine, offset along +Y, points along +Z within 1e-6 in every frame`, async () => {
    const { glb } = await converted();
    const dirs = spineDirections(glb, 'motion', 'Hips', 'Spine');
    expect(pointsAlong(dirs, PLUS_Z), `the spine's direction from the hips at each of the ${BVH_FRAMES} frames is +Z within 1e-6: ${show(dirs)}`).toBe(true);
  }, TIMEOUT);

  it(`${AC1} the converted clip, mapped by bone_map jobs, retargets onto a test skin with the same rest pose with its spine along +Z in every frame`, async () => {
    const { w, glb, glbSha, skinSha } = await converted();
    const skin = stored(w, skinSha)!;
    const fromMap = await boneMap(w, glbSha, 'the converted .glb');
    const toMap = await boneMap(w, skinSha, 'the test skin');
    const re = await retargetClip({ from: { asset: glbSha, animation: 'motion' }, to: skinSha, profile: 'humanoid' }, { from: glb, to: skin, from_map: fromMap, to_map: toMap });
    expect(re.clip, `deep-retarget@1.0.0 writes a clip onto the test skin: refused ${String(re.refused)}; ${shown(re.ran)}`).toBeInstanceOf(Buffer);
    const dirs = spineDirections(re.clip!, 'motion', skinName('Hips'), skinName('Spine'));
    expect(pointsAlong(dirs, PLUS_Z), `the test skin's spine direction from its hips at each of the ${BVH_FRAMES} frames is +Z within 1e-6: ${show(dirs)}`).toBe(true);
  }, TIMEOUT);

  it(`${AC1} a planted convert that multiplies the hips' rotations as Rx · Ry · Rz points the spine along −X and fails, naming the joint and the frame, keeping nothing`, async () => {
    const { w, bvhSha } = await world();
    const runner = await startPlantedRunner([PLANTED]);
    const plugin = await installPlantedRunnerPlugin(w, runner, [PLANTED]);
    expect(plugin.code, `the planted runner's plug-in, joining ${PLANTED.tool} to convert, installs: ${shown(plugin)}`).toBe(0);
    const glbsBefore = storedFilesWhere(w, isGlb);
    const ran = await runJob(w, 'convert', PLANTED.tool, { from: 'bvh', to: 'glb' }, [{ name: 'file', sha256: bvhSha }]);
    const answered = runner.answered.get(PLANTED.tool)!;
    expect(answered.length, `the hub sent walk.bvh to the planted ${PLANTED.tool} once: ${ran.text.slice(0, 1500)}`).toBe(1);
    const dirs = spineDirections(answered[0]!, 'motion', 'Hips', 'Spine');
    expect(pointsAlong(dirs, MINUS_X), `the planted .glb's spine points along −X in every frame: ${show(dirs)}`).toBe(true);
    const reason = String(ran.value.reason ?? '');
    expect(ran.value.status, `the planted convert is failed: ${ran.text.slice(0, 1500)}`).toBe('failed');
    const frame = /frame\D{0,3}(\d+)/i.exec(reason);
    expect(reason.includes('Hips') && frame !== null && Number(frame[1]) <= BVH_FRAMES, `the failure names the joint Hips and a frame of the ${BVH_FRAMES}: ${reason.slice(0, 1500)}`).toBe(true);
    expect(ran.value.outputs, 'the failed convert keeps no output').toBeUndefined();
    expect(storedFilesWhere(w, isGlb), 'the failed convert writes no .glb to the evidence store').toEqual(glbsBefore);
  }, TIMEOUT);
});
