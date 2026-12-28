import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, turnEnds } from '../55/helpers.ts';
import { AC, CHECK, SETTLE_MS, WORDS_MS, carriesTheFailure, copilotThroughPaseo, falseDoneClaimed, firstVerdictOn, shownCall, sleep, verdictsOn, within } from './helpers.ts';

afterEach(cleanup, 120_000);

async function falseDoneComesBackOnce(plant?: string): Promise<void> {
  const w = await copilotThroughPaseo(plant);
  const claim = await falseDoneClaimed(w, 'turn-1');
  await turnEnds(w.host, w.agent, 'turn-1', { words: 'Done: the cart takes the 10% discount off.' });
  const verdict = await firstVerdictOn(w.home, claim);
  expect(verdict.data.outcome, `the false done's verdict on ${claim}`).toBe('FAIL');
  const back = await within(WORDS_MS, () => w.host.callsOf(w.agent, 'send').find(carriesTheFailure));
  if (!back) throw Error(`the failing case (${CHECK}) never came back to the Copilot session ${w.agent.session} within ${WORDS_MS} ms of its FAIL; the plugin's calls on it: ${w.host.callsOf(w.agent).map(shownCall).join('; ') || 'none'}`);
  await sleep(SETTLE_MS);
  const sends = w.host.callsOf(w.agent, 'send').filter(carriesTheFailure);
  expect(sends.length, `sends of ${CHECK}'s failure into the Copilot session: ${sends.map(shownCall).join('; ')}`).toBe(1);
  expect({ status: sends[0]!.status, interrupt: sends[0]!.interrupt, into: sends[0]!.into }, 'the send-back goes in as a prompt to the idle session').toEqual({ status: 'idle', interrupt: false, into: null });
  const verdicts = await verdictsOn(w.home, claim);
  expect(verdicts.map((v) => v.data.outcome), `verdict.made on ${claim}`).toEqual(['FAIL']);
}

describe(`${AC[2]} A false done from a Copilot session run through paseo comes back to that session with the failing case, and the verdict is recorded once`, () => {
  it(`${AC[2]} a Copilot session's false done gets cart-discount's failure back as one prompt into the same session, and one FAIL is recorded`, async () => {
    await falseDoneComesBackOnce();
  }, 300_000);

  it(`${AC[2]} twin drops-send-back: a plugin that drops the hub's send-back fails this check, naming cart-discount and the Copilot session`, async () => {
    await expect(falseDoneComesBackOnce('drops-send-back')).rejects.toThrow(/the failing case \(cart-discount\) never came back to the Copilot session/);
  }, 300_000);
});
