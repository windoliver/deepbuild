import { afterAll, describe, expect, it } from 'vitest';
import { AC, allEvents, askedAndAnswered, carries, cleanup, Codex, lastPos, liftLate, loadReading, makeWorld, nextPrompt, outcomes, plantLate, shown, shownOutcomes, startHub, waitFor, type Ran } from './helpers.ts';

afterAll(cleanup, 60_000);

const LOST = 'Now make the footer match too.';
const NEXT = 'Go on with the header.';

describe(`${AC} a Codex prompt whose deep-hook is stopped while the hub holds the reply it built`, () => {
  it(`${AC} deep-hook for "${LOST}" is killed inside its hold, after the hub built the reply with your answer and before it wrote it (the planted late reply): its socket closes, the answer reads stalled, never delivered, and "${NEXT}" still carries it`, async () => {
    const w = makeWorld();
    const hub = await startHub(w);
    const s = new Codex(w);
    const { ask } = await askedAndAnswered(hub, w, s);
    const before = await lastPos(hub);
    plantLate(w);
    let lost: Ran;
    let killed = false;
    try {
      const running = s.prompt(LOST);
      await running.pid;
      await waitFor(hub, 1500, async () => outcomes(await allEvents(hub), ask).find((e) => e.log_pos > before));
      killed = await s.kill(running);
      lost = await running.done;
    } finally {
      liftLate(w);
    }
    if (!killed || lost.signal !== 'SIGKILL') throw Error(`BLOCKED: deep-hook for "${LOST}" ended before the test stopped it inside its hold (${loadReading()}): ${shown(lost)}`);
    if (lost.stdout.trim()) throw Error(`BLOCKED: deep-hook for "${LOST}" printed a reply before it was stopped, so nothing was lost: ${shown(lost)}`);
    const j = await nextPrompt(hub, s, ask, before, NEXT);
    expect(j.early.filter((e) => e.data.outcome === 'delivered'), `${AC} "${LOST}"'s deep-hook was killed before the hub wrote its reply (${shown(lost)}), so its socket closed with nothing received and ask:${ask.id}'s answer must not be recorded delivered for it; the record's delivery.outcome events for it since that prompt, "${NEXT}" being the user.ask at log_pos ${j.nextAt}: ${shownOutcomes(j.all)}; "${NEXT}" carried the answer: ${carries(j.next, ask)}`).toEqual([]);
    expect(j.stalled.length, `${AC} ask:${ask.id}'s answer, handed to a reply whose socket closed unread, must be recorded stalled: ${shownOutcomes(j.all)}`).toBeGreaterThan(0);
    expect(carries(j.next, ask), `${AC} the next Codex prompt, "${NEXT}", must still carry your answer Green header for ask:${ask.id}: ${shown(j.next)}; outcomes ${shownOutcomes(j.all)}`).toBe(true);
  }, 180_000);
});
