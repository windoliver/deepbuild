import { beforeAll, describe, expect, it } from 'vitest';
import { stored } from '../1731/helpers.ts';
import { asks, asksSince, at, BLUE_TILE, drawn, exportStill, MOVED, NEVER, OFFLINE_PACK, paintsWorld, picture, RED_TILE, sha, UNFETCHED, V1, V2, v1Url, type Scoped } from './world.ts';

let w: Scoped;
beforeAll(async () => { w = await paintsWorld(); }, 600_000);

const red = sha(RED_TILE.body);
const blue = sha(BLUE_TILE.body);

describe('#1820 scope: a document names pack@version, so a re-export uses the same bytes', () => {
  it('each pinned version exports its own bytes: the document naming v1 draws red, the one naming v2 draws blue', async () => {
    const one = await exportStill(w, picture(at(V1), red));
    const two = await exportStill(w, picture(at(V2), blue));
    expect(one.code, `the export of the document naming ${at(V1)}: ${one.said}`).toBe(0);
    expect(two.code, `the export of the document naming ${at(V2)}: ${two.said}`).toBe(0);
    expect(drawn(one), `the document naming ${at(V1)} drew another version's bytes`).toBe('red');
    expect(drawn(two), `the document naming ${at(V2)} drew another version's bytes`).toBe('blue');
  }, 600_000);

  it('after v2 exists and the upstream changed and the network is gone, v1 re-exports the same bytes twice: no request, no ask', async () => {
    const before = await exportStill(w, picture(at(V1), red));
    expect(drawn(before), `the export of ${at(V1)} with the network up: ${before.said}`).toBe('red');
    const mark = w.srv.log.length;
    const asked = (await asks(w)).length;
    w.srv.routes.set(v1Url(), { body: MOVED });
    await w.srv.close();
    const again = [await exportStill(w, picture(at(V1), red)), await exportStill(w, picture(at(V1), red))];
    for (const [n, r] of again.entries()) {
      expect(r.code, `re-export ${n + 1} of ${at(V1)} with the network gone: ${r.said}`).toBe(0);
      expect(r.png?.equals(before.png!), `re-export ${n + 1} of ${at(V1)} wrote other bytes than the export before the network went: ${drawn(r)}`).toBe(true);
    }
    expect(w.srv.since(mark), `a re-export of ${at(V1)} went to the network`).toEqual([]);
    expect(await asksSince(w, asked), `a re-export of ${at(V1)} raised an ask`).toEqual([]);
  }, 600_000);

  it('a document naming a pack version that is not installed is refused with no PNG, naming the pack, and no other version stands in', async () => {
    const r = await exportStill(w, picture(at(NEVER), blue));
    expect(r.code, `the export of a document naming ${at(NEVER)}, never installed, drew ${drawn(r)}: ${r.said}`).not.toBe(0);
    expect(r.png, `the export of a document naming ${at(NEVER)} wrote a PNG that drew ${drawn(r)}`).toBeUndefined();
    expect(r.said, `the refusal does not name ${at(NEVER)}`).toContain(at(NEVER));
  }, 600_000);
});

describe('#1820.09114f60 AC4: offline, a document that uses an unfetched asset is BLOCKED with one unblock ask, never PASS', () => {
  it('two exports are each BLOCKED with no PNG; together they raised exactly one unblock ask and no authority ask, and nothing was fetched', async () => {
    await w.srv.close();
    const asked = (await asks(w)).length;
    const document = picture(at(V1, OFFLINE_PACK), sha(UNFETCHED.body));
    const runs = [await exportStill(w, document), await exportStill(w, document)];
    for (const [n, r] of runs.entries()) {
      expect(r.code, `export ${n + 1} of an unfetched asset offline: ${r.said}`).not.toBe(0);
      expect(r.said, `export ${n + 1} of an unfetched asset offline does not say BLOCKED`).toMatch(/\bBLOCKED\b/);
      expect(r.png, `export ${n + 1} of an unfetched asset offline wrote a PNG that drew ${drawn(r)}`).toBeUndefined();
    }
    const raised = await asksSince(w, asked);
    expect(raised.filter((a) => a.kind === 'unblock').length, `two offline exports raised these asks: ${JSON.stringify(raised)}`).toBe(1);
    expect(raised.filter((a) => a.kind === 'authority'), 'an offline export raised an authority ask').toEqual([]);
    expect(await stored(w, sha(UNFETCHED.body)), `${UNFETCHED.path} of ${at(V1, OFFLINE_PACK)} was fetched offline`).toBeUndefined();
  }, 600_000);
});
