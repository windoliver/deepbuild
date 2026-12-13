import { describe, expect, it } from 'vitest';
import {
  answerOnTrustedPath, asksNamingMailHost, MAIL, requestsCarrying, sendSummary, STOCKS_ID, STOCKS_VERSION, stocksWorldWithSendRule, waitForAsksNamingMailHost,
} from './helpers.ts';

describe('AC1 #5323.146a1cb5 `stocks` installed with a plain `deep install` raises one ask naming `api.mail.example` on its first `send-summary`; after your yes, the next send goes out once and the provider gets exactly one request', () => {
  it('AC1 the first send_summary of a plainly installed stocks raises one trusted-path ask naming the package, its version and api.mail.example, and after your yes the next send reaches the provider once', async () => {
    const { w } = await stocksWorldWithSendRule();
    const key = 'stocks-summary-2026-12-10';
    const first = sendSummary(w, key);
    const raised = await waitForAsksNamingMailHost(w, 1);
    const firstOutcome = await first;
    expect(raised.length, `asks naming ${MAIL} after the first send_summary (it answered ${JSON.stringify(firstOutcome)})`).toBe(1);
    expect(raised[0]!.trustedPath, `the ask is answered only on the trusted path: ${raised[0]!.text}`).toBe(true);
    for (const name of [STOCKS_ID, STOCKS_VERSION, MAIL]) expect(raised[0]!.text, `the ask names ${name}`).toContain(name);
    expect(firstOutcome.status, 'the first send_summary, refused for its ungranted host').not.toBe('done');
    await answerOnTrustedPath(w, raised[0]!.ask, 'allow');
    const next = await sendSummary(w, key);
    expect(next, 'the next send_summary after your yes').toMatchObject({ status: 'done' });
    expect(requestsCarrying(w.mail, key).length, `requests carrying ${key} at the provider`).toBe(1);
    expect(w.mail.seen.length, 'requests at the provider').toBe(1);
    expect((await asksNamingMailHost(w)).length, `asks naming ${MAIL} after the next send`).toBe(1);
  }, 180_000);
});
