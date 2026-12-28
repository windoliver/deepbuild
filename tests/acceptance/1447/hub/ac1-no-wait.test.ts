import { describe, it } from 'vitest';
import {
  AC, HOLD_MS, TIMEOUT, WAVE, WAVE_STEPS, failsNaming, fill, holdAnswers, message, none, openLive, play, playedFailures, promptOf, show, waveSteps, wavePiece,
  type Json, type Live,
} from './helpers.ts';

async function judgeNoWait(plant?: string): Promise<string[]> {
  let l: Live;
  let piece: Json;
  try { l = await openLive(plant); piece = wavePiece(0); } catch (e) { return [message(e)]; }
  holdAnswers(l, HOLD_MS);
  const before = l.fixture.calls.length;
  const r = await play(l, piece, WAVE_STEPS);
  const out = playedFailures(r, WAVE_STEPS, `the 60 Hz play asking at steps ${waveSteps().join(', ')}`);
  if (out.length) return out;
  for (const s of r.steps as Json[]) {
    if (Number(s.ns) >= HOLD_MS * 1e6) out.push(`step ${String(s.step)} took ${(Number(s.ns) / 1e9).toFixed(3)} s, as long as the fixture held its answer (${HOLD_MS / 1000} s): it waited for the picture`);
  }
  const expected = waveSteps().map((step) => fill(WAVE, [step]));
  const called = l.fixture.calls.slice(before).map(promptOf);
  const missing = expected.filter((p) => !called.includes(p));
  if (missing.length) out.push(`the play's asks weren't handed to the model: no call at the fixture for ${missing.length} of ${expected.length} prompts, e.g. ${show(missing[0])}`);
  return out;
}

describe(`${AC[1]} with a fixture that answers after 2 s, a 60 Hz piece makes every step on time, and a planted service that waits for the answer fails naming the step`, () => {
  it(`${AC[1]} a 600-step play at 60 Hz asking a picture every 50 steps of a fixture that answers after 2 s has no step that waits for an answer, and every ask reaches the fixture`, async () => {
    none(await judgeNoWait(), 'a play whose asks are answered after 2 s');
  }, TIMEOUT);

  it(`${AC[1]} the planted live-ask-waits, whose step waits for its asks' answers, fails it naming the step`, async () => {
    failsNaming(await judgeNoWait('live-ask-waits'), /^step \d+ took .* it waited for the picture$/, 'live-ask-waits');
  }, TIMEOUT);
});
