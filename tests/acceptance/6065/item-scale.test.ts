import { describe, expect, it } from 'vitest';
import {
  AC, EVERY_PART, KINDS, TIMEOUT, film2d, inconclusive, items, live, offTwiceAboutThePosition, pageWithNoneOfTheKinds, partNames, partsOf, pixelHash, useDir, useGpu,
  type Draw, type Image, type Part, type Variant,
} from './helpers.ts';

const bin = useGpu();
const dir = useDir();
const PATHS = { film2d, 'the live view': live } as const satisfies Record<string, Draw>;
type Path = keyof typeof PATHS;
const DOUBLED: Variant = { scale: [2, 2, 1] };
const UNSCALED: Variant = { scale: null };
const SCALE_ONE: Variant = { scale: [1, 1, 1] };
const BASE_PIXELS: Record<Path, { items: string; noneOfTheKinds: string }> = {
  film2d: { items: '9d099c1b9f611fc0e1a79fda92a0949a12ae7670ee340cd58c616808fb69aba6', noneOfTheKinds: '7a0f8bbad8847ed94a6e73abd0ce02cffdfb9e4c7fa73d808ed6b35d3b453f2a' },
  'the live view': { items: '9d099c1b9f611fc0e1a79fda92a0949a12ae7670ee340cd58c616808fb69aba6', noneOfTheKinds: '62304905928c95bcfd077e087e61ea5601b3bd0323621a66d006d41f76d9f227' },
};

const draw = (path: Path, variant: Variant): Image => PATHS[path](bin(), dir(), items(variant));
function partsAtScaleOne(path: Path): Part[] {
  const parts = partsOf(draw(path, UNSCALED));
  expect(partNames(parts), 'the unscaled picture holds every part once').toEqual(EVERY_PART);
  return parts;
}
const changedFromTheBase = (path: Path, image: Image): string[] => {
  const hash = pixelHash(image);
  return hash === BASE_PIXELS[path].items ? [] : [`${path}: pixels ${hash}, the base drew ${BASE_PIXELS[path].items}`];
};
function requireTheGpuTheBaseWasRecordedOn(path: Path): void {
  const hash = pixelHash(PATHS[path](bin(), dir(), pageWithNoneOfTheKinds()));
  if (hash !== BASE_PIXELS[path].noneOfTheKinds) inconclusive(`${path} draws a page with none of the four kinds as ${hash}, not as the recording machine did`);
}

describe(`${AC[1]} an item's at.scale of 2 doubles a text, an axis, a series and a point set about the item's position`, () => {
  it.each(Object.keys(PATHS) as Path[])(`${AC[1]} %s draws each of the four kinds at twice its distance from the item's position and twice its size`, (path) => {
    const one = partsAtScaleOne(path);
    expect(offTwiceAboutThePosition(partsOf(draw(path, DOUBLED)), one), `${path}: parts over 0.5 px from twice their distance and size`).toEqual([]);
  }, TIMEOUT);

  it(`${AC[1]} planted renderer that ignores the item's scale: each of the four kinds fails, and the scaled box does not`, () => {
    const one = partsAtScaleOne('film2d');
    const ignored = one.filter((p) => p.kind !== 'rect@1');
    const box = partsOf(draw('film2d', DOUBLED)).filter((p) => p.kind === 'rect@1');
    const failures = offTwiceAboutThePosition([...ignored, ...box], one);
    for (const kind of KINDS) {
      expect(failures.some((f) => f.startsWith(kind) && f.includes('twice its distance')), `${kind} fails by its distance: ${failures.join('\n')}`).toBe(true);
      expect(failures.some((f) => f.startsWith(kind) && f.includes('twice its size')), `${kind} fails by its size: ${failures.join('\n')}`).toBe(true);
    }
    expect(failures.filter((f) => f.startsWith('rect@1')), 'a shape its scale grows passes the same check').toEqual([]);
  }, TIMEOUT);

  it(`${AC[1]} planted right picture: the unscaled items under a camera that doubles about their position pass the check`, () => {
    const one = partsAtScaleOne('film2d');
    expect(offTwiceAboutThePosition(partsOf(draw('film2d', { ...UNSCALED, camera: true })), one), 'a picture enlarged by 2 about the position passes').toEqual([]);
  }, TIMEOUT);
});

describe(`${AC[2]} no at.scale or a scale of 1 changes nothing`, () => {
  it.each(Object.keys(PATHS) as Path[])(`${AC[2]} %s draws the items with no at.scale in the base's bytes`, (path) => {
    requireTheGpuTheBaseWasRecordedOn(path);
    expect(changedFromTheBase(path, draw(path, UNSCALED))).toEqual([]);
  }, TIMEOUT);

  it.each(Object.keys(PATHS) as Path[])(`${AC[2]} %s draws the items at scale [1, 1, 1] in the base's bytes`, (path) => {
    requireTheGpuTheBaseWasRecordedOn(path);
    expect(changedFromTheBase(path, draw(path, SCALE_ONE))).toEqual([]);
  }, TIMEOUT);

  it.each(Object.keys(PATHS) as Path[])(`${AC[2]} planted text one unit larger: %s's bytes are not the base's`, (path) => {
    requireTheGpuTheBaseWasRecordedOn(path);
    expect(changedFromTheBase(path, draw(path, { ...SCALE_ONE, textSize: 61 })).length, 'the check fails on a picture that differs').toBe(1);
  }, TIMEOUT);
});
