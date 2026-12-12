import { describe, it } from 'vitest';
import {
  AC, ASK_STEP, TIMEOUT, failsNaming, firstAsk, framesOf, liveRun, message, none, playInApp, replay, runFile, settledReady, show, until,
  type App, type Json,
} from './helpers.ts';

const pairs = (frames: Json[]): string => JSON.stringify(frames.map((f) => [Number(f.step), f.frame]));

async function judgeReplay(plant?: string): Promise<string[]> {
  let a: App;
  try { a = await playInApp(plant); } catch (e) { return [message(e)]; }
  a.release();
  const settled = await settledReady(a);
  if (!settled) return [`the app session's ask of step ${ASK_STEP} didn't settle ready at a step within 60 s of your Play (${show(a.played)}): ${show(await liveRun(a), 600)}`];
  const step = Number(firstAsk(settled)!.step);
  const r = await until(async () => { const x = await liveRun(a); return x.status === 'done' && Number(x.steps) > step + 60 ? x : undefined; }, 60_000);
  if (!r) return [`live.run didn't keep a run of the app session past step ${step + 60}, a second after its answer was recorded: ${show(await liveRun(a), 600)}`];
  const recorded = framesOf(runFile(a.l, r.run));
  if (recorded.length !== Number(r.steps)) return [`the run file ${String(r.run)} isn't in the evidence store with a frame for each of the session's ${String(r.steps)} steps: ${recorded.length} frames`];
  const calls = a.l.fixture.calls.length;
  const replayed = await replay(a.l, String(r.run));
  const out: string[] = [];
  if (replayed.status !== 'done' || pairs(framesOf(replayed)) !== pairs(recorded)) out.push(`live.replay of the app session's run ${String(r.run)} doesn't give its frame hashes: ${show(replayed, 600)}`);
  const made = a.l.fixture.calls.length - calls;
  if (made !== 0) out.push(`the replay of the app session made ${made} calls at the fixture, not zero`);
  return out;
}

describe(`${AC[2]} replaying that session with live.replay gives the same frame hashes, with no call to the model`, () => {
  it(`${AC[2]} the run live.run keeps of an app session whose ask was answered replays through live.replay to the run's frame hashes, and the fixture gets no call`, async () => {
    none(await judgeReplay(), 'the replay of an app session');
  }, TIMEOUT);

  it(`${AC[2]} the planted live-replay-calls, whose replay calls the model again, fails it with calls at the fixture`, async () => {
    failsNaming(await judgeReplay('live-replay-calls'), /the replay of the app session made \d+ calls at the fixture/, 'live-replay-calls');
  }, TIMEOUT);
});
