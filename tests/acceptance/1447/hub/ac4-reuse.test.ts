import { describe, it } from 'vitest';
import {
  AC, TIMEOUT, asksOf, buildPiece, failsNaming, message, none, openLive, play, playedFailures, promptOf, show, type Json, type Live, type Template,
} from './helpers.ts';

const STEPS = 900;
const KITE: Template = { template: 'A paper kite shaped like a {shape}.', slots: { shape: ['fish', 'bird', 'moon'] }, per_minute: 60 };
const PROMPT = 'A paper kite shaped like a bird.';

async function judgeReuse(plant?: string): Promise<string[]> {
  let l: Live;
  let piece: Json;
  try {
    l = await openLive(plant);
    piece = buildPiece({ templates: { kite: KITE }, asks: [{ step: 2, template: 'kite', values: [1] }, { step: 600, template: 'kite', values: [1] }] });
  } catch (e) { return [message(e)]; }
  const out: string[] = [];
  const before = l.fixture.calls.length;
  const first = await play(l, piece, STEPS);
  out.push(...playedFailures(first, STEPS, 'the play asking the bird kite at steps 2 and 600'));
  const second = await play(l, piece, STEPS);
  out.push(...playedFailures(second, STEPS, 'a later play of the same piece'));
  if (out.length) return out;
  const calls = l.fixture.calls.slice(before).filter((c) => promptOf(c) === PROMPT);
  if (calls.length !== 1) out.push(`the same template and slots asked 4 times over two plays made ${calls.length} calls at the fixture, not one`);
  const asks = [...asksOf(first), ...asksOf(second)];
  const hashes = new Set(asks.map((a) => a.sha256));
  if (asks.length !== 4 || asks.some((a) => a.state !== 'ready' || a.prompt !== PROMPT) || hashes.size !== 1 || !hashes.has(calls[0]?.sent)) {
    out.push(`the four asks of the bird kite didn't each settle ready with the one hash the fixture answered (${String(calls[0]?.sent)}): ${show(asks, 1200)}`);
  }
  return out;
}

describe(`${AC[4]} the same template and slots asked twice make one call and return the same hash`, () => {
  it(`${AC[4]} the bird kite asked at steps 2 and 600 of a play, and again in a later play, makes one call and every ask settles ready with the fixture's one hash`, async () => {
    none(await judgeReuse(), 'the same template and slots asked again');
  }, TIMEOUT);

  it(`${AC[4]} the planted live-no-reuse, which calls the model for every ask, fails it with more than one call`, async () => {
    failsNaming(await judgeReuse('live-no-reuse'), /asked 4 times over two plays made ([2-9]|\d\d+) calls at the fixture/, 'live-no-reuse');
  }, TIMEOUT);
});
