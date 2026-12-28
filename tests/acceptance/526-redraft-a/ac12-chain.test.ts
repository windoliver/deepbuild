import { describe, it } from 'vitest';
import { readGlb } from '../1988/glb.ts';
import { CHAIN, CHAIN_FPS, CHAIN_FRAMES, chainFailures, chainGlb, chainTime, referenceLocals, type Joint } from './chain.ts';
import {
  AC12, CHAIN_PATHS, TIMEOUT, boneWorldPath, chainDoc, failsNaming, frameOf, framesOf, look, matrixOf, none, requireMetal, runGpu, useBin, useDir, valueOf,
  writeAsset, writeJson,
} from './helpers.ts';

describe(`${AC12} joints no channel keys keep their node transforms, and channels reach joints by node`, () => {
  const gpu = useBin('deep-gpu');
  const dir = useDir();
  const glb = chainGlb();
  const g = readGlb(glb);

  const playedFailures = (planted?: string): string[] => {
    const out = dir();
    const asset = writeAsset(out, glb);
    const what = `the chain played${planted ? ` under ${planted}` : ''}`;
    const [r] = runGpu(gpu(), out, [{
      call: 'view3d', doc: writeJson(out, 'chain', chainDoc(asset.sha)), look: look(), size: [240, 180], fps: CHAIN_FPS, from: 0, frames: CHAIN_FRAMES,
      evaluate: CHAIN_PATHS, assets: { [asset.sha]: asset.path },
    }], planted);
    const frames = framesOf(r!, what);
    return Array.from({ length: CHAIN_FRAMES }, (_, n) => n).flatMap((n) => {
      const label = `frame ${n} (t ${chainTime(n)} s)`;
      const f = frameOf(frames, n, what);
      const got = Object.fromEntries(CHAIN.map((j) => [j, matrixOf(valueOf(f, boneWorldPath(j), label))])) as Record<Joint, number[] | null>;
      return chainFailures(got, referenceLocals(g, chainTime(n)), label);
    });
  };

  it(`${AC12} a clip keying only the third joint of a three-joint chain plays the first two at their node translations, 1 m along x and 1 m along y, and the third at its keyed rotation, within 1e-6 of an f64 reference at every one of 48 sampled times`, () => {
    requireMetal();
    none(playedFailures(), 'each joint against the f64 reference');
  }, TIMEOUT);

  it(`${AC12} the planted sampler that sets unkeyed joints to identity fails, naming the joints first and second`, () => {
    requireMetal();
    failsNaming(playedFailures('unkeyed_joints_identity'), ["joint first's own transform", "joint second's own transform"], 'the unkeyed-joints-identity twin');
  }, TIMEOUT);

  it(`${AC12} the planted sampler that maps channels to joints by list position fails, naming the joint the channel reached, first, and the keyed joint, third`, () => {
    requireMetal();
    failsNaming(playedFailures('channels_by_position'), ["joint first's own transform", "joint third's own transform"], 'the channels-by-position twin');
  }, TIMEOUT);
});
