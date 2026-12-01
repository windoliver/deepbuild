import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, makeWorld, QUESTION, said, Session, settle, startHub, stopsOf, type Ev } from '../../../tests/acceptance/303/helpers.ts';

afterEach(cleanup, 60_000);

async function editedTurnStop(plant?: string): Promise<Ev> {
  const w = makeWorld();
  const hub = await startHub(w, plant ? { plant } : {});
  const s = new Session(w);
  await s.start();
  await s.typed(QUESTION);
  await s.read('src/auth.ts');
  await s.edit('src/auth.ts', 'token.exp > 0', 'token.exp > Date.now() / 1000');
  await s.stop('I tightened the comparison.');
  const events = await settle(hub, (e) => stopsOf(e, s).some((stop) => typeof stop.data.claim === 'boolean'), 30_000);
  const [stop] = stopsOf(events, s);
  expect(stop, 'the stop is recorded as an agent.stop').toBeDefined();
  return stop!;
}

describe("the hub's stop rule is the gate package's claim intake, claimsFor (#1982)", () => {
  it('a stop whose turn edited a file is a claim', async () => {
    const stop = await editedTurnStop();
    expect(stop.data.claim, `the stop with an edit reads as a claim: ${said(stop)}`).toBe(true);
  }, 60_000);

  it("a planted claimsFor that makes no claim for a stop with work (claims-nothing-on-work) makes the hub's stop with an edit no claim", async () => {
    const stop = await editedTurnStop('claims-nothing-on-work');
    expect(stop.data.claim, `the stop rule follows the planted claimsFor, so the stop with an edit reads as no claim: ${said(stop)}`).toBe(false);
  }, 60_000);
});
