import { describe, expect, it } from 'vitest';
import { AC, castleExample, drawScenes, middleOf, nightFailures, requireMetal, storybook, unlit, useDir, useGpu, withoutMoon } from './helpers.ts';

const gpu = useGpu();
const dir = useDir();

describe(`AC2 ${AC.night} the storybook castle is at night`, () => {
  it(`AC2 ${AC.night} in the middle frame the top fifth averages darker than OKLab L 0.40 with b below 0, a moon disk at least 12 px across outshines every star, and at least 0.3 % of the pixels are warm highlights`, () => {
    const scene = storybook();
    requireMetal();
    const out = dir();
    const [[shot]] = drawScenes(gpu(), out, [{ scene, times: [middleOf(scene.doc)], targets: ['final', 'linear', 'ids'] }]);
    expect(nightFailures(out, shot!), 'how the middle frame misses the night').toEqual([]);
  }, 3_600_000);

  it(`AC2 ${AC.night} planted: the dusk castle example, the storybook castle with no moon and the storybook castle with its lights and glow taken out each fail the night reading`, () => {
    requireMetal();
    const out = dir();
    const castle = castleExample();
    const scene = storybook();
    const t = middleOf(scene.doc);
    const targets: ('final' | 'linear' | 'ids')[] = ['final', 'linear', 'ids'];
    const [dusk, moonless, dark] = drawScenes(gpu(), out, [
      { scene: castle, times: [middleOf(castle.doc)], targets },
      { scene: { ...scene, doc: withoutMoon(scene.doc) }, times: [t], targets },
      { scene: { ...scene, doc: unlit(scene.doc) }, times: [t], targets },
    ]);
    expect(nightFailures(out, dusk![0]!), 'the dusk castle example reads as night').not.toEqual([]);
    expect(nightFailures(out, moonless![0]!).join('\n'), 'the storybook castle with no moon').toMatch(/no moon|not a disk/);
    expect(nightFailures(out, dark![0]!).join('\n'), 'the storybook castle with no lights or glow').toMatch(/warm highlights/);
  }, 3_600_000);
});
