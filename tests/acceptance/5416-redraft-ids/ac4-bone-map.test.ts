import { join } from 'node:path';
import { describe, it } from 'vitest';
import { REPO } from '../526/gpu/helpers.ts';
import { TIMEOUT, boneFailures, reply, failsNaming, none, requireMetal, sceneDoc, useBin, useDir, view3d, worldPath, writeAsset, writeJson } from '../5416/helpers.ts';
import { MIXAMO_RIG, MIXAMO_WALK, PROFILE_IDS, clipWorlds, rigGlb } from '../5416/reference.ts';

type BoneMapJob = (params: { profiles: string[]; require: string[] }, mesh: Buffer) => { bone_map: Buffer };
const humanoidMap = async (glb: Buffer): Promise<Buffer> => {
  const job = (await import(join(REPO, 'packages', 'jobs', 'asset-tools', 'mesh', 'bones.mjs'))) as { boneMap: BoneMapJob };
  return job.boneMap({ profiles: ['humanoid'], require: Object.keys(PROFILE_IDS) }, glb).bone_map;
};

describe('AC4 #5416.774517c0', () => {
  const gpu = useBin('deep-gpu');
  const dir = useDir();

  it(`AC4 #5416.774517c0 an asset carrying the bone_map job's humanoid profile takes hips, spine, head, upper_leg_l and upper_leg_r as its bone IDs, each read through items/walker#<id>/world within 1e-6 of an f64 reference while its clip plays at 20 sampled times; the twin that keeps node names fails naming walker#spine`, async () => {
    requireMetal();
    const glb = rigGlb({ joints: MIXAMO_RIG, table: MIXAMO_RIG.map((j) => j.name), clip: 'walk', tracks: [MIXAMO_WALK], generator: 'deepbuild acceptance 5416: a Mixamo-named rig' });
    const asset = writeAsset(dir(), glb);
    const map = writeAsset(dir(), await humanoidMap(glb));
    const doc = writeJson(dir(), 'mapped', { id: 'mapped-5416', ...sceneDoc({ title: 'A Mixamo rig named by its humanoid bone map', asset: 'rig', assets: { rig: { ...asset, extra: { bone_map: map.sha } } }, clip: { id: 'walk', asset: 'rig', animation: 'walk' } }) });
    const ids = Object.keys(PROFILE_IDS);
    const want = (id: string, t: number): number[] => clipWorlds(glb, 'walk', t).get(PROFILE_IDS[id]!)!;
    const named = (planted?: string): string[] => boneFailures(reply(gpu(), dir(), view3d(doc, [asset, map], ids.map(worldPath)), planted), ids, want, planted ?? 'the program');
    none(named(), 'the profile names address the bones');
    failsNaming(named('bone_map_ignored'), ['walker#spine'], 'bone_map_ignored');
  }, TIMEOUT);
});
