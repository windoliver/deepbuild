import { afterAll, describe, expect, it } from 'vitest';
import { asksMarked, blockIfNoSubscriptionRoute, cleanup, deliveryWith, hubWith, mark, markersOf, pairToken, plantedKey, receiver, sharedSecret, shown, Stream, subscribe, subscribed, SURFACE } from './helpers.ts';

afterAll(cleanup, 60_000);

const kinds = [SURFACE.kinds.askOpened];
const withKey = (key: string) => (n: number): string => `Ship the cart with ${key} pasted in the deploy step ${mark(n)}?`;

describe('#4028.54fcd86e an event holding a planted test API secret is scrubbed before it leaves over SSE or a webhook', () => {
  it('#4028.54fcd86e the SSE stream delivers the ask that holds a planted github-pat key without the key', async () => {
    const key = plantedKey();
    const st = await hubWith(asksMarked(7, 7, { start: true, text: withKey(key) }));
    const t = await pairToken(st.gw, 'read_only');
    const s = await Stream.open(st, t, 0, kinds);
    if (!s.ok) throw Error(`BLOCKED: the gateway serves no SSE stream at GET ${SURFACE.streamPath}: ${s.shown()}`);
    await s.until((f) => markersOf(f).includes(7), 15_000, 60_000);
    s.close();
    expect(markersOf(s.frames), 'the ask holding the key must still be delivered').toContain(7);
    expect(s.raw.includes(key.slice(4)), 'the planted key left the host over SSE').toBe(false);
  }, 300_000);

  it('#4028.54fcd86e a webhook delivers the ask that holds a planted github-pat key without the key', async () => {
    const key = plantedKey();
    const r = await receiver();
    const st = await hubWith(asksMarked(7, 7, { start: true, text: withKey(key) }), { targets: [r.url] });
    const t = await pairToken(st.gw, 'propose');
    const sub = await subscribe(st, t, { kinds, afterSeq: 0, target: r.url, leaseS: 600, secret: sharedSecret() });
    blockIfNoSubscriptionRoute(sub);
    expect(subscribed(sub), `a subscription to the loopback receiver must be accepted: ${shown(sub)}`).toBe(true);
    expect(await deliveryWith(r, mark(7), 30_000), 'the ask holding the key must still be delivered').toBeDefined();
    const leaked = r.deliveries.filter((d) => `${JSON.stringify(d.headers)}${d.body}`.includes(key.slice(4)));
    expect(leaked.length, 'the planted key left the host over a webhook').toBe(0);
  }, 300_000);
});
