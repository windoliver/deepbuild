import { afterAll, describe, expect, it } from 'vitest';
import { AC, askedAndAnswered, carries, cleanup, Codex, lastPos, liftLate, loadReading, makeWorld, nextPrompt, plantLate, shown, shownOutcomes, startHub, type Ran } from './helpers.ts';

afterAll(cleanup, 60_000);

const LOST = 'Now make the footer match too.';
const NEXT = 'Go on with the header.';

describe(`${AC} a Codex prompt reply the hub built after deep-hook gave up on its hold`, () => {
  it(`${AC} deep-hook lets "${LOST}" through at its hold, before the hub writes the reply it built with your answer (the planted late reply): the answer reads stalled, never delivered, and "${NEXT}" still carries it`, async () => {
    const w = makeWorld();
    const hub = await startHub(w);
    const s = new Codex(w);
    const { ask } = await askedAndAnswered(hub, w, s);
    const before = await lastPos(hub);
    plantLate(w);
    let lost: Ran;
    try {
      lost = await s.typed(LOST);
    } finally {
      liftLate(w);
    }
    if (lost.ended - lost.started < 1000) throw Error(`BLOCKED: deep-hook let "${LOST}" through before any hold (${loadReading()}), so the planted late reply was never reached: ${shown(lost)}`);
    if (carries(lost, ask)) throw Error(`BLOCKED: with the planted late reply in place deep-hook still printed the answer for "${LOST}", so nothing was lost: ${shown(lost)}`);
    const j = await nextPrompt(hub, s, ask, before, NEXT);
    expect(j.early.filter((e) => e.data.outcome === 'delivered'), `${AC} "${LOST}"'s reply never reached Codex (deep-hook gave up on its hold and printed nothing: ${shown(lost)}), so ask:${ask.id}'s answer must not be recorded delivered for it; the record's delivery.outcome events for it since that prompt, "${NEXT}" being the user.ask at log_pos ${j.nextAt}: ${shownOutcomes(j.all)}; "${NEXT}" carried the answer: ${carries(j.next, ask)}`).toEqual([]);
    expect(j.stalled.length, `${AC} ask:${ask.id}'s answer, handed to a reply deep-hook abandoned, must be recorded stalled: ${shownOutcomes(j.all)}`).toBeGreaterThan(0);
    expect(carries(j.next, ask), `${AC} the next Codex prompt, "${NEXT}", must still carry your answer Green header for ask:${ask.id}: ${shown(j.next)}; outcomes ${shownOutcomes(j.all)}`).toBe(true);
  }, 180_000);
});
