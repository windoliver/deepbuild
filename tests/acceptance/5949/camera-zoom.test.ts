import { describe, expect, it } from 'vitest';
import {
  AC, HALF_PAGE, KINDS, TIMEOUT, WHOLE_PAGE, chart, film2d, inconclusive, landedAt, live, offTwiceAboutTheTarget, pageWithNoneOfTheKinds, partsOf, pixelHash, useDir, useGpu,
  type Draw, type Image, type Part,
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
  film2d: { chart: '0d6f16d05ab1f0038a1e996e8ca296aab00920689adf7e17f93380c8f56f8566', noneOfTheKinds: '7a0f8bbad8847ed94a6e73abd0ce02cffdfb9e4c7fa73d808ed6b35d3b453f2a' },
  'the live view': { chart: '0d6f16d05ab1f0038a1e996e8ca296aab00920689adf7e17f93380c8f56f8566', noneOfTheKinds: '62304905928c95bcfd077e087e61ea5601b3bd0323621a66d006d41f76d9f227' },
};

function wholePageParts(draw: Draw): Part[] {
  const parts = partsOf(draw(bin(), dir(), chart(WHOLE_PAGE)));
  expect(parts.map((p) => `${p.kind} ${p.name}`), 'the whole-page picture holds every part once').toEqual(EVERY_PART);
  return parts;
}
const changedFromTheBase = (path: Path, image: Image): string[] => {
  const hash = pixelHash(image);
  return hash === BASE_PIXELS[path].chart ? [] : [`${path}: pixels ${hash}, the base drew ${BASE_PIXELS[path].chart}`];
};
function requireTheGpuTheBaseWasRecordedOn(path: Path): void {
  const hash = pixelHash(PATHS[path](bin(), dir(), pageWithNoneOfTheKinds()));
  if (hash !== BASE_PIXELS[path].noneOfTheKinds) inconclusive(`${path} draws a page with no camera and none of the four kinds as ${hash}, not as the recording machine did`);
}

describe(`${AC[1]} a camera at half the page's width doubles a chart about its target`, () => {
  it.each(Object.keys(PATHS) as Path[])(`${AC[1]} %s draws the marks, their axis, the series and the text at twice their distance from the target and twice their size`, (path) => {
    const whole = wholePageParts(PATHS[path]);
    const zoomed = partsOf(PATHS[path](bin(), dir(), chart(HALF_PAGE)));
    expect(offTwiceAboutTheTarget(zoomed, whole), `${path}: parts over 0.5 px from twice their distance and size`).toEqual([]);
  }, TIMEOUT);

  it(`${AC[1]} planted renderer that only offsets: each of the four kinds fails, and the zoomed box does not`, () => {
    const whole = wholePageParts(film2d);
    const onlyOffset = partsOf(film2d(bin(), dir(), chart(WHOLE_PAGE, landedAt))).filter((p) => p.kind !== 'rect@1');
    const box = partsOf(film2d(bin(), dir(), chart(HALF_PAGE))).filter((p) => p.kind === 'rect@1');
    const failures = offTwiceAboutTheTarget([...onlyOffset, ...box], whole);
    for (const kind of KINDS) {
      expect(failures.some((f) => f.startsWith(kind) && f.includes('twice its distance')), `${kind} fails by its distance: ${failures.join('\n')}`).toBe(true);
      expect(failures.some((f) => f.startsWith(kind) && f.includes('twice its size')), `${kind} fails by its size: ${failures.join('\n')}`).toBe(true);
    }
    expect(failures.filter((f) => f.startsWith('rect@1')), 'a shape the camera zooms passes the same check').toEqual([]);
  }, TIMEOUT);
});

describe(`${AC[2]} a camera that shows the whole page changes nothing`, () => {
  it.each(Object.keys(PATHS) as Path[])(`${AC[2]} %s draws the chart under a whole-page camera in the base's bytes`, (path) => {
    requireTheGpuTheBaseWasRecordedOn(path);
    expect(changedFromTheBase(path, PATHS[path](bin(), dir(), chart(WHOLE_PAGE)))).toEqual([]);
  }, TIMEOUT);

  it.each(Object.keys(PATHS) as Path[])(`${AC[2]} planted camera one unit narrower than the page: %s's bytes are not the base's`, (path) => {
    requireTheGpuTheBaseWasRecordedOn(path);
    const changed = changedFromTheBase(path, PATHS[path](bin(), dir(), chart({ ...WHOLE_PAGE, view_width: WHOLE_PAGE.view_width - 1 })));
    expect(changed.length, 'the check fails on a picture that differs').toBe(1);
  }, TIMEOUT);
});
