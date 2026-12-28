import { it } from 'vitest';
import { AC, RENDERERS, TIMEOUT, drawInRasterAndFinal, failsSaying, none, useDir, useGpu, type Planted } from './helpers.ts';
import { WEATHERED_METAL } from './weathered.ts';

const bin = useGpu();
const dir = useDir();
const SAMPLES = 64;

function offTheGraphAsFlattened(planted?: Planted): string[] {
  const asFlattened = drawInRasterAndFinal(bin(), dir(), WEATHERED_METAL, SAMPLES, 'graph_drawn_as_flattened');
  const folded = drawInRasterAndFinal(bin(), dir(), WEATHERED_METAL, SAMPLES, planted);
  return RENDERERS.flatMap((renderer) => Object.entries(asFlattened[renderer].hashes).flatMap(([name, hash]) =>
    folded[renderer].hashes[name] === hash ? [] : [`${renderer} ${name} hashes to ${folded[renderer].hashes[name]} folded and to ${hash} as flattened`]));
}

it(`${AC[3]} folding the constants and dropping the unread steps of nested groups leaves every pixel hash of the raster frame and of the path-traced final as the graph drawn as flattened gives it`, () => {
  none(offTheGraphAsFlattened(), 'the folded graph against the graph as flattened');
}, TIMEOUT);

it(`${AC[3]} planted folds_in_half_precision folds the roughness's constant to another value and changes the hashes of the raster frame and of the final`, () => {
  failsSaying(offTheGraphAsFlattened('folds_in_half_precision'), RENDERERS.map((renderer) => `${renderer} roughness hashes to`), 'a fold that gives another value');
}, TIMEOUT);
