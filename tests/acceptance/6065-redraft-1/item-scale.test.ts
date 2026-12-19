import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  AC, EVERY_PART, KINDS, TIMEOUT, TWICE, chart, film2d, inconclusive, live, offTwiceAboutItsPosition, pageWithNoneOfTheKinds, partsOf, pixelHash, useDir, useGpu,
  type Draw, type ItemScale,
} from './helpers.ts';

const bin = useGpu();
const dir = useDir();
const PATHS = { film2d, 'the live view': live } as const satisfies Record<string, Draw>;
type Path = keyof typeof PATHS;
const BASE_PIXELS = JSON.parse(readFileSync(new URL('./base-pixels.json', import.meta.url), 'utf8')) as Record<Path, { chart: string; noneOfTheKinds: string }>;
const UNSCALED: [string, ItemScale][] = [['no at.scale', undefined], ['at.scale [1, 1, 1]', [1, 1, 1]]];

function partsAt(draw: Draw, scale: ItemScale) {
  return partsOf(draw(bin(), dir(), chart(scale)));
}
function unscaledParts(draw: Draw) {
  const parts = partsAt(draw, undefined);
  expect(parts.map((p) => `${p.kind} ${p.name}`), 'the unscaled picture holds every part once').toEqual(EVERY_PART);
  return parts;
}
function requireTheGpuTheBaseWasRecordedOn(path: Path): void {
  const recorded = BASE_PIXELS[path];
  if (!recorded.chart || !recorded.noneOfTheKinds) inconclusive(`${path}: the base's pixel hashes are not recorded`);
  const hash = pixelHash(PATHS[path](bin(), dir(), pageWithNoneOfTheKinds()));
  if (hash !== recorded.noneOfTheKinds) inconclusive(`${path} draws a page with none of the four kinds as ${hash}, not as the recording machine did`);
}

describe(`${AC[1]} an item's own at.scale of [2, 2, 1] grows a text, an axis, a series and a point set about its position`, () => {
  it.each(Object.keys(PATHS) as Path[])(`${AC[1]} %s draws the marks, their axis, the series and the text at twice their size about each item's position`, (path) => {
    const unscaled = unscaledParts(PATHS[path]);
    const scaled = partsAt(PATHS[path], TWICE);
    expect(offTwiceAboutItsPosition(scaled, unscaled), `${path}: parts over 0.5 px from twice their distance and size`).toEqual([]);
  }, TIMEOUT);

  it('planted renderer that ignores the item scale: each of the four kinds fails by its distance and by its size', () => {
    const unscaled = unscaledParts(film2d);
    const failures = offTwiceAboutItsPosition(unscaled, unscaled);
    for (const kind of KINDS) {
      expect(failures.some((f) => f.startsWith(kind) && f.includes('twice its distance')), `${kind} fails by its distance: ${failures.join('\n')}`).toBe(true);
      expect(failures.some((f) => f.startsWith(kind) && f.includes('twice its size')), `${kind} fails by its size: ${failures.join('\n')}`).toBe(true);
    }
  }, TIMEOUT);
});

describe(`${AC[2]} an item with no at.scale or [1, 1, 1] draws the bytes it drew before`, () => {
  it.each(Object.keys(PATHS).flatMap((path) => UNSCALED.map(([name, scale]) => [path, name, scale] as const)))(
    `${AC[2]} %s draws the chart with %s in the base's bytes`,
    (path, _name, scale) => {
      requireTheGpuTheBaseWasRecordedOn(path as Path);
      const hash = pixelHash(PATHS[path as Path](bin(), dir(), chart(scale)));
      expect(hash).toBe(BASE_PIXELS[path as Path].chart);
    },
    TIMEOUT,
  );
});
