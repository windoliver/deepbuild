import { describe, it } from 'vitest';
import {
  AC, CASTLE, STORYBOOK, blankFailures, draw, failsNaming, itemsOf, none, readScene, requireMetal, spanOf, useDir, useGpu, withItems,
  type Scene,
} from './helpers.ts';

const gpu = useGpu();
const dir = useDir();

function opensAndDrawsFailures(bin: string, out: string, scene: Scene): string[] {
  const span = spanOf(scene);
  const drawing = draw(bin, out, scene, [0, span / 2, span]);
  return [...drawing.refusals, ...drawing.frames.flatMap((f) => blankFailures(f, scene.name))];
}

function castleWithoutItsPackItems(): Scene {
  const castle = readScene('castle-without-its-pack-items', CASTLE);
  const kept = Object.fromEntries(Object.entries(itemsOf(castle)).filter(([, item]) => !String(item['kind']).startsWith('composites.')));
  return withItems(castle, castle.name, kept);
}

describe(`${AC[1]} the storybook castle opens in the 3D view at 1280 × 800 and draws`, () => {
  it(`${AC[1]} packs/examples/storybook-castle.json with its look draws at 1280 × 800 with no item refused, and its frames at 0 s, at the middle of its span and at its end are each nonblank`, () => {
    requireMetal();
    const scene = readScene('storybook-castle', STORYBOOK);
    none(opensAndDrawsFailures(gpu(), dir(), scene), 'the storybook castle opens and draws');
  }, 1_800_000);

  it(`${AC[1]} planted: the castle example with the items its pack expands taken out, which the view then checks as a document and refuses, fails the check naming the refusal`, () => {
    requireMetal();
    const twin = castleWithoutItsPackItems();
    failsNaming(opensAndDrawsFailures(gpu(), dir(), twin), 'refused', 'the castle without its pack items');
  }, 1_800_000);
});
