import { describe, it } from 'vitest';
import {
  AC, SIZE, TIMEOUT, UNMARKED_KIND, answerPrompts, buildPiece, failsNaming, fill, flatPicture, fringedPicture, installUnmarked, keptOff, markedPicture, message,
  none, openLive, pictureFor, play, playedFailures, rowOf, sha256, show, shownFrom, stepsOf, type Guarded, type Json, type Live,
} from './helpers.ts';

const STEPS = 600;
const TILE: Guarded = {
  template: 'A {thing} painted on a square tile.', slots: { thing: ['blank', 'small', 'fringed', 'marked', 'plain'] }, per_minute: 60, rules: [UNMARKED_KIND],
};
const REFUSED = [
  { id: 'blank', value: 0, rule: 'live.blank', picture: flatPicture(SIZE, SIZE) },
  { id: 'small', value: 1, rule: 'live.size', picture: pictureFor('a small tile', 0, SIZE / 2, SIZE / 2) },
  { id: 'fringed', value: 2, rule: 'live.fringe', picture: fringedPicture() },
  { id: 'marked', value: 3, rule: UNMARKED_KIND, picture: markedPicture() },
];
const PLAIN = 4;

async function judgeRules(plant?: string): Promise<string[]> {
  let l: Live;
  let piece: Json;
  try {
    l = await openLive(plant);
    await installUnmarked(l.w);
    piece = buildPiece({
      templates: { tile: TILE }, images: [...REFUSED.map((c) => c.id), 'plain'],
      asks: [...REFUSED.map((c, i) => ({ step: 2 + 2 * i, template: 'tile', values: [c.value], shows: c.id })), { step: 10, template: 'tile', values: [PLAIN], shows: 'plain' }],
    });
  } catch (e) { return [message(e)]; }
  answerPrompts(l.fixture, new Map(REFUSED.map((c) => [fill(TILE, [c.value]), c.picture])));
  const r = await play(l, piece, STEPS);
  const out = playedFailures(r, STEPS, 'the play whose fixture answers a blank, a wrong-size, a fringed and a marked picture');
  if (out.length) return out;
  for (const c of REFUSED) {
    const row = rowOf(r, fill(TILE, [c.value]));
    if (row?.state !== 'refused' || row.sha256 !== null || row.rule !== c.rule) out.push(`the ${c.id} answer didn't settle refused naming the rule ${c.rule}: ${show(row)}`);
  }
  const plain = rowOf(r, fill(TILE, [PLAIN]));
  if (plain?.rule !== null) out.push(`the plain answer, which every rule passes, names a rule: ${show(plain)}`);
  try {
    const steps = stepsOf(l, piece, r, STEPS);
    for (const c of REFUSED) out.push(...keptOff(steps, c.id, sha256(c.picture), `the ${c.id} picture that ${c.rule} refused`));
    out.push(...shownFrom(steps, 'plain', plain));
  } catch (e) { out.push(message(e)); }
  return out;
}

describe(`${AC[1]} each answer passes its rules before it's shown: a failure settles refused naming the rule, and the fallback draws in that frame`, () => {
  it(`${AC[1]} a blank, a wrong-size, a fringed and a marked picture each settle refused naming live.blank, live.size, live.fringe and the template's rule, no frame shows any of them and every frame draws the fallback in their place, while a plain picture shows from its step`, async () => {
    none(await judgeRules(), 'the rules before showing');
  }, TIMEOUT);

  it(`${AC[1]} the planted live-shows-then-checks, which records an answer ready before its rules run, fails it naming a frame that shows the marked picture`, async () => {
    failsNaming(await judgeRules('live-shows-then-checks'), /^step \d+ \(frame .+\): the image marked shows the marked picture/, 'live-shows-then-checks');
  }, TIMEOUT);
});
