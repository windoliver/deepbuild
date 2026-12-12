import { describe, expect, it } from 'vitest';
import { answerOnTrustedPath, asksNamingMailHost, MAIL, sendSummary, sleep, stocksWorldWithSendRule, waitForAsksNamingMailHost } from './helpers.ts';

describe('AC2 #5323.91920e2e A no is asked once: a second refused send to the same host raises no new ask, and the provider gets no request', () => {
  it('AC2 after your no to the ask for api.mail.example, a second send_summary is refused with no new ask and the provider gets no request', async () => {
    const { w } = await stocksWorldWithSendRule();
    const first = sendSummary(w, 'stocks-summary-2026-12-10');
    const raised = await waitForAsksNamingMailHost(w, 1);
    const firstOutcome = await first;
    expect(raised.length, `asks naming ${MAIL} after the first send_summary (it answered ${JSON.stringify(firstOutcome)})`).toBe(1);
    await answerOnTrustedPath(w, raised[0]!.ask, 'deny');
    const second = await sendSummary(w, 'stocks-summary-2026-12-11');
    await sleep(2_000);
    expect(second.status, `the second send_summary after your no: ${JSON.stringify(second)}`).toBe('refused');
    expect((await asksNamingMailHost(w)).map((a) => a.ask), `asks naming ${MAIL} after the second refused send`).toEqual([raised[0]!.ask]);
    expect(w.mail.seen, 'requests at the provider').toEqual([]);
  }, 180_000);
});
