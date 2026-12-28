import { beforeAll, describe, expect, it } from 'vitest';
import { refusal, stored } from '../1731/helpers.ts';
import { filesHolding, sha256 } from '../1820/pack.ts';
import { scopedWorld, type Scoped } from '../1820/scope/world.ts';
import { askLines, fetchAfterYes, listedAsset, markRecord, rangeStart, requestsTo, servePack, type Mark, type Served } from './helpers.ts';

const SIZE = 204_800;
const CUT = 81_920;
const SPLICE = 'PLANTED-SPLICE-1820';
const TAPES: Served = { pack: 'acme/tapes', version: '1.0.0', asset: listedAsset('tapes/cut.bin', SIZE), route: { truncateFirstAt: CUT } };
const REELS: Served = { pack: 'acme/reels', version: '1.0.0', asset: listedAsset('reels/spliced.bin', SIZE), route: { truncateFirstAt: CUT, range: 'corrupt' } };

let w: Scoped;

beforeAll(async () => {
  w = await scopedWorld();
  for (const p of [TAPES, REELS]) await servePack(w, p);
}, 600_000);

function resumedAtCut(p: Served, mark: Mark): void {
  const starts = requestsTo(w, mark, p).map(rangeStart);
  expect({ first: starts[0], resumed: starts[1], restarted: starts.slice(1).some((s) => s < CUT) }, `${p.asset.path}, cut after ${CUT} of ${SIZE} bytes, was asked from these offsets: ${JSON.stringify(starts)}`)
    .toEqual({ first: 0, resumed: CUT, restarted: false });
}

describe('#1820 (supplement) resume and the whole-file check', () => {
  it('a download cut midway resumes from the offset, lands by its sha256, and one ask covers it', async () => {
    const { path, listed } = TAPES.asset;
    const mark = await markRecord(w, `the fetch of ${path}`);
    const { outcome, raised } = await fetchAfterYes(w, TAPES, mark);

    resumedAtCut(TAPES, mark);
    expect(outcome.value.status, `${path} after its cut: ${outcome.text.slice(0, 800)}`).toBe('fetched');
    expect(outcome.value.asset?.sha256, `${path}'s hash as fetched`).toBe(sha256(listed));
    expect(await stored(w, sha256(listed)), `the store's entry for ${path} under ${sha256(listed)}`).toBeDefined();
    expect(raised.map((a) => a.kind), `the asks naming ${TAPES.pack} across the cut: ${askLines(raised)}`).toEqual(['authority']);
  }, 600_000);

  it('a resumed download whose rest does not match is refused as a whole, naming the asset, and kept nowhere', async () => {
    const { path, listed } = REELS.asset;
    const spliced = Buffer.concat([listed.subarray(0, CUT), Buffer.from(SPLICE), listed.subarray(CUT + SPLICE.length)]);
    const mark = await markRecord(w, `the fetch of ${path}`);
    const { outcome } = await fetchAfterYes(w, REELS, mark);

    resumedAtCut(REELS, mark);
    const words = refusal(outcome);
    expect(words, `${path}, whose rest after ${CUT} bytes doesn't match its listed sha256, was not refused: ${outcome.text.slice(0, 800)}`).toBeDefined();
    expect(words, `the refusal of ${path} doesn't name the asset`).toContain(path);
    expect({
      prefix: filesHolding(w.home, listed.subarray(0, 64)),
      rest: filesHolding(w.home, spliced.subarray(CUT, CUT + 64)),
      stored: (await stored(w, sha256(spliced))) !== undefined,
    }, `${path}'s first ${CUT} bytes or its spliced rest are kept after its refusal`).toEqual({ prefix: [], rest: [], stored: false });
  }, 600_000);
});
