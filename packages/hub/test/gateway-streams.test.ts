import { afterAll, expect, it } from 'vitest';
import { waitFor } from '../../../tests/acceptance/16/helpers.ts';
import { revokeToken } from '../../../tests/acceptance/4027/helpers.ts';
import { asksMarked, cleanup, deliveryWith, hubWith, mark, markersOf, pairToken, receiver, refusedWith, restartWith, sharedSecret, shown, Stream, subscribe, subscribed, SURFACE } from '../../../tests/acceptance/4028/helpers.ts';

afterAll(cleanup, 60_000);

const kinds = [SURFACE.kinds.askOpened];

it('a webhook target off the allowlist, or on a private address while the loopback test switch is on, is refused with webhook.ssrf_refused', async () => {
  const r = await receiver();
  const st = await hubWith(asksMarked(1, 1, { start: true }), { targets: ['http://10.0.0.7/hook'] });
  const t = await pairToken(st.gw, 'read_only');
  const secret = sharedSecret();
  const offList = await subscribe(st, t, { kinds, afterSeq: 0, target: r.url, leaseS: 60, secret });
  expect(refusedWith(offList, 'webhook.ssrf_refused'), shown(offList)).toBe(true);
  const privateTarget = await subscribe(st, t, { kinds, afterSeq: 0, target: 'http://10.0.0.7/hook', leaseS: 60, secret });
  expect(refusedWith(privateTarget, 'webhook.ssrf_refused'), shown(privateTarget)).toBe(true);
  const sibling = await hubWith(asksMarked(1, 1, { start: true }), { targets: [r.url] });
  const t2 = await pairToken(sibling.gw, 'read_only');
  const besideTheEntry = await subscribe(sibling, t2, { kinds, afterSeq: 0, target: `${r.url}-admin`, leaseS: 60, secret });
  expect(refusedWith(besideTheEntry, 'webhook.ssrf_refused'), shown(besideTheEntry)).toBe(true);
  expect(r.deliveries).toEqual([]);
}, 300_000);

it('a webhook subscription outlives a hub restart and delivers what was appended while the hub was down, each once', async () => {
  const r = await receiver();
  const st = await hubWith(asksMarked(1, 2, { start: true }), { targets: [r.url] });
  const t = await pairToken(st.gw, 'read_only');
  const sub = await subscribe(st, t, { kinds, afterSeq: 0, target: r.url, leaseS: 600, secret: sharedSecret() });
  expect(subscribed(sub), shown(sub)).toBe(true);
  expect(await deliveryWith(r, mark(2), 30_000)).toBeDefined();
  await restartWith(st, asksMarked(3, 5));
  expect(await deliveryWith(r, mark(5), 30_000)).toBeDefined();
  const marks = r.deliveries.flatMap((d) => [...d.body.matchAll(/\[m4028:(\d+)\]/g)].map((m) => Number(m[1])));
  expect(marks).toEqual([1, 2, 3, 4, 5]);
}, 300_000);

it('a revoked token\'s open stream ends and a new one is refused with mcp.token_revoked', async () => {
  const st = await hubWith(asksMarked(1, 1, { start: true }));
  const t = await pairToken(st.gw, 'read_only');
  const res = await fetch(`${st.gw.base}${SURFACE.streamPath}?${SURFACE.streamQuery(0, kinds)}`, { headers: { authorization: `Bearer ${t.token}` } });
  expect(res.status).toBe(200);
  const read = res.text();
  await revokeToken(st.gw, t.tokenId);
  expect(await read).toContain(mark(1));
  const again = await Stream.open(st, t, 0, kinds);
  expect(again.status).toBe(401);
  expect(again.raw).toContain('mcp.token_revoked');
}, 300_000);

it('a stream reconnecting with Last-Event-ID resumes after it even when its URL still names an earlier after_seq', async () => {
  const st = await hubWith(asksMarked(1, 3, { start: true }));
  const t = await pairToken(st.gw, 'read_only');
  const first = await Stream.open(st, t, 0, kinds);
  await first.until((f) => markersOf(f).includes(3), 15_000, 60_000);
  first.close();
  const second = first.frames.find((f) => f.data.includes(mark(2)))!;
  const res = await fetch(`${st.gw.base}${SURFACE.streamPath}?${SURFACE.streamQuery(0, kinds)}`, { headers: { authorization: `Bearer ${t.token}`, 'last-event-id': String(second.id) } });
  const reader = res.body!.getReader();
  let text = '';
  while (!text.includes(mark(3))) text += new TextDecoder().decode((await reader.read()).value);
  await reader.cancel();
  expect(text).not.toContain(mark(1));
  expect(text).not.toContain(mark(2));
}, 300_000);

it('a token holds at most four open streams, and one it closes frees its place', async () => {
  const st = await hubWith(asksMarked(1, 1, { start: true }));
  const t = await pairToken(st.gw, 'read_only');
  const open = [];
  for (let i = 0; i < 4; i++) open.push(await Stream.open(st, t, 0, kinds));
  expect(open.map((s) => s.status)).toEqual([200, 200, 200, 200]);
  const fifth = await Stream.open(st, t, 0, kinds);
  expect(fifth.status).toBe(429);
  expect(fifth.raw).toContain('stream.too_many');
  open.shift()!.close();
  const freed = await waitFor(async () => { const s = await Stream.open(st, t, 0, kinds); return s.status === 200 ? s : false; }, 15_000, 'a fifth stream once one of four closed');
  for (const s of [...open, freed]) s.close();
}, 300_000);
