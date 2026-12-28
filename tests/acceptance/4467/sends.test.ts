import { describe, expect, it } from 'vitest';
import {
  at, authorityAsks, approve, BRIEF_ID, briefPackage, clock, grantFor, installAndLoad, json, MAIL, ME, memoryStore, MINUTE, openHost, openWorld, provider,
  routedClient, sleep, tempDir, waitUntil, YOU, type HostSeams,
} from '../365/helpers.ts';
import { openHostReleasing } from './helpers.ts';

const AC = '#4467.1444b4e6';

async function relaySendAwaitingItsAskInTrustedProject() {
  const c = clock(at('2026-12-02T09:55'));
  const mail = await provider(c, (req) => (req.url.startsWith('/send') ? json({ id: 'm' }) : { status: 404 }));
  const routed = routedClient({ [MAIL]: mail });
  const seams: HostSeams = { secrets: memoryStore(), http: routed.client };
  const w = await openWorld(c);
  const h = await openHost(w, seams);
  const folder = tempDir('project');
  await w.trust.answer(YOU, folder, true);
  const from = await briefPackage({ schedules: [{ name: 'relay', every: 5 * MINUTE }], to: [ME], key: 'run' });
  const p = await h.install({ from, builtBy: null, project: folder, grant: grantFor(MAIL) });
  expect((await h.check(p)).passed).toBe(true);
  expect((await h.load(p)).status).toBe('loaded');
  for (let t = at('2026-12-02T09:55'); !(await authorityAsks(w)).length; t += MINUTE) {
    if (t > at('2026-12-02T10:06')) throw Error('the relay send raised no authority ask by 10:06');
    c.set(t);
    await h.tick();
    await sleep(300);
  }
  const [ask] = await authorityAsks(w);
  const outbound = () => routed.asked.filter((r) => new URL(r.url).pathname.startsWith('/send')).length;
  const settled = () => waitUntil(async () => { const row = (await h.sends()).find((s) => s.piece === BRIEF_ID); return row && row.outcome !== 'waiting' ? row : undefined; }, 20_000, 'the send to settle after your yes');
  return { w, h, ask: ask!, folder, outbound, settled };
}

describe(`${AC} Revoking an extension's host grant or uninstalling it while a send awaits an ask causes sendNow() to refuse cleanly with 0 outbound HTTP requests even if the ask is subsequently answered yes`, () => {
  it(`${AC} project trust taken back while the relay's send waits on its ask, then your yes to the ask: 0 requests reach the mail host and the send reads not sent`, async () => {
    const s = await relaySendAwaitingItsAskInTrustedProject();
    expect(s.outbound(), 'requests before the ask is answered').toBe(0);
    await s.w.trust.answer(YOU, s.folder, false);
    await approve(s.w, s.ask);
    const row = await s.settled().catch(() => undefined);
    await sleep(500);
    expect(s.outbound(), `requests to ${MAIL} /send after trust was taken back and the ask answered yes: ${JSON.stringify(row)}`).toBe(0);
    expect(row?.outcome, 'the send\'s outcome').toBe('not sent');
  }, 180_000);

  it(`${AC} the piece uninstalled while its send_digest send waits on its ask, then your yes to the ask: 0 requests reach the mail host and the send reads not sent`, async () => {
    const c = clock(at('2026-12-02T10:00'));
    const mail = await provider(c, (req) => (req.url.startsWith('/send') ? json({ id: 'm' }) : { status: 404 }));
    const routed = routedClient({ [MAIL]: mail });
    const w = await openWorld(c);
    const from = await briefPackage({ schedules: [], to: [ME], key: 'day' });
    const h = await openHostReleasing(w, BRIEF_ID, from, routed.client);
    await installAndLoad(h, from, grantFor(MAIL));
    expect((await h.loaded()).find((p) => p.id === BRIEF_ID)?.place, 'the brief runs in the hub, so removing it ends no process under the send').toBe('hub');
    const key = 'digest-2026-12-02';
    const call = h.callAction({ action: 'ext.brief.send_digest', target: { handle: `ext:${BRIEF_ID}`, version: '1.0.0' }, input: { key, to: ME }, caller: YOU, request: 'req-digest' });
    call.catch(() => undefined);
    const [ask] = await waitUntil(async () => { const a = await authorityAsks(w); return a.length ? a : undefined; }, 8_000, 'the send_digest send\'s authority ask');
    const outbound = () => routed.asked.filter((r) => new URL(r.url).pathname.startsWith('/send')).length;
    expect(outbound(), 'requests before the ask is answered').toBe(0);
    await h.disable(BRIEF_ID);
    await approve(w, ask!);
    const row = await waitUntil(async () => { const r = (await h.sends()).find((s) => s.key === key); return r && r.outcome !== 'waiting' ? r : undefined; }, 15_000, 'the send to settle after your yes').catch(() => undefined);
    await sleep(500);
    expect(outbound(), `requests to ${MAIL} /send after the piece was removed and the ask answered yes: ${JSON.stringify(row)}`).toBe(0);
    expect(row?.outcome, 'the send\'s outcome').toBe('not sent');
  }, 120_000);
});
