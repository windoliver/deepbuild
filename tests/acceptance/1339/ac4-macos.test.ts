import { afterEach, describe, expect, it } from 'vitest';
import { AC4, Confirmer, ON_MAC, PLANT_ANSWER_ON_TOKEN, answerFromCli, approve, cleanup, macHostOffConsole, newDevice, outcomeOf, said, type Host } from './helpers.ts';

afterEach(cleanup, 60_000);

async function asOnTheMergeBaseProblems(h: Host, confirm: Confirmer): Promise<string[]> {
  const [refusedAsk, countedAsk] = [h.asks[0]!, h.asks[1]!];
  const problems: string[] = [];
  const phone = newDevice('your phone');

  confirm.say(false);
  const unconfirmedPair = await h.cli.call('device.pair', { name: phone.name, public_key: phone.publicKey }, 20_000);
  if (!unconfirmedPair.error) problems.push(`${AC4} on macOS a pairing the OS didn't confirm was paired: ${said(unconfirmedPair)}`);
  confirm.say(true);
  const pair = await h.cli.call('device.pair', { name: phone.name, public_key: phone.publicKey }, 20_000);
  if (typeof pair.result?.device !== 'string') problems.push(`${AC4} on macOS a pairing the OS confirmed must pair with no code and wherever the caller sits, as on the merge base: ${said(pair)}`);

  confirm.say(false);
  const unconfirmed = await answerFromCli(h, approve(refusedAsk));
  if (!unconfirmed.error) problems.push(`${AC4} on macOS an answer from the CLI counted though the OS didn't confirm you: ${said(unconfirmed)}`);
  if ((await outcomeOf(h, refusedAsk.handle)) !== 'unanswered') problems.push(`${AC4} on macOS an answer from the CLI counted though the OS didn't confirm you: ${refusedAsk.handle} is no longer open`);

  confirm.say(true);
  const confirmed = await answerFromCli(h, approve(countedAsk));
  if (confirmed.error) problems.push(`${AC4} on macOS an answer from the CLI must count once the OS confirms you, unsigned, as on the merge base: ${said(confirmed)}`);
  const outcome = await outcomeOf(h, countedAsk.handle);
  if (outcome === 'unanswered' || outcome === undefined) problems.push(`${AC4} on macOS the answer the OS confirmed left ${countedAsk.handle} ${String(outcome)}`);
  confirm.say(false);
  return problems;
}

const questions = ['Push feature/1339-mac-refused to origin?', 'Push feature/1339-mac-counted to origin?'];

describe.skipIf(!ON_MAC)(`AC4 ${AC4} On macOS, confirmation behaves as on the merge base (macOS only: the criterion is macOS's)`, () => {
  it(`AC4 ${AC4} on macOS, with the caller off the console, a device pairs once the OS confirms you and not before, with no code, and an unsigned answer from the CLI counts once the OS confirms you and stays open when it doesn't`, async () => {
    const confirm = new Confirmer();
    const h = await macHostOffConsole({ questions, confirm });
    expect(await asOnTheMergeBaseProblems(h, confirm)).toEqual([]);
  }, 300_000);

  it(`AC4 ${AC4} (planted hub ${PLANT_ANSWER_ON_TOKEN}) a hub that counts a CLI answer the OS didn't confirm fails the same check, naming that answer`, async () => {
    const confirm = new Confirmer();
    const h = await macHostOffConsole({ questions, confirm, plant: PLANT_ANSWER_ON_TOKEN });
    const problems = await asOnTheMergeBaseProblems(h, confirm);
    expect(problems.some((p) => p.includes("counted though the OS didn't confirm you")), `the check must fail on DEEP_HUB_PLANT=${PLANT_ANSWER_ON_TOKEN}: ${JSON.stringify(problems)}`).toBe(true);
  }, 300_000);
});
