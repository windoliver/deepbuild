import { afterEach, describe, expect, it } from 'vitest';
import { CLAUDE, call, cleanup, openWorld, taken } from '../1725/helpers.ts';
import { evidenceRoot } from '../806/helpers.ts';
import { paletteAssetOf } from '../2376/helpers.ts';
import { CELL, HEART, HEART_LEGEND, OFF_COLOR, OFF_FRAME, OFF_PIXEL, PALETTE, READ_LEGEND, WALK, WALK_LEGEND, rowsInReadLegend, stripPng } from './fixtures.ts';
import { AC, TIMEOUT, answered, canvasCore, framesOf, putEvidence, readsOnCore, runRows, sha256, show, useTemp, type Json } from './helpers.ts';

const temp = useTemp();
afterEach(cleanup, 60_000);

const HEART_JOB = { palette: PALETTE, cell: CELL, legend: HEART_LEGEND, frames: [HEART] };
const WALK_JOB = { palette: PALETTE, cell: CELL, legend: WALK_LEGEND, frames: WALK };
const OFF_STRIP = stripPng(WALK, WALK_LEGEND, { frame: OFF_FRAME, pixel: OFF_PIXEL, color: OFF_COLOR });

function writtenBack(read: Json, what: string): string {
  const [frame] = framesOf(runRows({ palette: PALETTE, cell: read['cell'], legend: read['legend'], frames: [read['rows']] }), 1, `${what} written back with the returned legend`);
  return sha256(frame!);
}

describe(`${AC[3]} a pixel asset read back as rows`, () => {
  it(`${AC[3]} deep_query what: pixels on the heart returns its 16 rows in the fixed legend, which written back through sprite.rows give the heart's hash, and each frame of the 4-frame walk does the same`, async () => {
    const bin = await canvasCore();
    const ev = temp();
    const [heart] = framesOf(runRows(HEART_JOB), 1, 'the heart');
    const walk = framesOf(runRows(WALK_JOB), WALK.length, 'the walk');
    const assets = [heart!, ...walk];
    const reads = readsOnCore(bin, ev, assets.map((bytes) => ({ of: putEvidence(ev, bytes), frame: 0, palette: PALETTE })));
    const named = (k: number): string => (k ? `the walk's frame.${k - 1}` : 'the heart');
    const read = reads.map((r, k) => answered(r, named(k)));
    expect([read[0]!['cell'], read[0]!['legend']], 'the heart reads as a 16 × 16 cell in the fixed legend').toEqual([CELL, READ_LEGEND]);
    expect(read[0]!['rows'], "the heart's rows, each character its palette index in the fixed legend").toEqual(rowsInReadLegend(HEART, HEART_LEGEND));
    expect(read.map((r, k) => writtenBack(r, named(k))), 'each read written back gives the asset it was read from').toEqual(assets.map((b) => sha256(b)));
  }, TIMEOUT);

  it(`${AC[3]} on a frame holding one pixel a single code off the palette the read is refused with pixel.off_palette naming that pixel, (${OFF_PIXEL.join(', ')})`, async () => {
    const ev = temp();
    const [reply] = readsOnCore(await canvasCore(), ev, [{ of: putEvidence(ev, OFF_STRIP), frame: OFF_FRAME, palette: PALETTE }]);
    expect([reply!['code'], reply!['pixel']], `refused with pixel.off_palette naming the pixel: ${show(reply)}`).toEqual(['pixel.off_palette', OFF_PIXEL]);
    expect(reply!['rows'], 'the refusal prints no rows').toBeUndefined();
  }, TIMEOUT);

  it(`${AC[3]} planted pixels_nearest_color returns rows for the frame with a pixel off the palette where the read must refuse with pixel.off_palette`, async () => {
    const ev = temp();
    const [reply] = readsOnCore(await canvasCore(), ev, [{ of: putEvidence(ev, OFF_STRIP), frame: OFF_FRAME, palette: PALETTE }], 'pixels_nearest_color');
    answered(reply!, `the frame with a pixel off the palette, read by the planted pixels_nearest_color`);
  }, TIMEOUT);

  it(`${AC[3]} through the hub's deep_query, an agent's session reads the heart by its hash with the palette asset by its hash, and its rows written back give the heart's hash`, async () => {
    const [heart] = framesOf(runRows(HEART_JOB), 1, 'the heart');
    const w = await openWorld();
    const store = evidenceRoot(w.home);
    const of = putEvidence(store, heart!);
    const palette = putEvidence(store, paletteAssetOf(PALETTE));
    const read = taken(await call(w, CLAUDE, 'deep_query', { doc: null, what: 'pixels', of, frame: 0, palette, against: null }), 'deep_query what: pixels on the heart');
    answered(read, 'the heart through the hub');
    expect(read['rows'], "the heart's rows in the fixed legend").toEqual(rowsInReadLegend(HEART, HEART_LEGEND));
    expect(writtenBack(read, 'the heart read through the hub'), "the rows written back give the heart's hash").toBe(sha256(heart!));
  }, TIMEOUT);
});
