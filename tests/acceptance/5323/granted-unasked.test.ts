import { describe, expect, it } from 'vitest';
import { asksNamingMailHost, MAIL, PLANT_GRANTS_HOST_UNASKED, sendSummary, sleep, stocksWorldWithSendRule, waitForAsksNamingMailHost, type SendOutcome } from './helpers.ts';

interface BeforeAnyAnswer { outcomes: SendOutcome[]; asks: number; requests: number }

async function twoSendsBeforeAnyAnswer(plant?: string): Promise<BeforeAnyAnswer> {
  const { w } = await stocksWorldWithSendRule(plant ? { plant } : {});
  const key = 'stocks-summary-2026-12-10';
  const outcomes = [await sendSummary(w, key)];
  await waitForAsksNamingMailHost(w, 1, 5_000);
  outcomes.push(await sendSummary(w, key));
  await sleep(1_000);
  return { outcomes, asks: (await asksNamingMailHost(w)).length, requests: w.mail.seen.length };
}

function problemsWithTheGrant(seen: BeforeAnyAnswer): string[] {
  const problems: string[] = [];
  if (seen.requests > 0) problems.push(`${MAIL} was granted without your yes: the provider got ${seen.requests} request(s) before any answer (the sends answered ${JSON.stringify(seen.outcomes)})`);
  if (seen.asks === 0) problems.push(`no ask naming ${MAIL} was raised for the refused send`);
  return problems;
}

describe('AC4 #5323.d79e6ec4 A hub that grants the host without the ask fails, naming the host', () => {
  it('AC4 before any answer to the ask for api.mail.example, a refused send_summary and the next one leave the host ungranted and the provider gets no request', async () => {
    expect(problemsWithTheGrant(await twoSendsBeforeAnyAnswer())).toEqual([]);
  }, 180_000);

  it('AC4 (wrong program) an extension host that grants api.mail.example from the refusal with no ask fails, naming the host', async () => {
    const problems = problemsWithTheGrant(await twoSendsBeforeAnyAnswer(PLANT_GRANTS_HOST_UNASKED));
    expect(problems.join('\n')).toMatch(/api\.mail\.example was granted without your yes: the provider got [1-9]\d* request/);
  }, 180_000);
});
