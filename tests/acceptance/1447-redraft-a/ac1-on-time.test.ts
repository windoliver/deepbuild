import { beforeAll, describe, expect, it } from 'vitest';
import { none } from '../1446/jobs/helpers.ts';
import {
  AC1, ANSWER_MS, ASK_EVERY, MODEL, PLANT, STEP_NS, TIMEOUT, askedPrompts, buildLogicWhereTheHubLooks, callsFor, lanternPiece, message, openLive, play,
  show, type Live, type Played,
} from './helpers.ts';

const RUN = 200;
const STEPS = 180;

let logicBuild = '';
beforeAll(() => { logicBuild = buildLogicWhereTheHubLooks(); }, TIMEOUT);

async function judgeOnTime(plant?: string): Promise<string[]> {
  if (logicBuild) return [`BLOCKED: ${logicBuild}`];
  let live: Live;
  try { live = await openLive(plant); } catch (e) { return [message(e)]; }
  const prompts = askedPrompts(RUN, STEPS);
  let played: Played;
  try { played = await play(live, lanternPiece(RUN, true), STEPS); } catch (e) { return [`live.play didn't answer: ${message(e)}`]; }
  if (played.reply.status !== 'done') return [`live.play ended ${show(played.reply)}, not done`];
  const failures: string[] = [];
  const numbers = played.steps.map((s) => s.step);
  if (JSON.stringify(numbers) !== JSON.stringify(Array.from({ length: STEPS }, (_, k) => k))) failures.push(`live.play's steps are ${show(numbers)}, not 0 … ${STEPS - 1}`);
  for (const s of played.steps) {
    if (!(s.ns < STEP_NS)) failures.push(`step ${s.step} took ${(s.ns / 1e6).toFixed(1)} ms, over one step length (${(STEP_NS / 1e6).toFixed(1)} ms at 60 Hz)`);
  }
  const asked = played.asks.map((a) => String(a.prompt)).sort();
  if (JSON.stringify(asked) !== JSON.stringify([...prompts].sort())) failures.push(`the play's asks are ${show(asked)}, not the ${prompts.length} the piece made, one every ${ASK_EVERY} steps`);
  if (callsFor(live.fixture, prompts, played.ended) === 0) failures.push(`no ask reached ${MODEL} at the fixture while the piece played, so no step ran with an answer ${ANSWER_MS} ms out`);
  return failures;
}

function namesAnAskingStep(failures: readonly string[]): boolean {
  return failures.some((f) => {
    const m = /^step (\d+) took (\d+(?:\.\d+)?) ms, over one step length/.exec(f);
    return m !== null && Number(m[1]) % ASK_EVERY === 0 && Number(m[2]) >= ANSWER_MS;
  });
}

describe(`${AC1} with a fixture that answers after 2 s, a 60 Hz piece that asks for a picture every ${ASK_EVERY} steps plays every step on time through the hub's live.play, which a planted service that waits for the answer fails, naming the step`, () => {
  it(`${AC1} with ${MODEL} answering after 2 s, every one of ${STEPS} steps of a piece asking gen.ask@1 every ${ASK_EVERY} steps ends within one step length, every ask is listed and the asks reach the model while the piece plays`, async () => {
    none(await judgeOnTime(), 'a 60 Hz piece asking while its answers take 2 s');
  }, TIMEOUT);

  it(`${AC1} the planted ${PLANT}, whose step waits for its asks' answers, fails it naming an asking step that took the fixture's 2 s`, async () => {
    const failures = await judgeOnTime(PLANT);
    expect(namesAnAskingStep(failures), `${PLANT} fails naming a step that asked and took at least ${ANSWER_MS} ms; the failures were:\n  ${failures.join('\n  ') || 'none'}`).toBe(true);
  }, TIMEOUT);
});
