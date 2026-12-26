import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { FULL, play, useShow, useTemp, type Played } from '../172/helpers.ts';
import { usePlayedPagesClosedAfterFile } from '../5392-redraft-5656/helpers.ts';
import {
  AC, CLIP_SECONDS, DOCS, LAST_KEY_X, ONE_FLICK_SECONDS, OWN_X, TIMEOUT, boxLeftEdge, canvasAfterSeek, canvasAtEnded, durationOf, exportedToWeb, heldFailures,
  onePixel, pictureOf, pixelsAcross, slidingBoxPiece,
} from './helpers.ts';

const shows = useShow([FULL]);
const temp = useTemp();
const keep = usePlayedPagesClosedAfterFile();

async function playedPiece(id: string, span: string, what: string): Promise<Played> {
  const out = join(temp(), 'bundle');
  exportedToWeb(shows(FULL), temp(), slidingBoxPiece(id, span), out, `${what} exported to the web`);
  const p = keep(await play(out, { viewport: [960, 720] }));
  await p.tab.mustBeReady(what);
  return p;
}

async function edgeAfterSeek(p: Played, seconds: string, what: string): Promise<{ edge: number; own: number; lastKey: number; within: number }> {
  const picture = pictureOf(await canvasAfterSeek(p, seconds), what);
  return { edge: boxLeftEdge(picture, what), own: pixelsAcross(picture, OWN_X), lastKey: pixelsAcross(picture, LAST_KEY_X), within: onePixel(picture) };
}

describe('a piece that does not loop ends in the web player on the picture of its last flick', () => {
  it(`${AC} a 1 s piece whose 1 s clip slides a box from 120 to 240, its own x 20: played to ended and sought to duration, the web player holds the last flick's picture, the box's left edge at 240 within a pixel`, async () => {
    const p = await playedPiece(DOCS.oneSecond, '1s', 'the 1 s piece in the web player');
    expect(await durationOf(p), 'the 1 s piece\'s duration in seconds').toBe(1);

    const endedPicture = pictureOf(await canvasAtEnded(p, 'the 1 s piece played to ended'), 'the canvas at the ended event');
    const ended = boxLeftEdge(endedPicture, 'the canvas at the ended event');
    const last = await edgeAfterSeek(p, `player.duration - ${ONE_FLICK_SECONDS}`, 'the canvas sought to one flick before duration');
    const atDuration = await edgeAfterSeek(p, 'player.duration', 'the canvas sought to duration');

    expect(Math.abs(last.edge - last.lastKey), `one flick before duration the box's left edge, ${last.edge} px, is at the clip's last key, ${last.lastKey} px, within ${last.within} px`).toBeLessThanOrEqual(last.within);
    expect([
      ...heldFailures('played to ended', ended, last.edge, last.own, last.within),
      ...heldFailures('sought to duration', atDuration.edge, last.edge, last.own, last.within),
    ], 'the piece ends on the picture of its last flick').toEqual([]);
  }, TIMEOUT);

  it(`${AC} planted twin: a picture taken at exactly the span of the placement, as a player that stops at the span shows it, has the box back at its own x 20 and fails the same judge, which names the own place`, async () => {
    const p = await playedPiece(DOCS.twoSeconds, '2s', 'the 2 s piece in the web player');
    const last = await edgeAfterSeek(p, `${CLIP_SECONDS} - ${ONE_FLICK_SECONDS}`, 'the canvas sought to one flick before the placement\'s span');
    const atSpan = await edgeAfterSeek(p, `${CLIP_SECONDS}`, 'the canvas sought to exactly the placement\'s span');

    expect(Math.abs(last.edge - last.lastKey), `one flick before the placement's span the box's left edge, ${last.edge} px, is at the clip's last key, ${last.lastKey} px, within ${last.within} px`).toBeLessThanOrEqual(last.within);
    expect(Math.abs(atSpan.edge - atSpan.own), `at exactly the placement's span the box's left edge, ${atSpan.edge} px, is at its own x, ${atSpan.own} px, within ${atSpan.within} px`).toBeLessThanOrEqual(atSpan.within);
    expect(heldFailures('played to ended', atSpan.edge, last.edge, last.own, last.within), 'the judge fails a picture taken at the span, naming the own place').toEqual([
      `played to ended: the box is back at its own place, its left edge at ${atSpan.edge} px (its own x is ${last.own} px), where the last flick shows it at ${last.edge} px`,
    ]);
  }, TIMEOUT);
});
