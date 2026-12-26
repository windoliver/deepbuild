import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { FULL, TIMEOUT, done, play, useShow, useTemp, type Played } from '../172/helpers.ts';
import { AC, DOCS, LAST_FLICK_SECONDS, duration, exportPiece, heldPictureFailures, pictureAfterSeek, pictureAtEnded, slidingBoxDoc, type Picture } from './helpers.ts';

const show = useShow([FULL]);
const temp = useTemp();

async function playedPictures(withClip: boolean, what: string): Promise<{ ended: Picture; atDuration: Picture; lastFlick: Picture; seconds: number }> {
  const evidence = temp();
  const out = join(temp(), 'bundle');
  exportPiece(show(FULL), evidence, slidingBoxDoc(withClip ? DOCS.sliding : DOCS.standing, withClip), out, what);
  let page: Played | undefined;
  try {
    page = await play(out, { viewport: [960, 720] });
    await page.tab.mustBeReady(what);
    const seconds = await duration(page.tab);
    const ended = await pictureAtEnded(page.tab, `${what}, played to ended`);
    const atDuration = await pictureAfterSeek(page.tab, seconds, `${what}, sought to duration`);
    const lastFlick = await pictureAfterSeek(page.tab, LAST_FLICK_SECONDS, `${what}, sought to its last flick`);
    return { ended, atDuration, lastFlick, seconds };
  } finally {
    await done(page);
  }
}

describe(`${AC.held} the web player holds the picture of a 1 s piece's last flick when its 1 s clip has let go`, () => {
  it('played to ended and sought to duration, the box stands where the last flick shows it, at the clip\'s last key, not back at its own place', async () => {
    const p = await playedPictures(true, 'the sliding box in the web player');
    expect(p.seconds, 'the player\'s duration is the piece\'s 1 s span').toBe(1);
    expect([...heldPictureFailures('played to ended', p.ended, p.lastFlick), ...heldPictureFailures(`sought to duration (${p.seconds} s)`, p.atDuration, p.lastFlick)]).toEqual([]);
  }, TIMEOUT);

  it('planted twin: a player that stops at the span, showing the box back at its own place, fails, naming the own place', async () => {
    const slid = await playedPictures(true, 'the sliding box in the web player');
    const standing = await playedPictures(false, 'the box without its clip in the web player');
    const f = heldPictureFailures('played to ended', standing.ended, slid.lastFlick);
    expect(f.some((x) => x.includes('back at its own place')), JSON.stringify(f)).toBe(true);
  }, TIMEOUT);
});
