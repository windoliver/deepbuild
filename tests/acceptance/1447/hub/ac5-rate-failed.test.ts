import { describe, it } from 'vitest';
import {
  AC, FALLBACK_SHA, TIMEOUT, asksOf, buildPiece, failPrompts, failsNaming, fill, message, none, openLive, play, playedFailures, playedSteps, promptOf, runFile, show,
  type Json, type Live, type Template,
} from './helpers.ts';

const STEPS = 600;
const CARD: Template = { template: 'A postcard of a {town} by the sea.', slots: { town: ['Ayr', 'Oban', 'Wick'] }, per_minute: 2 };
const SIGN: Template = { template: 'A shop sign reading {word} in gold.', slots: { word: ['OPEN', 'SHUT'] }, per_minute: 60 };
const PAST = fill(CARD, [2]);
const BROKEN = fill(SIGN, [0]);

const imageAt = (s: Json, id: string): Json => (s.images?.[id] ?? {}) as Json;

async function judgeRate(plant?: string): Promise<string[]> {
  let l: Live;
  let piece: Json;
  try {
    l = await openLive(plant);
    piece = buildPiece({
      templates: { card: CARD, sign: SIGN }, images: ['first', 'past', 'broken'],
      asks: [
        { step: 2, template: 'card', values: [0], shows: 'first' }, { step: 3, template: 'card', values: [1] },
        { step: 4, template: 'card', values: [2], shows: 'past' }, { step: 5, template: 'sign', values: [0], shows: 'broken' },
      ],
    });
  } catch (e) { return [message(e)]; }
  failPrompts(l, [BROKEN]);
  const before = l.fixture.calls.length;
  const r = await play(l, piece, STEPS);
  const out = playedFailures(r, STEPS, 'the play with a failed call');
  if (out.length) return out;
  const prompts = l.fixture.calls.slice(before).map(promptOf);
  const cards = prompts.filter((p) => p.startsWith('A postcard'));
  if (cards.length > CARD.per_minute || prompts.includes(PAST)) out.push(`the fixture got ${cards.length} calls for the card template, past per_minute ${CARD.per_minute}: ${show(cards)}`);
  const asks = asksOf(r);
  const past = asks.find((a) => a.prompt === PAST);
  if (past?.state !== 'refused' || past.sha256 !== null) out.push(`the third card ask in a minute, past per_minute ${CARD.per_minute}, didn't settle refused with no hash: ${show(past)}`);
  const first = asks.find((a) => a.prompt === fill(CARD, [0]));
  if (first?.state !== 'ready' || typeof first.step !== 'number') out.push(`the first card ask didn't settle ready at a step: ${show(first)}`);
  const broken = asks.find((a) => a.prompt === BROKEN);
  if (broken?.state !== 'failed' || prompts.filter((p) => p === BROKEN).length !== 1) out.push(`the sign ask whose call the fixture answered 500 didn't settle failed after one call: ${show(broken)}`);
  if (out.length) return out;
  try {
    for (const s of playedSteps(piece, runFile(l, r.run)?.track, STEPS - 1)) {
      const k = Number(s.step);
      for (const id of ['past', 'broken']) {
        const im = imageAt(s, id);
        if (im.sha256 !== FALLBACK_SHA || im.answer !== false) out.push(`step ${k}: the image ${id} doesn't keep the fallback (answer: false): ${show(im)}`);
      }
      const im = imageAt(s, 'first');
      const want = k >= Number(first!.step) ? { sha256: first!.sha256, answer: true } : { sha256: FALLBACK_SHA, answer: false };
      if (im.sha256 !== want.sha256 || im.answer !== want.answer) out.push(`step ${k}: the image first shows ${show(im)}, not ${show(want)}`);
    }
  } catch (e) { out.push(message(e)); }
  return out.slice(0, 20);
}

describe(`${AC[5]} past per_minute a request settles refused with no call and the fallback stays; a failed call settles failed, the fallback stays and the game plays on`, () => {
  it(`${AC[5]} the third card ask in a minute at per_minute 2 settles refused with no call, a call answered 500 settles failed, both images keep the fallback at every step, and the play runs all 600 steps`, async () => {
    none(await judgeRate(), 'per_minute and a failed call');
  }, TIMEOUT);

  it(`${AC[5]} the planted live-no-rate, which ignores per_minute, fails it with a call past per_minute`, async () => {
    failsNaming(await judgeRate('live-no-rate'), /past per_minute 2/, 'live-no-rate');
  }, TIMEOUT);
});
