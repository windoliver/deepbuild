import { describe, it } from 'vitest';
import {
  AC, ASK_STEP, PANEL, SLOT, TIMEOUT, coloursIn, failsNaming, fallbackColours, firstAsk, framesOf, isDrawing, liveRun, message, none, playInApp, runFile, settledReady, show, sleep, slotDrawn, until,
  type App, type Json, type Slot,
} from './helpers.ts';

const HELD_MS = 2000;
const STEPS_A_SECOND = 60;

async function judgeSwitch(plant?: string): Promise<string[]> {
  let a: App;
  try { a = await playInApp(plant); } catch (e) { return [message(e)]; }
  const fallback = fallbackColours(a);
  if (typeof fallback === 'string') return [`BLOCKED: ${fallback}`];
  if (!(await a.l.fixture.until((c) => c.length > 0, 60_000))) return [`no call reached the model within 60 s of your Play (${show(a.played)}): the app's play didn't hand its ask of step ${ASK_STEP} to the hub`];
  const out: string[] = [];
  const first = await liveRun(a);
  const from = Date.now();
  await sleep(HELD_MS);
  const second = await liveRun(a);
  const held = Date.now() - from;
  if (first.status !== 'done' || second.status !== 'done') return [`live.run on panel ${PANEL} didn't answer done while the model held its answer: ${show(first, 400)} ${show(second, 400)}`];
  const ran = Number(second.steps) - Number(first.steps);
  const least = Math.floor((STEPS_A_SECOND * held) / 1000 / 4);
  if (!(ran >= least)) out.push(`the play ran ${ran} steps (${String(first.steps)} to ${String(second.steps)}) in the ${held} ms the model held its answer, under ${least}: a step waited on the model`);
  const before = await slotDrawn(a);
  if (typeof before === 'string') out.push(`while the answer was pending: ${before}`);
  else if (!isDrawing(before.colours, fallback)) out.push(`while the answer was pending the panel's slot ${SLOT} draws ${show(before.colours)}, not the fallback's ${show(fallback)}`);
  a.release();
  const settled = await settledReady(a);
  if (!settled) return [...out, `the ask didn't settle ready at a step within 60 s of the model's answer: ${show(await liveRun(a), 600)}`];
  const ask = firstAsk(settled)!;
  const step = Number(ask.step);
  const answer = coloursIn(a, ask.sha256, "the model's picture");
  if (typeof answer === 'string') return [...out, answer];
  const seen: (Slot | string)[] = [];
  const shown = await until(async () => { const s = await slotDrawn(a); seen.push(s); return typeof s !== 'string' && isDrawing(s.colours, answer) ? s : undefined; }, 30_000);
  const last = seen.at(-1);
  if (!shown) out.push(`30 s after its answer was recorded at step ${step}, the panel's slot ${SLOT} draws ${typeof last === 'string' ? last : show(last?.colours)}, not the model's picture ${show(answer)}: the app keeps the fallback`);
  const later = await until(async () => { const r = await liveRun(a); return Number(r.steps) > step + 1 ? r : undefined; }, 30_000);
  const frames = framesOf(runFile(a.l, later?.run));
  const frameAt = (k: number): unknown => frames.find((f: Json) => Number(f.step) === k)?.frame;
  if (frameAt(step) === undefined || frameAt(step) === frameAt(step - 1)) out.push(`the session's run file has no frame at step ${step}, where the answer was recorded, that differs from the step before's: ${show(later, 400)}`);
  return out;
}

describe(`${AC[1]} in the app, a live piece's image slot switches from the fallback to the model's picture at the step its answer is recorded, with no step waiting on the model`, () => {
  it(`${AC[1]} a piece shown with deep show and played from the app asks at step ${ASK_STEP}; while the model holds its answer the play runs on and the panel draws the fallback, and once recorded the panel draws the model's picture and the run's frame changes at that step`, async () => {
    none(await judgeSwitch(), 'a live piece played in the app');
  }, TIMEOUT);

  it(`${AC[1]} the planted live-app-ask-waits, whose app play moves no further while an answer is pending, fails it with a step waiting on the model`, async () => {
    failsNaming(await judgeSwitch('live-app-ask-waits'), /a step waited on the model$/, 'live-app-ask-waits');
  }, TIMEOUT);

  it(`${AC[1]} the planted live-app-keeps-fallback, whose panel keeps the fallback after the answer is recorded, fails it`, async () => {
    failsNaming(await judgeSwitch('live-app-keeps-fallback'), /the app keeps the fallback$/, 'live-app-keeps-fallback');
  }, TIMEOUT);
});
