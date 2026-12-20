import { describe, it } from 'vitest';
import { TIMEOUT, boneFailures, reply, failsNaming, none, refusedNaming, requireMetal, sceneDoc, useBin, useDir, view3d, worldPath, writeAsset, writeJson, type File } from '../5416/helpers.ts';
import { KICK, LEGS_RIG, MISMATCH_M, SOURCE_TABLE, TARGET_TABLE, clipWorlds, rigGlb, type Joint } from '../5416/reference.ts';

const LEG_BONES = ['hips', 'leg_l', 'leg_r'];
const DRIFTED: Joint[] = LEGS_RIG.map((j) => (j.name === 'leg_l' ? { ...j, t: [j.t[0] + MISMATCH_M, j.t[1], j.t[2]] } : j));
const legsGlb = (joints: Joint[], table: string[], what: string): Buffer =>
  rigGlb({ joints, table, clip: 'kick', tracks: [KICK], generator: `deepbuild acceptance 5416: ${what}` });

describe('AC3 #5416.c7520dc2', () => {
  const gpu = useBin('deep-gpu');
  const dir = useDir();

  const fromAsset = (source: { name: string; file: File } | null, target: File): string => {
    const assets: Record<string, File> = { rig: target, ...(source ? { [source.name]: source.file } : {}) };
    const from = source?.name ?? 'rig';
    return writeJson(dir(), `kick-from-${from}`, { id: `kick-5416-${from}`, ...sceneDoc({ title: `Legs kicking by a clip from ${from}`, asset: 'rig', assets, clip: { id: 'kick', asset: from, animation: 'kick' } }) });
  };

  it(`AC3 #5416.c7520dc2 a clip from_asset naming another asset with the same bone IDs and rest pose, its sibling legs swapped in the joint table, plays on the item as the target's own clip does: leg_l kicks and leg_r stays still, by ID, within 1e-6 of an f64 reference at 20 sampled times; the twin that maps joints by table position fails naming walker#leg_l and walker#leg_r`, () => {
    requireMetal();
    const targetGlb = legsGlb(LEGS_RIG, TARGET_TABLE, 'legs, the target');
    const target = writeAsset(dir(), targetGlb);
    const source = writeAsset(dir(), legsGlb(LEGS_RIG, SOURCE_TABLE, 'legs with leg_l and leg_r swapped in the table'));
    const want = (bone: string, t: number): number[] => clipWorlds(targetGlb, 'kick', t).get(bone)!;
    const legs = (doc: string, files: File[], planted?: string): string[] =>
      boneFailures(reply(gpu(), dir(), view3d(doc, files, LEG_BONES.map(worldPath)), planted), LEG_BONES, want, planted ?? 'the program');
    none(legs(fromAsset(null, target), [target]), "the target's own kick plays");
    none(legs(fromAsset({ name: 'source', file: source }, target), [target, source]), "the source's kick plays on the target by bone ID");
    failsNaming(legs(fromAsset({ name: 'source', file: source }, target), [target, source], 'from_asset_by_position'), ['walker#leg_l', 'walker#leg_r'], 'from_asset_by_position');
  }, TIMEOUT);

  it(`AC3 #5416.c7520dc2 a clip from_asset naming an asset whose leg_l rest pose differs by 0.2 mm, its sibling legs swapped in the joint table, is refused skeleton_mismatch naming leg_l; the twins that skip the check or name the bone at the same table position fail`, () => {
    requireMetal();
    const target = writeAsset(dir(), legsGlb(LEGS_RIG, TARGET_TABLE, 'legs, the target'));
    const drifted = writeAsset(dir(), legsGlb(DRIFTED, SOURCE_TABLE, 'legs swapped in the table, leg_l moved 0.2 mm'));
    const doc = fromAsset({ name: 'drifted', file: drifted }, target);
    const refused = (planted?: string): string[] => refusedNaming(reply(gpu(), dir(), view3d(doc, [target, drifted], LEG_BONES.map(worldPath)), planted), 'skeleton_mismatch', 'leg_l', planted ?? 'the program');
    none(refused(), 'the drifted skeleton is refused naming leg_l');
    failsNaming(refused('skeleton_mismatch_unchecked'), ['not refused skeleton_mismatch'], 'skeleton_mismatch_unchecked');
    failsNaming(refused('skeleton_mismatch_names_by_position'), ['without naming leg_l'], 'skeleton_mismatch_names_by_position');
  }, TIMEOUT);
});
