import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { bakedAt24FpsGlb, BLEND_SHAPE, CLIP, CLIP_SECONDS, CONTROL_POINTS, FRAME_RATE, JOINTS, SHAPE_DELTAS, skinnedCharacterFbx } from './fbx.ts';
import { animationNamed, isGlb, nodeNamed, readAccessor, readGlb, within, worldMatrices, type Glb } from './glb.ts';
import {
  AC2, ASSET_TOOLS, TIMEOUT, install, installPlantedRunnerPlugin, installPrivateRunnerPlugin, kindsListed, openWorld, outputEntry, runJob, sdkReading, sha256, show, shown,
  startPlantedRunner, startPrivateRunner, stored, storedFilesWhere, type PlantedTool, type World, type YourFile,
} from './helpers.ts';

const TOOL = 'fbx-convert@2020.3.7';
const PLANTED: PlantedTool = { tool: 'fbx-bake-24fps@1.0.0', path: '/fbx-bake-24fps', convert: () => bakedAt24FpsGlb() };
const LICENSE = { name: 'CC-BY-4.0', allows: ['export', 'report'] as const };
const FBX = skinnedCharacterFbx();
const FILES: YourFile[] = [{ name: 'character.fbx', bytes: Buffer.from(FBX, 'latin1'), license: LICENSE }];
const SEED = 1988;
const F32_ROUNDING = 2 ** -23;

function seededSeconds(seed: number, count: number): string[] {
  let a = seed >>> 0;
  const next = () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  return Array.from({ length: count }, () => (next() * CLIP_SECONDS).toFixed(6));
}
const SEEDED = seededSeconds(SEED, 10);

interface Opened { w: World; fbxSha: string }
let opened: Promise<Opened> | undefined;
function world(): Promise<Opened> {
  opened ??= (async () => {
    const { w, shas: [fbxSha] } = await openWorld(FILES);
    const assetTools = await install(w, ASSET_TOOLS);
    expect(assetTools.code, `deep install packages/jobs/asset-tools loads it: ${shown(assetTools)}`).toBe(0);
    const kinds = await kindsListed(w);
    expect(kinds.find((k) => k.kind === 'convert')?.plugin, `deep_job lists convert from deepbuild/asset-tools; it lists ${kinds.map((k) => `${String(k.kind)} (${String(k.plugin)})`).join(', ')}`).toBe('deepbuild/asset-tools');
    return { w, fbxSha: fbxSha! };
  })();
  return opened;
}

let converting: Promise<Opened & { g: Glb }> | undefined;
function converted(): Promise<Opened & { g: Glb }> {
  converting ??= (async () => {
    const o = await world();
    const runner = await startPrivateRunner(TOOL);
    const plugin = await installPrivateRunnerPlugin(o.w, runner);
    expect(plugin.code, `the private runner's plug-in, joining ${runner.capabilities.join(', ')} to convert, installs: ${shown(plugin)}`).toBe(0);
    const ran = await runJob(o.w, 'convert', TOOL, { from: 'fbx', to: 'glb' }, [{ name: 'file', sha256: o.fbxSha }]);
    expect(ran.value.status, `the convert of character.fbx to .glb on ${TOOL} is done: ${ran.text.slice(0, 1500)}`).toBe('done');
    const sha = outputEntry(ran, 'mesh')?.sha256;
    const glb = stored(o.w, sha);
    expect(glb && sha256(glb), `the evidence store holds the .glb under outputs.mesh.sha256 (${show(ran.value.outputs, 600)})`).toBe(sha);
    return { ...o, g: readGlb(glb!) };
  })();
  return converting;
}

describe(`${AC2} a skinned FBX character converts in with its joints, its clip and its blend shape, and a planted 24 fps bake fails`, () => {
  it(`${AC2} the character converts with the same joint count, its clip's duration within one frame, and each joint's world matrix at 10 seeded times within 1e-5 of the pinned tool's own reading`, async () => {
    const { w, g } = await converted();
    const fbxPath = join(w.tmp, 'character.fbx');
    writeFileSync(fbxPath, FBX, 'latin1');
    const reading = await sdkReading(fbxPath, SEEDED);
    const skins = (g.json.skins ?? []) as { joints: number[] }[];
    const jointNames = (skins[0]?.joints ?? []).map((n) => String(g.json.nodes[n]?.name)).sort();
    expect({ skins: skins.length, joints: jointNames }, `the .glb holds one skin whose joints are the FBX's ${JOINTS.length} joints by name`).toEqual({ skins: 1, joints: JOINTS.map((j) => j.name).sort() });
    const clip = animationNamed(g, CLIP);
    expect(clip, `the .glb holds an animation named after the stack ${CLIP}; it holds ${show((g.json.animations ?? []).map((a: { name?: string }) => a.name))}`).toBeDefined();
    const duration = Math.max(...clip!.flatMap((c) => c.times));
    expect(Math.abs(duration - CLIP_SECONDS), `the clip's duration ${duration} s is the stack's ${CLIP_SECONDS} s within one frame at ${FRAME_RATE} fps`).toBeLessThanOrEqual(1 / FRAME_RATE);
    const off: string[] = [];
    SEEDED.forEach((t, i) => {
      const worlds = worldMatrices(g, clip, Number(t));
      for (const j of JOINTS) {
        const read = reading.joints.find((r) => r.name === j.name)?.world[i];
        const got = worlds.get(nodeNamed(g, j.name));
        if (!read || !got || !within(got, read, 1e-5)) off.push(`${j.name} at ${t} s: .glb ${show(got, 300)} vs reading ${show(read, 300)}`);
      }
    });
    expect(off, `each joint's world matrix at the seeded times ${SEEDED.join(', ')} s is the pinned tool's reading within 1e-5`).toEqual([]);
  }, TIMEOUT);

  it(`${AC2} the character's blend shape converts with its deltas within f32 rounding of the source's`, async () => {
    const { g } = await converted();
    const meshes = ((g.json.meshes ?? []) as { extras?: { targetNames?: string[] }; primitives: { attributes: { POSITION: number }; targets?: { POSITION?: number }[] }[] }[]);
    const mesh = meshes.find((m) => m.extras?.targetNames?.includes(BLEND_SHAPE));
    expect(mesh, `a mesh names the blend shape ${BLEND_SHAPE} in extras.targetNames: ${show(meshes.map((m) => m.extras))}`).toBeDefined();
    const target = mesh!.extras!.targetNames!.indexOf(BLEND_SHAPE);
    const off: string[] = [];
    const reached = new Set<number>();
    for (const p of mesh!.primitives) {
      const positions = readAccessor(g, p.attributes.POSITION);
      const deltaAccessor = p.targets?.[target]?.POSITION;
      const deltas = deltaAccessor === undefined ? [] : readAccessor(g, deltaAccessor);
      positions.forEach((pos, v) => {
        const point = CONTROL_POINTS.findIndex((c) => within(pos, c, 1e-6));
        if (point < 0) { off.push(`vertex ${v} at ${show(pos)} is no control point of the source`); return; }
        reached.add(point);
        const want = SHAPE_DELTAS.get(point) ?? [0, 0, 0];
        const got = deltas[v];
        const holds = got !== undefined && want.every((d, k) => Math.abs(got[k]! - d) <= F32_ROUNDING * Math.max(Math.abs(CONTROL_POINTS[point]![k]!), Math.abs(CONTROL_POINTS[point]![k]! + d)));
        if (!holds) off.push(`vertex ${v} (control point ${point}): delta ${show(got)} vs the source's ${show(want)}`);
      });
    }
    expect(off, `each vertex's ${BLEND_SHAPE} delta is the source's within f32 rounding`).toEqual([]);
    expect(reached.size, `the mesh's vertices cover all ${CONTROL_POINTS.length} of the source's control points`).toBe(CONTROL_POINTS.length);
  }, TIMEOUT);

  it(`${AC2} a planted convert that bakes the 30 fps clip at 24 fps fails, naming the clip, keeping nothing`, async () => {
    const { w, fbxSha } = await world();
    const runner = await startPlantedRunner([PLANTED]);
    const plugin = await installPlantedRunnerPlugin(w, runner, [PLANTED]);
    expect(plugin.code, `the planted runner's plug-in, joining ${PLANTED.tool} to convert, installs: ${shown(plugin)}`).toBe(0);
    const glbsBefore = storedFilesWhere(w, isGlb);
    const ran = await runJob(w, 'convert', PLANTED.tool, { from: 'fbx', to: 'glb' }, [{ name: 'file', sha256: fbxSha }]);
    const answered = runner.answered.get(PLANTED.tool)!;
    expect(answered.length, `the hub sent character.fbx to the planted ${PLANTED.tool} once: ${ran.text.slice(0, 1500)}`).toBe(1);
    const keys = animationNamed(readGlb(answered[0]!), CLIP)![0]!.times.length;
    expect(keys, `the planted .glb keys the ${CLIP_SECONDS} s clip at 24 fps, not ${FRAME_RATE}`).toBe(CLIP_SECONDS * 24 + 1);
    const reason = String(ran.value.reason ?? '');
    expect(ran.value.status, `the planted convert is failed: ${ran.text.slice(0, 1500)}`).toBe('failed');
    expect(reason.includes(CLIP), `the failure names the clip ${CLIP}: ${reason.slice(0, 1500)}`).toBe(true);
    expect(ran.value.outputs, 'the failed convert keeps no output').toBeUndefined();
    expect(storedFilesWhere(w, isGlb), 'the failed convert writes no .glb to the evidence store').toEqual(glbsBefore);
  }, TIMEOUT);
});
