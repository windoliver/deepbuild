import { afterAll, describe, expect, it } from 'vitest';
import { AC, allEvents, askedAndAnswered, carries, cleanup, Codex, lastPos, makeWorld, outcomes, shown, shownOutcomes, startHub, waitFor } from './helpers.ts';

afterAll(cleanup, 60_000);

const NEXT = 'Go on with the header.';

describe(`${AC} control: a Codex prompt whose deep-hook reads its reply`, () => {
  it(`${AC} the answer rides "${NEXT}"'s reply, which deep-hook prints, and the record says delivered via next_prompt and never stalled`, async () => {
    const w = makeWorld();
    const hub = await startHub(w);
    const s = new Codex(w);
    const { ask } = await askedAndAnswered(hub, w, s);
    const before = await lastPos(hub);
    const next = await s.typed(NEXT);
    const delivered = await waitFor(hub, 30_000, async () => outcomes(await allEvents(hub), ask).find((e) => e.log_pos > before && e.data.outcome === 'delivered'));
    const all = outcomes(await allEvents(hub), ask);
    expect(carries(next, ask), `${AC} "${NEXT}"'s reply, read by deep-hook, must carry your answer Green header for ask:${ask.id}: ${shown(next)}`).toBe(true);
    expect(delivered?.data.via, `${AC} the answer deep-hook printed must be recorded delivered via next_prompt; the record's outcomes for ask:${ask.id}: ${shownOutcomes(all)}`).toBe('next_prompt');
    expect(all.filter((e) => e.data.outcome === 'stalled'), `${AC} a reply deep-hook read is never stalled: ${shownOutcomes(all)}`).toEqual([]);
  }, 180_000);
});
