import { describe, it } from 'vitest';
import { TIMEOUT, boneFailures, reply, failsNaming, none, requireMetal, sceneDoc, useBin, useDir, view3d, worldPath, writeAsset, writeJson, type JsonObject } from '../5416/helpers.ts';
import { CHANNEL_DEG, ITEM, SPAN_S, SPINE_RIG, WALK, rigGlb, spineWorld, type Blend } from '../5416/reference.ts';

const spineChannel = (blend: Blend): JsonObject => ({
  bend: {
    target: `items/${ITEM}#spine/at/rot`, type: 'vec3', blend,
    keys: { k0: { t: '0s', value: [0, 0, CHANNEL_DEG[0]], interp: 'linear' }, k1: { t: `${SPAN_S}s`, value: [0, 0, CHANNEL_DEG[1]], interp: 'linear' } },
  },
});

describe('AC1 #5416.bc7082ca', () => {
  const gpu = useBin('deep-gpu');
  const dir = useDir();

  const spineFailures = (blend: Blend, planted?: string): string[] => {
    const glb = rigGlb({ joints: SPINE_RIG, table: SPINE_RIG.map((j) => j.name), clip: 'walk', tracks: [WALK], generator: 'deepbuild acceptance 5416: a spine keyed about z' });
    const asset = writeAsset(dir(), glb);
    const doc = writeJson(dir(), `spine-${blend}`, { id: `spine-5416-${blend}`, ...sceneDoc({ title: `A spine turned by a ${blend} bone channel`, asset: 'rig', assets: { rig: asset }, clip: { id: 'walk', asset: 'rig', animation: 'walk' }, channels: spineChannel(blend) }) });
    return boneFailures(reply(gpu(), dir(), view3d(doc, [asset], [worldPath('spine')]), planted), ['spine'], (_, t) => spineWorld(glb, t, blend), planted ?? 'the program');
  };

  it(`AC1 #5416.bc7082ca a bone channel with blend add turns the spine by its value on top of the clip's pose, read through items/walker#spine/world within 1e-6 of an f64 reference at 20 sampled times; the twin that replaces instead fails naming walker#spine`, () => {
    requireMetal();
    none(spineFailures('add'), 'blend add turns the spine relative to the clip');
    failsNaming(spineFailures('add', 'bone_channel_add_replaces'), ['walker#spine'], 'bone_channel_add_replaces');
  }, TIMEOUT);

  it(`AC1 #5416.bc7082ca a bone channel with blend replace sets the spine's rotation to its value whatever the clip keys, read through items/walker#spine/world within 1e-6 of an f64 reference at 20 sampled times; the twin that adds instead fails naming walker#spine`, () => {
    requireMetal();
    none(spineFailures('replace'), 'blend replace sets the spine');
    failsNaming(spineFailures('replace', 'bone_channel_replace_adds'), ['walker#spine'], 'bone_channel_replace_adds');
  }, TIMEOUT);
});
