import { afterEach, expect, test } from 'vitest';
import { CHECK, claimsFalseDone, cleanup, copilotThroughPaseo, create, fakeAgent, firstVerdictOn, sendsTo, shownSends, shownVerdicts, sleep, textOf, turnEnds, verdictsOn, within } from './helpers.ts';

afterEach(cleanup, 120_000);

async function falseDoneComesBackToItsSession(plant?: string): Promise<void> {
  const w = await copilotThroughPaseo(plant);
  const beside = fakeAgent('copilot', w.dir);
  await create(w.host, beside);
  const claim = await claimsFalseDone(w);
  await turnEnds(w.host, w.agent, 'turn-1', { words: 'Done: the cart total now takes 10% off.' });

  const verdict = await firstVerdictOn(w.home, claim);
  expect(verdict.data?.outcome, `the false done's verdict: ${shownVerdicts([verdict])}`).toBe('FAIL');

  const back = await within(60_000, () => sendsTo(w).find((s) => textOf(s).includes(CHECK)));
  expect(back, `the failing case, ${CHECK}, never came back to the Copilot session ${w.agent.session} after its FAIL (${shownSends(sendsTo(w))})`).toBeDefined();

  await sleep(5_000);
  expect(sendsTo(w, beside), `the other Copilot session paseo runs got the failing case meant for ${w.agent.session}: ${shownSends(sendsTo(w, beside))}`).toEqual([]);
  const verdicts = await verdictsOn(w.home, claim);
  expect(verdicts.length, `the verdict on ${claim} is recorded once: ${shownVerdicts(verdicts)}`).toBe(1);
}

test('AC2 #55.44e1fa39 a false done from a Copilot session run through paseo comes back to that session with the failing case, and its verdict is recorded once', async () => {
  await falseDoneComesBackToItsSession();
}, 420_000);

test('AC2 #55.44e1fa39 twin drops-send-back: a plugin that drops the hub\'s send-back fails the criterion, naming the failing case that never came back', async () => {
  await expect(falseDoneComesBackToItsSession('drops-send-back')).rejects.toThrow(`the failing case, ${CHECK}, never came back to the Copilot session`);
}, 420_000);
