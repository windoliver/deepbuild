import { describe, expect, it } from 'vitest';
import { at, clock, installAndLoad, memoryStore, openHost, openWorld, startHub, stopHub, YOU, type HostSeams } from '../365/helpers.ts';
import { announce, heraldPackage, HERALD_ID, NEWS, openHostWithHeraldReleased } from './helpers.ts';

const AC = '#4467.9651cbf9';

describe(`${AC} Two concurrent deep.notices.send calls with identical (subscription, key) emit 1 notice and survive restart without resetting rate caps`, () => {
  it(`${AC} two concurrent deep.notices.send calls for the same subscription and key record exactly 1 notice.sent and both get its handle`, async () => {
    const w = await openWorld(clock(at('2026-12-02T10:00')));
    const from = await heraldPackage();
    const h = await openHostWithHeraldReleased(w, from);
    expect((await installAndLoad(h, from, undefined)).id).toBe(HERALD_ID);
    expect((await h.loaded()).find((p) => p.id === HERALD_ID)?.place, 'the herald runs in the hub, so its two calls reach the host together').toBe('hub');
    await h.subscribeNotice(YOU, NEWS, 'world');
    const results = await announce(h, 'world', ['launch', 'launch'], true, 'req-concurrent').finally(() => h.close());
    const sent = await w.events('notice.sent');
    expect(results.every((r) => r.sent !== undefined), `both calls answered with a notice: ${JSON.stringify(results)}`).toBe(true);
    expect(sent.length, `notice.sent events for (world, launch): ${JSON.stringify(sent.map((e) => e.data))}`).toBe(1);
    expect(results[0]!.sent, 'both calls name the one notice').toBe(results[1]!.sent);
  }, 120_000);

  it(`${AC} after 10 notices in a minute the hub restarts on the same record and an 11th notice in that minute is still refused at the limit`, async () => {
    const c = clock(at('2026-12-02T10:00'));
    const seams: HostSeams = { secrets: memoryStore(), http: async () => { throw Error('no outside call in this test'); } };
    const w = await openWorld(c);
    const h = await openHost(w, seams);
    await installAndLoad(h, await heraldPackage(), undefined);
    await h.subscribeNotice(YOU, NEWS, 'world');
    const keys = Array.from({ length: 10 }, (_, i) => `item-${i}`);
    const first = await announce(h, 'world', keys, false, 'req-ten');
    expect(first.filter((r) => r.sent !== undefined).length, `the first 10 notices of the minute go out: ${JSON.stringify(first)}`).toBe(10);
    await stopHub(h, w);
    const again = await startHub(w, seams);
    expect((await again.h.loaded()).map((p) => p.id)).toContain(HERALD_ID);
    const [eleventh] = await announce(again.h, 'world', ['item-10'], false, 'req-eleventh');
    expect(eleventh?.refused ?? `sent as ${eleventh?.sent}`, 'the 11th notice in the same minute, after the restart').toMatch(/limit/);
    expect((await again.w.events('notice.sent')).length, 'notices recorded in the minute').toBe(10);
  }, 180_000);
});
