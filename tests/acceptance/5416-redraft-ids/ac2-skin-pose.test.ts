import { describe, it } from 'vitest';
import { TIMEOUT, failsNaming, frameOf, framesOf, none, positionsOf, reply, requireMetal, sceneDoc, useBin, useDir, valueOf, view3d, writeAsset, writeJson, type JsonObject } from '../5416/helpers.ts';
import { FPS, FRAMES, ITEM, SPINE_RIG, WALK, rigGlb, skinnedAt } from '../5416/reference.ts';

const SKINNED = `items/${ITEM}/skinned`;
const POSE_TOLERANCE = 1e-5;

describe('AC2 #5416.eaae834f', () => {
  const gpu = useBin('deep-gpu');
  const dir = useDir();

  const poseFailures = (pose: 'bind' | 'clips', planted?: string): string[] => {
    const what = planted ?? 'the program';
    const glb = rigGlb({ joints: SPINE_RIG, table: SPINE_RIG.map((j) => j.name), clip: 'walk', tracks: [WALK], generator: 'deepbuild acceptance 5416: a spine keyed about z' });
    const asset = writeAsset(dir(), glb);
    const skin: JsonObject = { pose };
    const doc = writeJson(dir(), `pose-${pose}`, { id: `pose-5416-${pose}`, ...sceneDoc({ title: `A walking spine drawn with skin pose ${pose}`, asset: 'rig', assets: { rig: asset }, clip: { id: 'walk', asset: 'rig', animation: 'walk' }, skin }) });
    const frames = framesOf(reply(gpu(), dir(), view3d(doc, [asset], [SKINNED]), planted), what);
    return Array.from({ length: FRAMES }, (_, n) => n).flatMap((n) => {
      const got = positionsOf(valueOf(frameOf(frames, n, what), SKINNED, what), `${what}: frame ${n}'s ${SKINNED}`);
      const want = skinnedAt(glb, pose === 'bind' ? null : 'walk', n / FPS);
      if (got.length !== want.length) return [`skin pose ${pose} at frame ${n}: ${got.length} skinned vertices, ${want.length} wanted`];
      const off = want.map((w, v) => Math.max(...w.map((x, c) => Math.abs((got[v]?.[c] ?? NaN) - x)))).map((d) => (Number.isNaN(d) ? Infinity : d));
      const worst = Math.max(...off);
      return worst <= POSE_TOLERANCE ? [] : [`skin pose ${pose} at frame ${n}: vertex ${off.indexOf(worst)} is off the ${pose === 'bind' ? 'bind pose' : 'played clip'} by ${worst} m`];
    });
  };

  it(`AC2 #5416.eaae834f skin pose bind draws the item's bind pose at every sampled time while a placement plays its clip; the twin that ignores the pose fails naming skin pose bind`, () => {
    requireMetal();
    none(poseFailures('bind'), 'skin pose bind draws the bind pose');
    failsNaming(poseFailures('bind', 'skin_pose_ignored'), ['skin pose bind'], 'skin_pose_ignored');
  }, TIMEOUT);

  it(`AC2 #5416.eaae834f skin pose clips draws the placement's clip at every sampled time; the twin that always draws the bind pose fails naming skin pose clips`, () => {
    requireMetal();
    none(poseFailures('clips'), 'skin pose clips plays the clip');
    failsNaming(poseFailures('clips', 'skin_pose_always_bind'), ['skin pose clips'], 'skin_pose_always_bind');
  }, TIMEOUT);
});
