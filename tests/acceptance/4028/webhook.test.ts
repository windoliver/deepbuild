import { afterAll, describe, expect, it } from 'vitest';
import { asksMarked, blockIfNoSubscriptionRoute, cleanup, deliveryWith, hubWith, mark, pairToken, propose, receiver, refusedWith, sharedSecret, shown, signedWith, sleep, subscribe, subscribed, SURFACE } from './helpers.ts';

afterAll(cleanup, 60_000);

const kinds = [SURFACE.kinds.askOpened];

describe('#4028.e1cba00f a webhook subscription signs every delivery, lapses at lease_s, and refuses metadata targets and leases over 3600 s', () => {
  it('#4028.e1cba00f every delivery carries an HMAC-SHA256 of its body under the shared secret', async () => {
    const r = await receiver();
    const st = await hubWith(asksMarked(1, 3, { start: true }), { targets: [r.url] });
    const t = await pairToken(st.gw, 'propose');
    const secret = sharedSecret();
    const sub = await subscribe(st, t, { kinds, afterSeq: 0, target: r.url, leaseS: 600, secret });
    blockIfNoSubscriptionRoute(sub);
    expect(subscribed(sub), `a subscription to the loopback receiver must be accepted: ${shown(sub)}`).toBe(true);
    expect(await deliveryWith(r, mark(3), 30_000), 'the seeded asks after after_seq 0 must reach the receiver').toBeDefined();
    const unsigned = r.deliveries.filter((d) => !signedWith(d, secret));
    expect(unsigned.map((d) => `${String(d.headers[SURFACE.signatureHeader])} ${d.body.slice(0, 200)}`), 'every delivery must be signed with HMAC-SHA256 of its body under the shared secret').toEqual([]);
  }, 300_000);

  it('#4028.e1cba00f a subscription delivers a live event within its lease and nothing after lease_s has passed', async () => {
    const r = await receiver();
    const st = await hubWith(asksMarked(1, 1, { start: true }), { targets: [r.url] });
    const t = await pairToken(st.gw, 'propose');
    const secret = sharedSecret();
    const leaseS = 15;
    const sub = await subscribe(st, t, { kinds, afterSeq: 0, target: r.url, leaseS, secret });
    const subscribedAt = Date.now();
    blockIfNoSubscriptionRoute(sub);
    expect(subscribed(sub), `a ${leaseS} s subscription must be accepted: ${shown(sub)}`).toBe(true);
    await propose(st, t, `Hold the unit lane on claims ${mark(901)}.`);
    expect(await deliveryWith(r, mark(901), subscribedAt + 12_000 - Date.now()), 'an ask opened within the lease must be delivered within it').toBeDefined();
    await sleep(subscribedAt + leaseS * 1000 + 3000 - Date.now());
    await propose(st, t, `Hold the lint lane on claims ${mark(902)}.`);
    expect(await deliveryWith(r, mark(902), 8000), 'an ask opened after lease_s must not be delivered').toBeUndefined();
    expect(r.deliveries.every((d) => signedWith(d, secret)), 'every delivery must be signed').toBe(true);
  }, 300_000);

  it('#4028.e1cba00f a metadata-IP target is refused with webhook.ssrf_refused and lease_s 3601 with webhook.lease_over_cap, while lease_s 3600 to the receiver is accepted', async () => {
    const r = await receiver();
    const st = await hubWith(asksMarked(1, 1, { start: true }), { targets: [r.url, SURFACE.metadataAllowEntry] });
    const t = await pairToken(st.gw, 'propose');
    const secret = sharedSecret();
    const atCap = await subscribe(st, t, { kinds, afterSeq: 0, target: r.url, leaseS: 3600, secret });
    blockIfNoSubscriptionRoute(atCap);
    expect(subscribed(atCap), `lease_s 3600 to the loopback receiver must be accepted: ${shown(atCap)}`).toBe(true);
    const metadata = await subscribe(st, t, { kinds, afterSeq: 0, target: SURFACE.metadataTarget, leaseS: 60, secret });
    expect(refusedWith(metadata, 'webhook.ssrf_refused'), `${SURFACE.metadataTarget} must be refused with webhook.ssrf_refused: ${shown(metadata)}`).toBe(true);
    const over = await subscribe(st, t, { kinds, afterSeq: 0, target: r.url, leaseS: 3601, secret });
    expect(refusedWith(over, 'webhook.lease_over_cap'), `lease_s 3601 must be refused with webhook.lease_over_cap: ${shown(over)}`).toBe(true);
  }, 300_000);
});
