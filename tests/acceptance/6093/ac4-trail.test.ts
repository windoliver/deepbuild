import { describe, expect, it } from 'vitest';
import {
  AC, TRAIL_PX, castleExample, drawScenes, finalOf, requireMetal, storybook, trailFailures, trailIds, trailTimes, useDir, useGpu,
  withCameraZoom, withoutTrail, type Image, type Scene,
} from './helpers.ts';

const gpu = useGpu();
const dir = useDir();

function trailReading(bin: string, out: string, scene: Scene): string[] {
  const times = trailTimes(scene.doc);
  const [moving, still] = drawScenes(bin, out, [
    { scene, times, targets: ['final'] },
    { scene: { ...scene, doc: withoutTrail(scene.doc) }, times, targets: ['final'] },
  ]);
  const pair = (shots: typeof moving): [Image, Image] => [finalOf(out, shots![0]!), finalOf(out, shots![1]!)];
  return trailFailures(scene.name, pair(moving), pair(still), times, trailIds(scene.doc));
}

describe(`AC4 ${AC.trail} a trail of sparkles moves and nothing else does`, () => {
  it(`AC4 ${AC.trail} a particles@1 trail makes frames 0.5 s apart differ in at least ${TRAIL_PX} px, and with the trail removed the same two times draw identically`, () => {
    const scene = storybook();
    expect(trailIds(scene.doc).length, 'the storybook castle holds a particles@1 item').toBeGreaterThan(0);
    requireMetal();
    expect(trailReading(gpu(), dir(), scene), 'how the trail misses').toEqual([]);
  }, 3_600_000);

  it(`AC4 ${AC.trail} planted: the orbiting castle example and the storybook castle under a zooming camera each fail, and with no trail the frames do not differ`, () => {
    requireMetal();
    const out = dir();
    expect(trailReading(gpu(), out, castleExample()).join('\n'), 'the castle example').toMatch(/no particles@1 item[\s\S]*with the trail removed/);
    const scene = storybook();
    expect(trailReading(gpu(), out, { ...scene, name: 'the storybook castle under a zooming camera', doc: withCameraZoom(scene.doc) }).join('\n'), 'a moving camera').toMatch(/with the trail removed/);
    expect(trailReading(gpu(), out, { ...scene, name: 'the storybook castle with no trail', doc: withoutTrail(scene.doc) }).join('\n'), 'a trail that is not there').toMatch(/not at least 200/);
  }, 3_600_000);
});
