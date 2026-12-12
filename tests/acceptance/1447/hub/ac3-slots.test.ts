import { describe, it } from 'vitest';
import {
  AC, ITEM, TIMEOUT, asksOf, buildPiece, failsNaming, message, none, openLive, play, playedFailures, playedSteps, promptOf, requestNumber, runFile, show,
  type Json, type Live, type Template,
} from './helpers.ts';

const STEPS = 600;
const INK: Template = { template: 'A {beast} drawn in ink, {scale} times its height, on a plain card.', slots: { beast: ['heron', 'fox', 'badger'], scale: { min: 0, max: 10 } }, per_minute: 60 };
const OUTSIDE = { step: 2, values: [7, 1] };
const INSIDE = [{ step: 4, values: [1, 0.25] }, { step: 6, values: [2, 3] }];
const LOCKED = ['A fox drawn in ink, 0.25 times its height, on a plain card.', 'A badger drawn in ink, 3 times its height, on a plain card.'];

async function judgeSlots(plant?: string): Promise<string[]> {
  let l: Live;
  let piece: Json;
  try {
    l = await openLive(plant);
    piece = buildPiece({ templates: { ink: INK }, asks: [OUTSIDE, ...INSIDE].map((a) => ({ ...a, template: 'ink' })) });
  } catch (e) { return [message(e)]; }
  const before = l.fixture.calls.length;
  const r = await play(l, piece, STEPS);
  const out = playedFailures(r, STEPS, 'the play asking beast 7 of a 3-entry list');
  if (out.length) return out;
  const prompts = l.fixture.calls.slice(before).map(promptOf);
  for (const p of prompts) if (!LOCKED.includes(p)) out.push(`a call's prompt isn't the locked template with its declared slot values filled: ${JSON.stringify(p)}`);
  for (const p of LOCKED) if (prompts.filter((x) => x === p).length !== 1) out.push(`the fixture got ${prompts.filter((x) => x === p).length} calls with the prompt ${JSON.stringify(p)}, byte for byte, not one`);
  const refused = requestNumber(OUTSIDE.step);
  if (asksOf(r).some((a) => Number(a.request) === refused) || (Array.isArray(r.pending) && r.pending.includes(refused))) out.push(`request ${refused}, with beast 7 outside its list, was handed on as an ask: ${show(r.asks)} pending ${show(r.pending)}`);
  try {
    const steps = playedSteps(piece, runFile(l, r.run)?.track, OUTSIDE.step + 1);
    const results = steps.find((s) => Number(s.step) === OUTSIDE.step + 1)?.arrays?.[`${ITEM}.results`] as unknown[] | undefined;
    if (!Array.isArray(results) || Number(results[0]) !== refused || Number(results[1]) !== 1) out.push(`gen.ask@1's result for request ${refused}, read at step ${OUTSIDE.step + 1}, isn't state 1 (refused): ${show(results)}`);
  } catch (e) { out.push(message(e)); }
  return out;
}

describe(`${AC[3]} a slot value outside its list is refused before any call, and the prompt at the model is the locked template with its slots filled, byte for byte`, () => {
  it(`${AC[3]} beast 7 of a 3-entry list settles refused with no call, and the two in-list asks reach the fixture as the locked template filled, 0.25 and 3 as JSON writes them`, async () => {
    none(await judgeSlots(), 'the slot check and the locked prompts');
  }, TIMEOUT);

  it(`${AC[3]} the planted live-slots-unchecked, whose deep-logic asks an out-of-list value with its raw number, fails it with a call the template didn't lock`, async () => {
    failsNaming(await judgeSlots('live-slots-unchecked'), /a call's prompt isn't the locked template with its declared slot values filled/, 'live-slots-unchecked');
  }, TIMEOUT);
});
