import { beforeAll, describe, expect, it } from 'vitest';
import { refusal, stored } from '../1731/helpers.ts';
import { judgeNotKept, sha256 } from '../1820/pack.ts';
import { scopedWorld, type Scoped } from '../1820/scope/world.ts';
import { fetchAfterYes, markRecord, mismatchedAsset, requestsTo, servePack, type Served } from './helpers.ts';

const TAKES: Served = { pack: 'acme/takes', version: '1.0.0', asset: mismatchedAsset('takes/bad-take.wav', 3000) };

let w: Scoped;

beforeAll(async () => {
  w = await scopedWorld();
  await servePack(w, TAKES);
}, 600_000);

describe("#1820.34edde87 A pack asset fetched on first use, after its one ask, lands in the store by its sha256, and a second use fetches nothing; a fetched file whose bytes don't match its listed sha256 is refused and removed, naming the asset, and a planted fetch that keeps it fails", () => {
  it("refuses a file whose bytes don't match its listed sha256, removes it, and names the asset", async () => {
    const { path, served } = TAKES.asset;
    const mark = await markRecord(w, `the fetch of ${path}`);
    const { outcome } = await fetchAfterYes(w, TAKES, mark);

    const read = requestsTo(w, mark, TAKES);
    expect(read.length, `${path} of ${TAKES.pack} was never read from its url, so no fetched file was judged: ${outcome.text.slice(0, 600)}`).toBeGreaterThan(0);
    const words = refusal(outcome);
    expect(words, `${path}, served with bytes other than its listed sha256 ${sha256(TAKES.asset.listed)}, was not refused: ${outcome.text.slice(0, 800)}`).toBeDefined();
    expect(words, `the refusal of ${path} doesn't name the asset`).toContain(path);
    expect(judgeNotKept(w.home, served, (await stored(w, sha256(served))) !== undefined, path)).toEqual([]);
  }, 600_000);
});
