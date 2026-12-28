import { it } from 'vitest';
import { AC, AOV_FIELDS, RENDERERS, TIMEOUT, drawInRasterAndFinal, failsSaying, none, useDir, useGpu, type Drawn, type Planted, type Renderer } from './helpers.ts';
import { SIZE, WEATHERED_METAL, asTheGraphSays, wearShownBy } from './weathered.ts';

const bin = useGpu();
const dir = useDir();
const SAMPLES = 64;
const WITHIN = 1e-3;
const PIXELS = Array.from({ length: SIZE[0] * SIZE[1] }, (_, pixel) => pixel);
const MAY_DIFFER = PIXELS.length * 0.001;
const WEARS_ACROSS = 0.5;

const apart = (a: number[], b: number[]): boolean => !a.every((value, lane) => Math.abs(value - b[lane]!) <= WITHIN);
const fixed = (value: number[]): string => `[${value.map((lane) => lane.toFixed(4)).join(', ')}]`;

function rasterAgainstFinal({ raster, final }: Record<Renderer, Drawn>): string[] {
  const differing = AOV_FIELDS.map((field) => ({ field, pixels: PIXELS.filter((pixel) => apart(raster.aov[field](pixel), final.aov[field](pixel))) }));
  if (new Set(differing.flatMap(({ pixels }) => pixels)).size <= MAY_DIFFER) return [];
  return differing.filter(({ pixels }) => pixels.length > 0).map(({ field, pixels }) => {
    const first = pixels[0]!;
    return `${field} differs at ${pixels.length} of ${PIXELS.length} pixels, first at (${first % SIZE[0]}, ${Math.floor(first / SIZE[0])}): raster ${fixed(raster.aov[field](first))}, final ${fixed(final.aov[field](first))}`;
  });
}
function offTheGraph(renderer: Renderer, { aov }: Drawn): string[] {
  const wear = PIXELS.map((pixel) => wearShownBy(aov.slab_mask(pixel)));
  const across = wear.reduce((most, worn) => Math.max(most, worn), -Infinity) - wear.reduce((least, worn) => Math.min(least, worn), Infinity);
  return [
    ...(across >= WEARS_ACROSS ? [] : [`${renderer} shows the wear vary by ${across} across the face`]),
    ...AOV_FIELDS.flatMap((field) => {
      const off = PIXELS.filter((pixel) => { const { read, wanted } = asTheGraphSays(field, aov[field](pixel), wear[pixel]!); return apart(read, wanted); });
      if (off.length <= MAY_DIFFER) return [];
      const { read, wanted } = asTheGraphSays(field, aov[field](off[0]!), wear[off[0]!]!);
      return [`${renderer} shows a ${field} that the graph doesn't give at ${off.length} pixels, first ${fixed(read)} for ${fixed(wanted)}`];
    }),
  ];
}
function weatheredMetalProblems(planted?: Planted): string[] {
  const drawn = drawInRasterAndFinal(bin(), dir(), WEATHERED_METAL, SAMPLES, planted);
  return [...rasterAgainstFinal(drawn), ...RENDERERS.flatMap((renderer) => offTheGraph(renderer, drawn[renderer]))];
}

it(`${AC[1]} weathered metal nested 3 groups deep gives the base color, roughness, normal and slab mask its graph says, the same in the raster frame's aov and the path-traced final's within 1e-3 at 99.9% of pixels`, () => {
  none(weatheredMetalProblems(), 'the weathered metal in raster and in a path-traced final');
}, TIMEOUT);

it(`${AC[1]} planted final_lowers_its_own_graph gives a final whose smoothstep is a straight ramp, and all four outputs differ from the raster frame's`, () => {
  failsSaying(weatheredMetalProblems('final_lowers_its_own_graph'), AOV_FIELDS.map((field) => `${field} differs at`), 'a final with a graph of its own');
}, TIMEOUT);
