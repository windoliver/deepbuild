import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  AC10, CAP, PATTERN, STOP_HOLD_MS, blockReason, eventsOf, heldOutWithNothingAnswered, nextPromptCarries, nineContinuations, readingText, sessionOf, shown,
  startHub, stopEverything, wentBack, type Continuation, type Hub, type Run,
} from './helpers.ts';

let hub: Hub;

beforeAll(async () => { hub = await startHub(); }, 120_000);
afterAll(stopEverything, 120_000);

async function settledWhileHeld(run: Run, c: Continuation): Promise<void> {
  if (c.kind !== 'answer' || c.endedBeforeAnswer || blockReason(c.stop) !== undefined) return;
  if ((c.answerExitedAfterMs ?? 0) >= STOP_HOLD_MS && await heldOutWithNothingAnswered(hub, run.turn.session)) {
    throw Error(`INCONCLUSIVE: turn ${run.turn.prompt} of session ${run.turn.session}: stop ${c.k} was held for ask:${c.ask}, but deep inbox answer exited ${c.answerExitedAfterMs} ms after the Stop, past the ${STOP_HOLD_MS} ms hold, and the hub recorded the hold ending with nothing answered`);
  }
}

function where(run: Run, c: Continuation): string {
  return `turn ${run.turn.prompt} of session ${run.turn.session}, stop ${c.k} of ${PATTERN.length} (${c.kind}${c.ask ? ` ask:${c.ask}` : ''})`;
}

async function expectThroughStopHook(run: Run, c: Continuation): Promise<void> {
  expect(c.endedBeforeAnswer, `${AC10} ${where(run, c)}: the Stop of a session whose ask is open ended before you answered, so it was never held: ${shown(hub, c.stop)}`).toBe(false);
  await settledWhileHeld(run, c);
  expect(wentBack(c), `${AC10} ${where(run, c)} must go back through the Stop hook as decision: block carrying ${JSON.stringify(c.carries)}: ${shown(hub, c.stop)}`).toBe(true);
}

describe(`${AC10} with the cap at 8, continuations in one Claude Code turn`, () => {
  it(`${AC10} eight held-stop answers and planted send-backs in a row each go back through the Stop hook, and a ninth goes by the next prompt with the session's row saying why`, async () => {
    const run = await nineContinuations(hub, 'no tool call');
    for (const c of run.continuations.slice(0, CAP)) await expectThroughStopHook(run, c);
    const ninth = run.continuations[CAP]!;
    expect(blockReason(ninth.stop), `${AC10} turn ${run.turn.prompt} of session ${run.turn.session}: its ninth stop in a row with no tool call between was blocked, past Claude Code's cap of ${CAP}, which Claude Code overrides; it must go through and the ninth continuation wait for the next prompt: ${shown(hub, ninth.stop)}`).toBeUndefined();
    expect(nextPromptCarries(run.next, ninth.carries[0]!), `${AC10} turn ${run.turn.prompt} of session ${run.turn.session}: the ninth continuation "${ninth.carries[0]}" must go by the next prompt: ${shown(hub, run.next)}`).toBe(true);
    const why = (await eventsOf(hub)).filter((e) => e.kind === 'session.reading' && sessionOf(e) === run.turn.session && Number(e.log_pos) > run.logBeforeNinth).map(readingText);
    expect(why.some((text) => /\b8\b/.test(text) && /next prompt/i.test(text)), `${AC10} turn ${run.turn.prompt} of session ${run.turn.session}: the session's row must say why the ninth went by the next prompt, naming the cap of 8; its readings since the ninth stop: ${JSON.stringify(why)}`).toBe(true);
  }, 900_000);

  it(`${AC10} with one tool call after the fourth continuation, all nine go back through the Stop hook`, async () => {
    const run = await nineContinuations(hub, 'tool call after the fourth', 4);
    for (const c of run.continuations) await expectThroughStopHook(run, c);
    expect(nextPromptCarries(run.next, run.continuations[CAP]!.carries[0]!), `${AC10} turn ${run.turn.prompt} of session ${run.turn.session}: the ninth continuation went back through the Stop hook, so the next prompt must not bring it again: ${shown(hub, run.next)}`).toBe(false);
  }, 900_000);
});
