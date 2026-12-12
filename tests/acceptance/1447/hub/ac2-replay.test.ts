import { describe, it } from 'vitest';
import {
  AC, TIMEOUT, asksOf, buildPiece, failPrompts, failsNaming, fill, framesOf, message, none, openLive, play, playedFailures, replay, runFile, show,
  type Json, type Live, type Template,
} from './helpers.ts';

const STEPS = 600;
const TIDE: Template = { template: 'A harbour at {hour} with the tide {way}.', slots: { hour: ['dawn', 'noon', 'dusk'], way: ['in', 'out'] }, per_minute: 60 };
const ANSWERED = [0, 1];
const FAILING = [2, 0];

const pair = (f: Json): [number, unknown] => [Number(f.step), f.frame];
const frameAt = (frames: Json[], step: number): unknown => frames.find((f) => Number(f.step) === step)?.frame;

async function judgeReplay(plant?: string): Promise<string[]> {
  let l: Live;
  let piece: Json;
  try {
    l = await openLive(plant);
    piece = buildPiece({ templates: { tide: TIDE }, images: ['first', 'second'], asks: [{ step: 3, template: 'tide', values: ANSWERED, shows: 'first' }, { step: 9, template: 'tide', values: FAILING, shows: 'second' }] });
  } catch (e) { return [message(e)]; }
  failPrompts(l, [fill(TIDE, FAILING)]);
  const r = await play(l, piece, STEPS);
  const out = playedFailures(r, STEPS, 'the recorded play');
  if (out.length) return out;
  const ready = asksOf(r).find((a) => a.prompt === fill(TIDE, ANSWERED));
  if (ready?.state !== 'ready' || typeof ready.step !== 'number') return [`the recorded play's first ask didn't settle ready at a step: ${show(r.asks)}`];
  const run = runFile(l, r.run);
  const recorded = framesOf(run);
  if (recorded.length !== STEPS) return [`the run file ${String(r.run)} isn't in the evidence store with a frame for each of the ${STEPS} steps: ${show(run, 600)}`];
  if (frameAt(recorded, ready.step) === frameAt(recorded, ready.step - 1)) out.push(`the run's frame at step ${ready.step}, where the answer was recorded, equals the step before's: the picture isn't in the frame`);
  const calls = l.fixture.calls.length;
  const whole = await replay(l, String(r.run));
  if (whole.status !== 'done' || JSON.stringify(framesOf(whole).map(pair)) !== JSON.stringify(recorded.map(pair))) out.push(`the replay of ${String(r.run)} doesn't give the run's frame hashes: ${show(whole, 600)}`);
  for (const k of [0, ready.step - 1, ready.step, ready.step + 1, 300, STEPS - 1]) {
    const s = await replay(l, String(r.run), k);
    if (s.status !== 'done' || s.frame?.step !== k || s.frame?.frame !== frameAt(recorded, k)) out.push(`seeking the replay to step ${k} doesn't equal playing to it (${String(frameAt(recorded, k))}): ${show(s, 400)}`);
  }
  const made = l.fixture.calls.length - calls;
  if (made !== 0) out.push(`the replay and its seeks made ${made} calls at the fixture, not zero`);
  return out;
}

describe(`${AC[2]} a recorded run replays to the same frame hashes with zero calls at the fixture, seeking to any step equals playing to it, and a planted replay that calls the model fails`, () => {
  it(`${AC[2]} a 600-step play with one answered ask and one failed is replayed by live.replay to the run file's frames, each seek equals the frame played there, and the fixture gets no call`, async () => {
    none(await judgeReplay(), 'the replay of a recorded run');
  }, TIMEOUT);

  it(`${AC[2]} the planted live-replay-calls, whose replay hands the steps' asks to the model again, fails it with calls at the fixture`, async () => {
    failsNaming(await judgeReplay('live-replay-calls'), /the replay and its seeks made \d+ calls at the fixture/, 'live-replay-calls');
  }, TIMEOUT);
});
