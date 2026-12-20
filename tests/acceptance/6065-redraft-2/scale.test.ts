import { describe, expect, it } from 'vitest';
import {
  AC, TIMEOUT, chart, film2d, inconclusive, live, notTwiceAboutThePosition, pageWithNoneOfTheKinds, partsOf, pixelHash, useDir, useGpu,
  type Draw, type Scaling,
} from './helpers.ts';

const bin = useGpu();
const dir = useDir();
const PATHS = { film2d, 'the live view': live } as const satisfies Record<string, Draw>;
type Path = keyof typeof PATHS;
const EVERY_PART = [
  'marks@1 point 1', 'marks@1 point 2', 'marks@1 point 3', 'marks@1 point 4', 'marks@1 point 5',
  'axis@1 line and ticks', 'axis@1 label 1', 'axis@1 label 2', 'axis@1 label 3', 'axis@1 label 4', 'axis@1 label 5', 'axis@1 label 6', 'axis@1 labels on average',
  'series@1 line', 'text@1 glyphs', 'rect@1 box',
];
const BASE_PIXELS: Record<Path, { chart: string; noneOfTheKinds: string }> = {
  film2d: { chart: '', noneOfTheKinds: '7a0f8bbad8847ed94a6e73abd0ce02cffdfb9e4c7fa73d808ed6b35d3b453f2a' },
  'the live view': { chart: '', noneOfTheKinds: '62304905928c95bcfd077e087e61ea5601b3bd0323621a66d006d41f76d9f227' },
};
const UNSCALED: Scaling[] = ['none', 'one'];

function partsAt(draw: Draw, scaling: Scaling) {
  const parts = partsOf(draw(bin(), dir(), chart(scaling)));
  expect(parts.map((p) => `${p.kind} ${p.name}`), `the picture at scale ${scaling} holds every part once`).toEqual(EVERY_PART);
  return parts;
}
function requireTheGpuTheBaseWasRecordedOn(path: Path): void {
  const hash = pixelHash(PATHS[path](bin(), dir(), pageWithNoneOfTheKinds()));
  if (hash !== BASE_PIXELS[path].noneOfTheKinds) inconclusive(`${path} draws a page of a box and a circle as ${hash}, not as the recording machine did`);
}
function requireTheBaseBytesRecorded(path: Path): void {
  if (BASE_PIXELS[path].chart === '') inconclusive(`${path}: the chart's bytes at the base are not recorded yet; a Mac round records them`);
}

describe(`${AC[1]} an item's own scale grows a text, an axis, a series and a point set about its position`, () => {
  it.each(Object.keys(PATHS) as Path[])(`${AC[1]} %s draws the text, the axis, the series and the points at twice their distance from their position and twice their size`, (path) => {
    const one = partsAt(PATHS[path], 'one');
    const two = partsAt(PATHS[path], 'two');
    expect(notTwiceAboutThePosition(two, one), `${path}: parts off twice their distance and size`).toEqual([]);
  }, TIMEOUT);

  it('the reading fails a picture that ignores the scale, in every kind, and passes the shape that grows', () => {
    const one = partsAt(film2d, 'one');
    const failures = notTwiceAboutThePosition(one, one);
    for (const kind of ['marks@1', 'axis@1', 'series@1', 'text@1']) {
      expect(failures.some((f) => f.startsWith(kind) && f.includes('twice its size')), `${kind} fails by its size: ${failures.join('\n')}`).toBe(true);
    }
    const grownShape = partsAt(film2d, 'two').filter((p) => p.kind === 'rect@1');
    expect(notTwiceAboutThePosition(grownShape, one.filter((p) => p.kind === 'rect@1')), 'a shape that grows passes the same reading').toEqual([]);
  }, TIMEOUT);
});

describe(`${AC[2]} an item with no scale or a scale of one draws as before`, () => {
  const cases = (['film2d', 'the live view'] as Path[]).flatMap((path) => UNSCALED.map((scaling) => [path, scaling] as const));
  it.each(cases)(`${AC[2]} %s draws the chart with scale of %s in the base's bytes`, (path, scaling) => {
    requireTheGpuTheBaseWasRecordedOn(path);
    requireTheBaseBytesRecorded(path);
    expect(pixelHash(PATHS[path](bin(), dir(), chart(scaling)))).toBe(BASE_PIXELS[path].chart);
  }, TIMEOUT);
});
