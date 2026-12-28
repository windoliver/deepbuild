import { describe, it } from 'vitest';
import { AC12, TIMEOUT, chainDoc, failsNaming, frameOf, framesOf, matrixOf, none, plainLook, requireMetal, runGpu, useBin, useDir, valueOf, view3d, writeAsset, writeJson } from './helpers.ts';
import { BONES, CHAIN_FPS, CHAIN_FRAMES, CHAIN_ITEM, NAMED, boneFailures, chainGlb, chainWorlds, type Bone } from './reference.ts';

const worldPath = (b: Bone): string => `items/${CHAIN_ITEM}#${b}/world`;

describe(AC12, () => {
  const gpu = useBin('deep-gpu');
  const dir = useDir();

  it(`${AC12} a clip keying only the third joint of a three-joint chain plays the first two at their node translations of 1 m along x and y and the third at its keyed rotation within 1e-6 of an f64 reference at every sampled time; samplers that set unkeyed joints to identity or map channels to joints by list position fail, naming the joint`, () => {
    requireMetal();
    const glb = chainGlb();
    const asset = writeAsset(dir(), glb);
    const doc = writeJson(dir(), 'chain', { id: 'chain-526-b', ...chainDoc(asset.sha) });
    const call = view3d({ doc, asset, look: plainLook(), from: 0, frames: CHAIN_FRAMES, fps: CHAIN_FPS, extra: { evaluate: BONES.map(worldPath) } });
    const bones = (planted?: string): string[] => {
      const what = planted ?? 'the program';
      const [reply] = runGpu(gpu(), dir(), [call], planted);
      const frames = framesOf(reply!, what);
      return Array.from({ length: CHAIN_FRAMES }, (_, n) => n).flatMap((n) => {
        const f = frameOf(frames, n, what);
        const got = Object.fromEntries(BONES.map((b) => [b, matrixOf(valueOf(f, worldPath(b), what))])) as Record<Bone, number[] | null>;
        return boneFailures(n, got, chainWorlds(glb, n / CHAIN_FPS, 'gltf'));
      });
    };
    none(bones(), 'the chain plays as glTF says');
    failsNaming(bones('unkeyed_joints_identity'), NAMED.unkeyed_joints_identity, 'unkeyed_joints_identity');
    failsNaming(bones('channels_by_position'), NAMED.channels_by_position, 'channels_by_position');
  }, TIMEOUT);
});
