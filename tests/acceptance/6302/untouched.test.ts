import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { AC, FULL, TIMEOUT, done, exportPage, frameFailures, hashOf, markerFailures, none, openPage, picture, seek, useBrowsers, useFileTemp, useShow, windowPicture, withoutAxisMarkers, type Image } from './helpers.ts';
import { PAUSED_AT, movingYard, stillYard } from './fixtures.ts';

const shows = useShow([FULL]);
const temp = useFileTemp();
const browsers = useBrowsers();
const TIMES = [0.5, PAUSED_AT, 3.4];
const A_LITTLE = 0.05;
type Frames = Record<string, string>;
const BASE = JSON.parse(readFileSync(new URL('./base-frames.json', import.meta.url), 'utf8')) as { page: Frames; window: Frames };

async function pageFrames(aside: number): Promise<Frames> {
  const page = await openPage(browsers, exportPage(shows(FULL), temp(), movingYard(aside)), 0);
  const frames: Frames = {};
  for (const t of TIMES) {
    await seek(page.tab, t);
    frames[`${t} s`] = hashOf(await picture(page.tab));
  }
  await done(page);
  return frames;
}
const untouchedWindow = (document: ReturnType<typeof movingYard>, t: number): Image => windowPicture(shows(FULL), temp(), document, t, 'none');
const scenesOf = (frames: Image[]): Frames => Object.fromEntries(TIMES.map((t, k) => [`${t} s`, hashOf(withoutAxisMarkers(frames[k]!))]));
const parted = (got: Frames, base: Frames): string[] => Object.keys(got).filter((t) => got[t] !== base[t]).map((t) => `at ${t} the frame is ${got[t]}, and ${base[t]} on the base`);

describe('a view no one touches', () => {
  it(`${AC[4]} the page's frames at ${TIMES.join(', ')} s keep the base's bytes, and those of a camera ${A_LITTLE} m aside don't`, async () => {
    none(parted(await pageFrames(0), BASE.page), "the page's frames against the base's");
    expect(parted(await pageFrames(A_LITTLE), BASE.page).length, `a camera ${A_LITTLE} m aside parts from the base at every t`).toBe(TIMES.length);
  }, TIMEOUT);

  it(`${AC[4]} the window's frames at ${TIMES.join(', ')} s keep the base's bytes outside the axis markers, those of a camera ${A_LITTLE} m aside don't, and the markers, drawn and in the scope reply, are those of a still camera at the channels' pose at that t`, () => {
    expect(parted(scenesOf(TIMES.map((t) => untouchedWindow(movingYard(A_LITTLE), t))), BASE.window).length, `a camera ${A_LITTLE} m aside parts from the base at every t`).toBe(TIMES.length);
    const frames = TIMES.map((t) => untouchedWindow(movingYard(), t));
    none([
      ...parted(scenesOf(frames), BASE.window),
      ...TIMES.flatMap((t, k) => frameFailures(frames[k]!, untouchedWindow(stillYard(t), t), `at ${t} s against the still camera's frame`)),
      ...markerFailures(shows(FULL), temp(), movingYard(), stillYard(PAUSED_AT), PAUSED_AT),
    ], "the window's untouched frames");
  }, TIMEOUT);
});
