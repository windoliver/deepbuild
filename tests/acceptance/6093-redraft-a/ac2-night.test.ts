import { describe, it } from 'vitest';
import { AC, CASTLE, STORYBOOK, draw, failsNaming, nightFailures, none, readScene, requireMetal, spanOf, useDir, useGpu, type Scene } from './helpers.ts';

const gpu = useGpu();
const dir = useDir();

function nightAtTheMiddleFailures(bin: string, out: string, scene: Scene): string[] {
  const drawing = draw(bin, out, scene, [spanOf(scene) / 2], true);
  return drawing.refusals.length ? drawing.refusals : nightFailures(drawing.frames[0]!, scene.name);
}

describe(`${AC[2]} the storybook castle is at night`, () => {
  it(`${AC[2]} in the storybook castle's middle frame the top fifth averages darker than OKLab L 0.40 with b below 0, a moon shows in the sky as a disk at least 12 px across brighter than any star, and at least 0.3 % of the pixels are warm highlights`, () => {
    requireMetal();
    const scene = readScene('storybook-castle', STORYBOOK);
    none(nightAtTheMiddleFailures(gpu(), dir(), scene), 'the storybook castle at night');
  }, 1_800_000);

  it(`${AC[2]} planted: the castle example's dusk, which has no moon, fails the night check naming the moon`, () => {
    requireMetal();
    const twin = readScene('castle-at-dusk', CASTLE);
    failsNaming(nightAtTheMiddleFailures(gpu(), dir(), twin), 'moon', 'the castle example at dusk');
  }, 1_800_000);
});
