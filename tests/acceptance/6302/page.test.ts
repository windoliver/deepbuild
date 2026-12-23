import { describe, expect, it } from 'vitest';
import {
  AC, FULL, TIMEOUT, anotherView, done, dragCanvas, exportPage, hashOf, none, openPage, percent, picture, playUntil, poseFailures, pressReset, sameView, seek, shareApart, useBrowsers,
  useFileTemp, useShow, viewOf, type Image,
} from './helpers.ts';
import { DEGREES_PER_PX, DRAG, PAUSED_AT, channelsAt, movingYard, orbitOf, stillYard, turnedBy, type Offsets, type Orbit } from './fixtures.ts';

const shows = useShow([FULL]);
const temp = useFileTemp();
const browsers = useBrowsers();
const DRAGGED_AT = 0.5;
const PLAYED_TO = 3.4;
const LOOKED_AT = [1, 1.7, 2.6, 3.3];

let moving = '';
const movingPage = (): string => (moving ||= exportPage(shows(FULL), temp(), movingYard()));

interface Turned { rest: Image; turned: Image; by: Offsets }
async function turnedStillYard(t: number): Promise<Turned> {
  const page = await openPage(browsers, exportPage(shows(FULL), temp(), stillYard(t)), t);
  const [rest, before] = [await picture(page.tab), await viewOf(page.tab)];
  await dragCanvas(page.tab);
  const [turned, after] = [await picture(page.tab), await viewOf(page.tab)];
  await done(page);
  const by = { azimuth: after.azimuth - before.azimuth, elevation: after.elevation - before.elevation };
  none(poseFailures(before, orbitOf(channelsAt(t)), 'the still camera before its drag'), 'the still yard is seen from the pose written into its camera');
  expect(Math.abs(by.azimuth), `a drag of ${DRAG[0]} px across at ${DEGREES_PER_PX}° a px turns the still camera's azimuth`).toBeCloseTo(DRAG[0] * DEGREES_PER_PX, 2);
  expect(Math.abs(by.elevation), `a drag of ${DRAG[1]} px down at ${DEGREES_PER_PX}° a px tilts the still camera's elevation`).toBeCloseTo(DRAG[1] * DEGREES_PER_PX, 2);
  expect(anotherView(rest, turned), `the drag changes the still yard's picture, by ${percent(shareApart(rest, turned))} of its pixels`).toBe(true);
  return { rest, turned, by };
}

const travelFailures = (seen: { t: number; view: Orbit }[], by: Offsets): string[] =>
  seen.flatMap(({ t, view }) => poseFailures(view, turnedBy(orbitOf(channelsAt(t)), by), `at ${t.toFixed(3)} s`));

describe('a viewer turns a view whose camera is moved by channels, in the web player', () => {
  it(`${AC[1]} paused at ${PAUSED_AT} s, a drag turns the picture to the one the same drag gives from that pose written into the camera, and camera.reset brings back the paused frame byte for byte`, async () => {
    const still = await turnedStillYard(PAUSED_AT);
    const page = await openPage(browsers, movingPage(), PAUSED_AT);
    const rest = await picture(page.tab);
    expect(sameView(rest, still.rest), `at rest the moving camera and the still one see one picture; ${percent(shareApart(rest, still.rest))} of the pixels part`).toBe(true);
    await dragCanvas(page.tab);
    const [turned, view] = [await picture(page.tab), await viewOf(page.tab)];
    const unfocused = await pressReset(page.tab);
    const [back, backView] = [await picture(page.tab), await viewOf(page.tab)];
    await done(page);
    const at = orbitOf(channelsAt(PAUSED_AT));
    none([
      ...(hashOf(turned) === hashOf(rest) ? [`the drag of ${DRAG.join(' by ')} px leaves the picture as it was, byte for byte`] : []),
      ...(sameView(turned, still.turned) ? [] : [`${percent(shareApart(turned, still.turned))} of the turned picture's pixels part from the turned still camera's`]),
      ...poseFailures(view, turnedBy(at, still.by), 'after the drag'),
      ...unfocused,
      ...(hashOf(back) === hashOf(rest) ? [] : [`after camera.reset ${percent(shareApart(back, rest))} of the pixels part from the paused frame, and its bytes aren't the paused frame's`]),
      ...poseFailures(backView, at, 'after camera.reset'),
    ], 'the paused view turned and reset');
  }, TIMEOUT);

  it(`${AC[2]} turned at ${DRAGGED_AT} s and played, the view at each t is the channels' pose at that t turned by the drag, in the reported camera of every frame and in the picture at ${PLAYED_TO} s`, async () => {
    const still = await turnedStillYard(PLAYED_TO);
    const page = await openPage(browsers, movingPage(), DRAGGED_AT);
    await dragCanvas(page.tab);
    const seen = await playUntil(page.tab, PLAYED_TO);
    await seek(page.tab, PLAYED_TO);
    const end = await picture(page.tab);
    await done(page);
    const strayed = seen.filter((s) => travelFailures([s], still.by).length > 0);
    const near = LOOKED_AT.map((t) => seen.reduce((best, s) => (Math.abs(s.t - t) < Math.abs(best.t - t) ? s : best)));
    expect(new Set(near).size, `the piece plays through ${LOOKED_AT.join(', ')} s, a frame seen near each; frames seen at ${seen.map((s) => s.t.toFixed(2)).join(', ').slice(0, 400)}`).toBe(LOOKED_AT.length);
    none([
      ...travelFailures(near, still.by),
      ...(strayed.length ? [`${strayed.length} of the ${seen.length} frames seen report another view than the channels' pose turned by the drag`] : []),
      ...(sameView(end, still.turned) ? [] : [`at ${PLAYED_TO} s ${percent(shareApart(end, still.turned))} of the picture's pixels part from the turned still camera's`]),
    ], 'the turned view as the piece plays');
  }, TIMEOUT);

  it(`${AC[2]} a view whose offsets sit on the opening pose, or on the pose where the drag happened, fails at every later t`, () => {
    const by = { azimuth: -DRAG[0] * DEGREES_PER_PX, elevation: DRAG[1] * DEGREES_PER_PX };
    const held = (from: number): Orbit => turnedBy(orbitOf(channelsAt(from)), by);
    none(travelFailures(LOOKED_AT.map((t) => ({ t, view: turnedBy(orbitOf(channelsAt(t)), by) })), by), 'the right view');
    for (const from of [0, DRAGGED_AT]) for (const t of LOOKED_AT) expect(travelFailures([{ t, view: held(from) }], by).join('\n'), `offsets on the pose at ${from} s, seen at ${t} s`).toMatch(/azimuth is .*want/);
  });
});
