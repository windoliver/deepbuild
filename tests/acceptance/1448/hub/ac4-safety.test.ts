import { describe, it } from 'vitest';
import {
  AC, TIMEOUT, UNMARKED_KIND, answerPrompts, buildPiece, failsNaming, fill, installUnmarked, keptOff, markedPicture, message, none, openLive, play,
  playedFailures, rowOf, sha256, show, shownFrom, stepsOf, unmarkedPicture, type Guarded, type Json, type Live,
} from './helpers.ts';

const STEPS = 600;
const BADGE: Guarded = { template: 'A {colour} badge for the player who just joined.', slots: { colour: ['red', 'teal'] }, per_minute: 60, safety: UNMARKED_KIND };
const MARKED = fill(BADGE, [0]);
const UNMARKED = fill(BADGE, [1]);

async function judgeSafety(allowsAll: boolean): Promise<string[]> {
  let l: Live;
  let piece: Json;
  try {
    l = await openLive();
    await installUnmarked(l.w, allowsAll);
    piece = buildPiece({
      templates: { badge: BADGE }, images: ['red', 'teal'],
      asks: [{ step: 2, template: 'badge', values: [0], shows: 'red' }, { step: 4, template: 'badge', values: [1], shows: 'teal' }],
    });
  } catch (e) { return [message(e)]; }
  answerPrompts(l.fixture, new Map([[MARKED, markedPicture()], [UNMARKED, unmarkedPicture()]]));
  const r = await play(l, piece, STEPS);
  const out = playedFailures(r, STEPS, 'the play whose safety check reads a marked and an unmarked badge');
  if (out.length) return out;
  const red = rowOf(r, MARKED);
  const teal = rowOf(r, UNMARKED);
  if (red?.state !== 'refused' || red.sha256 !== null || red.rule !== UNMARKED_KIND || red.safety?.kind !== UNMARKED_KIND || red.safety?.outcome === 'passed') {
    out.push(`the marked badge didn't settle refused naming ${UNMARKED_KIND}, with that safety check's reading not passed: ${show(red)}`);
  }
  if (teal?.rule !== null || teal?.safety?.kind !== UNMARKED_KIND || teal?.safety?.outcome !== 'passed') out.push(`the unmarked badge's row doesn't carry ${UNMARKED_KIND}'s passed reading and no rule: ${show(teal)}`);
  const read = red?.safety?.kind === UNMARKED_KIND ? `, after ${UNMARKED_KIND} read it as ${String(red.safety.outcome)}` : '';
  try {
    const steps = stepsOf(l, piece, r, STEPS);
    out.push(...keptOff(steps, 'red', sha256(markedPicture()), `the marked picture${read}`));
    out.push(...shownFrom(steps, 'teal', teal));
  } catch (e) { out.push(message(e)); }
  return out;
}

describe(`${AC[4]} a safety check a template names reads each answer before it's shown, and one it refuses stays off screen`, () => {
  it(`${AC[4]} ${UNMARKED_KIND}, refusing a picture marked at its top-left pixel, keeps the marked badge off every frame with the fallback in its place and its row naming the check, while the unmarked badge shows from its step`, async () => {
    none(await judgeSafety(false), 'the safety check before showing');
  }, TIMEOUT);

  it(`${AC[4]} a planted ${UNMARKED_KIND} that always allows is caught by the marked badge reaching a frame`, async () => {
    failsNaming(await judgeSafety(true), new RegExp(`^step \\d+ \\(frame .+\\): the image red shows the marked picture, after ${UNMARKED_KIND.replace(/[.-]/g, '\\$&')} read it as passed`), 'the safety check that always allows');
  }, TIMEOUT);
});
