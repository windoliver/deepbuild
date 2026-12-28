import { describe, it } from 'vitest';
import { look } from '../419/helpers.ts';
import {
  SUN_AND_SPOTS, TIMEOUT, frameAt, framesOf, mergeBaseGpu, none, requireMetal, runGpu, shown, useBin, useDir, walkDoc, writeAsset, writeJson,
  type JsonObject,
} from '../526/gpu/helpers.ts';
import { AC } from './criteria.ts';
import { CLIP, jointNamedTwice, post, secondNamingDropped } from './fixtures.ts';

const gpu = useBin('deep-gpu');
const dir = useDir();

const SIZE: [number, number] = [160, 120];
const FRAMES = 10;
const TARGETS = ['final', 'linear', 'ids'] as const;

function framesDrawn(bin: string, out: string, name: string, model: Buffer): JsonObject[] {
  const asset = writeAsset(out, model);
  const doc = writeJson(out, asset.sha, walkDoc({ sha: asset.sha, size: SIZE, animation: CLIP, items: { sun: SUN_AND_SPOTS['sun']! } }));
  const [reply] = runGpu(bin, out, [{ call: 'view3d', doc, look: look(), size: SIZE, fps: FRAMES, frames: FRAMES, capture: 'every', targets: [...TARGETS], assets: { [asset.sha]: asset.path } }]);
  const frames = framesOf(reply!, name);
  return Array.from({ length: FRAMES }, (_, n) => frameAt(frames, n, name));
}

describe(`${AC[2]} the frames of a model with a joint named twice on a vertex`, () => {
  it(`${AC[2]} each of ${FRAMES} frames of the bending post has the merge base's bytes in its ${TARGETS.join(', ')} targets, and a post that lost each second naming draws others`, async () => {
    requireMetal();
    const out = dir();
    const base = await mergeBaseGpu();
    const before = framesDrawn(base.bin, out, 'the post at the merge base', post(jointNamedTwice));
    const after = framesDrawn(gpu(), out, 'the post', post(jointNamedTwice));
    const lost = framesDrawn(gpu(), out, 'the post without its second namings', post(secondNamingDropped));
    none(before.flatMap((was, n) => [
      ...TARGETS.filter((target) => typeof was[target] !== 'string' || after[n]![target] !== was[target])
        .map((target) => `frame ${n}: its ${target} target is ${shown(after[n]![target])}, and ${shown(was[target])} at the merge base ${base.commit.slice(0, 12)}`),
      ...(lost[n]!['final'] === was['final'] ? [`frame ${n}: a post that lost each second naming draws the merge base's final target too`] : []),
    ]), 'the post against the merge base');
  }, TIMEOUT);
});
