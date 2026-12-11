import { describe, expect, it } from 'vitest';
import {
  answerOnTrustedPath, installPlainly, MAIL, sendSummary, stocksPackage, stocksWorldWithSendRule, waitForAsksNamingMailHost, type World,
} from './helpers.ts';

async function firstAskAnswered(w: World, decision: 'allow' | 'deny'): Promise<string> {
  const first = sendSummary(w, 'stocks-summary-2026-12-10');
  const raised = await waitForAsksNamingMailHost(w, 1);
  const firstOutcome = await first;
  expect(raised.length, `asks naming ${MAIL} after the first copy's first send_summary (it answered ${JSON.stringify(firstOutcome)})`).toBe(1);
  await answerOnTrustedPath(w, raised[0]!.ask, decision);
  return raised[0]!.ask;
}

describe('AC3 #5323.b5a05f06 A changed copy of the package (a new digest) asks again', () => {
  it('AC3 after your no for the first copy, a changed copy of stocks with a new digest raises a new ask naming api.mail.example on its first send_summary', async () => {
    const { w, p } = await stocksWorldWithSendRule();
    const firstAsk = await firstAskAnswered(w, 'deny');
    const changed = await installPlainly(w, await stocksPackage(2));
    expect(changed.digest, 'the changed copy has a new digest').not.toBe(p.digest);
    const outcome = await sendSummary(w, 'stocks-summary-2026-12-11');
    const asks = await waitForAsksNamingMailHost(w, 2);
    expect(asks.map((a) => a.ask).filter((a) => a !== firstAsk).length, `new asks naming ${MAIL} after the changed copy's first send_summary (it answered ${JSON.stringify(outcome)})`).toBe(1);
    expect(w.mail.seen, 'requests at the provider').toEqual([]);
  }, 180_000);

  it('AC3 after your yes for the first copy, a changed copy of stocks with a new digest asks again before its send_summary reaches the provider', async () => {
    const { w, p } = await stocksWorldWithSendRule();
    const firstAsk = await firstAskAnswered(w, 'allow');
    expect((await sendSummary(w, 'stocks-summary-2026-12-10')).status, 'the first copy\'s send after your yes').toBe('done');
    const changed = await installPlainly(w, await stocksPackage(2));
    expect(changed.digest, 'the changed copy has a new digest').not.toBe(p.digest);
    const outcome = await sendSummary(w, 'stocks-summary-2026-12-11');
    const asks = await waitForAsksNamingMailHost(w, 2);
    expect(asks.map((a) => a.ask).filter((a) => a !== firstAsk).length, `new asks naming ${MAIL} after the changed copy's first send_summary (it answered ${JSON.stringify(outcome)})`).toBe(1);
    expect(w.mail.seen.length, 'requests at the provider: only the first copy\'s send').toBe(1);
  }, 180_000);
});
