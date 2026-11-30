import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { STEM, asSound, makeStems, stemsPiece, stemsSilentTwin } from './fixtures.ts';
import {
  AC, EXPORT_MS, PLAY_MS, REPO, done, exportPiece, inconclusive, keep, load, none, onlyAReading, play, receiptOf, useFileTemp, usePages, useShow,
  type JsonObject,
} from './helpers.ts';
import { isMap, receiptAudioFailures } from './judges.ts';

const show = useShow();
const folder = useFileTemp();
const pages = usePages();
const ESTIMATES = { decode_ms: 5000, memory_over: 0.1 } as const;

interface Reader { startReading(pid: number): { stop(): { total: { footprintBytes: number | null } } } }

async function readyFootprint(out: string, what: string): Promise<{ footprint: number | null; probe: JsonObject }> {
  const { startReading } = await import(join(REPO, 'benchmarks', 'process-reader.mjs')) as Reader;
  const played = pages(await play(out));
  await played.tab.mustBeReady(what);
  const probe = await played.tab.probe(what);
  await played.browser.collect(played.tab);
  const footprint = startReading(played.browser.pid).stop().total.footprintBytes;
  await done(played);
  return { footprint, probe };
}

describe(`${AC[7]} the decode time at load and the player's memory are readings`, () => {
  it(`${AC[7]} the decode time at load and the player's memory over its decoded sound are read and recorded, and count only on a reference Mac at rest`, async () => {
    const evidence = folder();
    const stems = await makeStems(evidence);
    const twin = exportPiece(show(), evidence, stemsSilentTwin(), join(folder(), 'twin'), 'the ten-stem piece with no strip');
    receiptOf(twin, 'the ten-stem piece with no strip');
    const silent = await readyFootprint(twin.out, 'the ten-stem piece with no strip, in headless Chrome');
    const what = 'the ten-stem piece';
    const exported = exportPiece(show(), evidence, stemsPiece(stems), join(folder(), 'bundle'), what);
    const receipt = receiptOf(exported, what);
    none(receiptAudioFailures(receipt.raw, stems.map((stem) => asSound(stem)), what), 'the receipt lists each file with its bytes and decoded bytes, and their sums');
    const decoded = (receipt.raw['audio'] as JsonObject)['decoded_bytes'] as number;
    const sounding = await readyFootprint(exported.out, `${what} in headless Chrome`);
    const loaded = sounding.probe['load'];
    const decodeMs = isMap(loaded) ? loaded['audio_decode_ms'] : undefined;
    expect(typeof decodeMs === 'number' && Number.isFinite(decodeMs) && decodeMs > 0, `${what}: probe().load.audio_decode_ms is the time the player spent decoding its sound while it loaded: ${JSON.stringify(loaded)}`).toBe(true);
    const over = silent.footprint === null || sounding.footprint === null ? null : (sounding.footprint - silent.footprint) / decoded - 1;
    const reading = `${what} at ${load()}: its ${STEM.count} stems (${decoded} decoded bytes) decode at load in ${(decodeMs as number).toFixed(0)} ms (estimate: ${ESTIMATES.decode_ms} ms); `
      + (over === null ? 'the footprint of the browser\'s processes can\'t be read here'
        : `the browser's processes hold ${sounding.footprint} bytes with the piece ready and ${silent.footprint} with the same piece and no strip, ${(100 * over).toFixed(1)}% over its decoded sound (estimate: ${100 * ESTIMATES.memory_over}%)`);
    keep('readings', 'load', { reading, decode_ms: decodeMs as number, footprint_bytes: sounding.footprint, silent_footprint_bytes: silent.footprint, decoded_bytes: decoded, memory_over: over });
    console.log(`${AC[7]} ${reading}`);
    if (over === null) inconclusive(`${reading}: a reading that can't be taken is missing, never 0`);
    const reason = await onlyAReading();
    if (reason) inconclusive(`${reading}; a reading only, never a pass or a fail: ${reason}`);
  }, EXPORT_MS + PLAY_MS);
});
