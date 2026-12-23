import { describe, expect, it } from 'vitest';
import { AC, FULL, TIMEOUT, anotherView, hashOf, none, percent, sameView, shareApart, useFileTemp, useShow, windowPicture, withoutAxisMarkers, type Hands, type Image } from './helpers.ts';
import { PAUSED_AT, movingYard, stillYard } from './fixtures.ts';

const shows = useShow([FULL]);
const temp = useFileTemp();
const LATER = [1, 3.4];

describe("a viewer turns a view whose camera is moved by channels, in the app's window", () => {
  it(`${AC[3]} a drag turns the frame at ${PAUSED_AT} s to the one the same drag gives from that pose written into the camera, and camera.reset brings back that frame byte for byte`, () => {
    const see = (document: ReturnType<typeof movingYard>, hands: Hands) => windowPicture(shows(FULL), temp(), document, PAUSED_AT, hands);
    const [stillRest, stillTurned] = [see(stillYard(PAUSED_AT), 'none'), see(stillYard(PAUSED_AT), 'drag')].map(withoutAxisMarkers) as [Image, Image];
    expect(anotherView(stillRest, stillTurned), `the drag changes the still yard's scene, by ${percent(shareApart(stillRest, stillTurned))} of the frame's pixels`).toBe(true);
    const [rest, turned, back] = [see(movingYard(), 'none'), see(movingYard(), 'drag'), see(movingYard(), 'drag, then camera.reset')];
    const [restScene, turnedScene] = [withoutAxisMarkers(rest), withoutAxisMarkers(turned)];
    expect(sameView(restScene, stillRest), `at rest the moving camera and the still one see one scene; ${percent(shareApart(restScene, stillRest))} of the frame's pixels part`).toBe(true);
    none([
      ...(hashOf(turnedScene) === hashOf(restScene) ? ['the drag leaves the scene as it was, byte for byte'] : []),
      ...(sameView(turnedScene, stillTurned) ? [] : [`${percent(shareApart(turnedScene, stillTurned))} of the turned frame's pixels part from the turned still camera's`]),
      ...(hashOf(back) === hashOf(rest) ? [] : [`after camera.reset ${percent(shareApart(back, rest))} of the pixels part from the frame no one touched`]),
    ], "the window's view turned and reset");
  }, TIMEOUT);

  it(`${AC[3]} turned at 0.5 s, the frames at ${LATER.join(' s and ')} s are those of the channels' pose at each t turned by the drag`, () => {
    none(LATER.flatMap((t) => {
      const [turned, want] = [movingYard(), stillYard(t)].map((document) => withoutAxisMarkers(windowPicture(shows(FULL), temp(), document, t, 'drag'))) as [Image, Image];
      return sameView(turned, want) ? [] : [`at ${t} s ${percent(shareApart(turned, want))} of the frame's pixels part from the still camera's at that pose, turned by the same drag`];
    }), 'the turned view as time runs');
  }, TIMEOUT);
});
