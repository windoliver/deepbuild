import { beforeAll, describe, expect, it } from 'vitest';
import { accepted, asks, at, blockedWord, boundTo, check, fetchAfterOneYes, job, keptBytes, MOVED, NEVER, ONE, PACK, PATH, sha, TWO, twoVersionWorld, V1, V2, type Scoped } from './world.ts';

let w: Scoped;
beforeAll(async () => { w = await twoVersionWorld(); }, 600_000);

const one = sha(ONE.body);
const two = sha(TWO.body);

describe('#1820 scope 4 (supplement to #1820.34edde87 and #1820.09114f60): a document names pack@version, so a re-export uses the same bytes', () => {
  it('two versions list one path with different bytes: each fetch lands by its own sha256, and a document is bound to the version it names', async () => {
    expect(one).not.toBe(two);
    for (const [version, hash] of [[V1, one], [V2, two]] as const) {
      const f = await fetchAfterOneYes(w, version);
      expect(f.held.value.status, `the first fetch of ${at(version)} ${PATH} was not held on an ask: ${f.held.text.slice(0, 400)}`).toBe('held');
      expect(f.asked, `the first fetch of ${at(version)} raised ${f.asked} asks, not one`).toBe(1);
      expect(f.done.value.status, f.done.text.slice(0, 400)).toBe('fetched');
      expect(f.done.value.asset?.sha256, `${at(version)} ${PATH} landed under another hash: ${f.done.text.slice(0, 400)}`).toBe(hash);
      const kept = await keptBytes(w, hash);
      expect(kept.entry, `the store holds no ${hash} for ${at(version)}`).toBeDefined();
      expect(kept.hashed, `the store's file for ${hash} (${at(version)}) holds other bytes or none`).toBe(hash);
    }

    const own = await check(w, V1, one);
    expect(accepted(own), `a document naming ${at(V1)} and its own asset was not accepted: ${own.said}`).toBe(true);
    expect(boundTo(own, one), `the asset the check used is not ${at(V1)}'s: ${own.said}`).toEqual([at(V1)]);

    const crossed = await check(w, V1, two);
    expect(accepted(crossed), `a document naming ${at(V1)} was accepted with ${at(V2)}'s bytes: ${crossed.said}`).toBe(false);
    expect(boundTo(crossed, two), `${at(V2)}'s bytes were used as ${at(V1)}'s asset: ${crossed.said}`).toEqual([]);

    const absent = await check(w, NEVER, one);
    expect(accepted(absent), `a document naming ${at(NEVER)}, never installed, was accepted: ${absent.said}`).toBe(false);
    expect(absent.assets, `another version stood in for ${at(NEVER)}: ${absent.said}`).toEqual([]);
  }, 600_000);

  it('a re-export with the network gone, and the upstream bytes changed, uses the same bytes: no request, no ask, no BLOCKED', async () => {
    w.srv.routes.set(`/${at(V1)}/${PATH}`, { body: MOVED });
    const mark = w.srv.log.length;
    const asked = (await asks(w)).length;
    await w.srv.close();

    const first = await check(w, V1, one);
    const second = await check(w, V1, one);
    for (const [n, r] of [['first', first], ['second', second]] as const) {
      expect(blockedWord(r), `the ${n} re-export of ${at(V1)} with the network gone was BLOCKED: ${r.said}`).toBe(false);
      expect(accepted(r), `the ${n} re-export of ${at(V1)} with the network gone was not accepted: ${r.said}`).toBe(true);
      expect(boundTo(r, one), `the ${n} re-export of ${at(V1)} did not use ${at(V1)}'s bytes: ${r.said}`).toEqual([at(V1)]);
    }
    expect(second.assets, 'the two re-exports list other assets').toEqual(first.assets);

    const again = await job(w, { op: 'fetch', pack: at(V1), asset: PATH });
    expect(again.value.status, `a use of ${at(V1)} ${PATH} after the network went: ${again.text.slice(0, 400)}`).toBe('fetched');
    expect(again.value.asset?.sha256, `${at(V1)} ${PATH} now names other bytes: ${again.text.slice(0, 400)}`).toBe(one);
    expect((await keptBytes(w, one)).hashed, `the store's file for ${at(V1)}'s asset no longer holds its bytes`).toBe(one);
    expect(sha(MOVED)).not.toBe(one);

    expect(w.srv.since(mark), `a re-export of ${PACK} went to the network`).toEqual([]);
    const raised = (await asks(w)).slice(asked);
    expect(raised.map((a) => `${a.kind}: ${a.text.slice(0, 200)}`), 'a re-export of a fetched asset asked').toEqual([]);
  }, 600_000);
});
