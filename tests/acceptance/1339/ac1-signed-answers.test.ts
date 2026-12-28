import { afterEach, describe, expect, it } from 'vitest';
import {
  AC1, ON_LINUX, ONCE_POINTER, PLANT_ANSWER_ON_TOKEN, answerFromCli, approve, cleanup, codeOf, deepPairFrom, hostNobodySitsAt, newDevice, newOnce,
  outcomeOf, pairFrom, pointerOf, ranShown, said, signedApproval, type Host,
} from './helpers.ts';

afterEach(cleanup, 60_000);

async function signedUnsignedReusedProblems(h: Host): Promise<string[]> {
  const [signedAsk, unsignedAsk, reusedAsk] = [h.asks[0]!, h.asks[1]!, h.asks[2]!];
  const phone = newDevice('your phone');
  const made = await deepPairFrom(h, 'console');
  const code = codeOf(made);
  if (!code) return [`${AC1} deep pair at the console of a Linux host nobody sits at must make a one-time code: ${ranShown(made)}`];
  const paired = await pairFrom(h, 'console', phone, code);
  if (!phone.id) return [`${AC1} a device must pair at the host's console with the code deep pair made: ${said(paired)}`];

  const problems: string[] = [];
  const once = newOnce();
  const signed = await answerFromCli(h, signedApproval(h, signedAsk, phone, once));
  if (signed.error) problems.push(`${AC1} an approval signed by the paired device must count: ${said(signed)}`);
  const signedOutcome = await outcomeOf(h, signedAsk.handle);
  if (signedOutcome === 'unanswered' || signedOutcome === undefined) problems.push(`${AC1} the approval signed by the paired device left ${signedAsk.handle} ${String(signedOutcome)}`);

  const unsigned = await answerFromCli(h, approve(unsignedAsk));
  if (!unsigned.error) problems.push(`${AC1} an unsigned answer counted on a Linux host nobody sits at: ${said(unsigned)}`);
  else if (!/sign|paired/i.test(JSON.stringify(unsigned.error))) problems.push(`${AC1} the refusal of an unsigned answer must name the reason, a device you paired signing it: ${said(unsigned)}`);
  if ((await outcomeOf(h, unsignedAsk.handle)) !== 'unanswered') problems.push(`${AC1} an unsigned answer counted: ${unsignedAsk.handle} is no longer open`);

  const reused = await answerFromCli(h, signedApproval(h, reusedAsk, phone, once));
  if (!reused.error) problems.push(`${AC1} an answer over a reused challenge counted: ${said(reused)}`);
  else if (pointerOf(reused) !== ONCE_POINTER) problems.push(`${AC1} the refusal of a reused challenge must name it at ${ONCE_POINTER}, not ${pointerOf(reused) || 'no field'}: ${said(reused)}`);
  if ((await outcomeOf(h, reusedAsk.handle)) !== 'unanswered') problems.push(`${AC1} an answer over a reused challenge counted: ${reusedAsk.handle} is no longer open`);
  return problems;
}

const questions = ['Push feature/1339-signed to origin?', 'Push feature/1339-unsigned to origin?', 'Push feature/1339-reused to origin?'];

describe.skipIf(!ON_LINUX)(`AC1 ${AC1} On Linux, an answer signed by a paired device counts, and an unsigned one or one with a reused challenge doesn't, naming the reason (Linux only: the criterion is Linux's)`, () => {
  it(`AC1 ${AC1} on a Linux hub where polkit can confirm nobody, an approval signed by a device paired at the console counts, an unsigned one is refused naming the signature it lacks, and one reusing a spent challenge is refused at ${ONCE_POINTER}; both stay open`, async () => {
    const h = await hostNobodySitsAt({ questions });
    expect(await signedUnsignedReusedProblems(h)).toEqual([]);
  }, 300_000);

  it(`AC1 ${AC1} (planted hub ${PLANT_ANSWER_ON_TOKEN}) a hub that counts an unsigned answer from the CLI fails the same check, naming the unsigned answer`, async () => {
    const h = await hostNobodySitsAt({ questions, plant: PLANT_ANSWER_ON_TOKEN });
    const problems = await signedUnsignedReusedProblems(h);
    expect(problems.some((p) => p.includes('unsigned answer counted')), `the check must fail on DEEP_HUB_PLANT=${PLANT_ANSWER_ON_TOKEN}: ${JSON.stringify(problems)}`).toBe(true);
  }, 300_000);
});
