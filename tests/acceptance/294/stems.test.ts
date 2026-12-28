import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { STEM, asSound, makeStems, stemsPiece } from './fixtures.ts';
import {
  AC, EXPORT_MS, PLAY_MS, appMix, bundleFailures, carried, decodeAll, exportPiece, heldByPlayer, inconclusive, keep, keepBundle, needlesOf, none,
  pcmInBundleFailures, play, receiptOf, shared, useFileTemp, usePages, useShow,
} from './helpers.ts';
import {
  ACROSS_ARCHITECTURES_DBFS, RATE, acrossArchitectures, dbfs, measuredMix, pcmFailures, playerFilesFailures, receiptAudioFailures, sampledSpans, sha256,
  workerDecodeFailures, type Json,
} from './judges.ts';

const show = useShow();
const folder = useFileTemp();
const pages = usePages();
const PIECE = 'the ten-stem piece';
const RESTARTS = [STEM.seconds, 2 * STEM.seconds];
const SPANS = sampledSpans(294, 20, STEM.piece, RESTARTS).map((start) => ({ from: start * RATE, frames: RATE }));

const app = shared(async () => {
  const evidence = folder();
  const stems = await makeStems(evidence);
  const decoded = decodeAll(show(), evidence, stems, stems.map(() => folder()), 'the ten stems in the decode worker');
  stems.forEach((stem, k) => {
    expect([decoded[k]!.frames, decoded[k]!.channels, decoded[k]!.sample_rate], `the decode worker decodes ${stem.name} to its ${STEM.frames} stereo frames at ${RATE} Hz`).toEqual([STEM.frames, 2, RATE]);
    expect(sha256(decoded[k]!.pcm), `the decode worker decodes ${stem.name} to each sample it was written with, ÷ 2^15`).toBe(sha256(stem.reference));
  });
  const document = stemsPiece(stems);
  const mixed = appMix(show(), evidence, document, SPANS, `the app's mix of ${PIECE}`);
  return { evidence, stems, decoded, document, mixed };
});

const bundle = shared(async () => {
  const made = await app();
  const exported = exportPiece(show(), made.evidence, made.document, join(folder(), 'bundle'), PIECE);
  return { ...made, exported, receipt: receiptOf(exported, PIECE) };
});

const page = shared(async () => {
  const made = await bundle();
  const played = pages(await play(made.exported.out));
  await played.tab.mustBeReady(`${PIECE} in headless Chrome`);
  return { ...made, played };
});

describe(`${AC[1]} ten looping FLAC stems ship by hash and the player decodes and mixes them as the app does`, () => {
  it(`${AC[1]} the ten-stem piece exported to the web carries the 10 FLAC files by hash and no PCM, each decoded whole in the decode worker, and its receipt lists their bytes and decoded bytes`, async () => {
    const { stems, decoded, exported, receipt } = await bundle();
    keepBundle('flac-fixture', exported.out, receipt.raw);
    none(bundleFailures(exported.out, receipt, PIECE), 'the bundle is the one its receipt names');
    none(stems.flatMap((stem) => carried(exported.out, receipt.raw, stem, PIECE).failures), 'the bundle carries each of the 10 FLAC files by hash');
    none(pcmInBundleFailures(exported.out, stems.flatMap((stem, k) => needlesOf(stem, decoded[k]!.pcm, stem.channels)), PIECE), 'the bundle holds no PCM');
    none(workerDecodeFailures(exported.workers, stems, exported.show, PIECE), 'the export decoded each file in the decode worker before it bundled it');
    none(receiptAudioFailures(receipt.raw, stems.map((stem) => asSound(stem)), PIECE), 'the receipt lists each file with its bytes and decoded bytes, and their sums');
  }, EXPORT_MS);

  it(`${AC[1]} in headless Chrome on WebGPU each stem's samples, as the player decodes them, equal the decode worker's by hash`, async () => {
    const { stems, decoded, played } = await page();
    const what = `${PIECE} in headless Chrome`;
    const probe = await played.tab.probe(what);
    expect(/webgpu/i.test(String(probe['backend'])), `${what}: the player draws on WebGPU; probe().backend is ${String(probe['backend'])}`).toBe(true);
    none(playerFilesFailures(probe, stems, what), 'the player holds each stem decoded, with the decode worker\'s frames, channels and rate');
    const failures: string[] = [];
    const hashes: { [name: string]: Json } = {};
    for (const [k, stem] of stems.entries()) {
      const heard = await played.tab.pcm(stem, heldByPlayer(probe, stem, what), what);
      failures.push(...pcmFailures(stem, decoded[k]!.pcm, heard, stem.channels, what));
      hashes[stem.name] = { file: stem.file, decode_worker: sha256(decoded[k]!.pcm), player: sha256(heard) };
    }
    keep('decoded', 'flac-fixture', hashes);
    none(failures, 'each stem\'s samples in the player are the decode worker\'s');
  }, PLAY_MS);

  it(`${AC[1]} the player's mix over 20 sampled 1 s spans is measured against the app's and recorded`, async () => {
    const { mixed, played } = await page();
    expect(SPANS.length, 'the spans are 20').toBe(20);
    expect(RESTARTS.every((restart) => SPANS.some((span) => span.from < restart * RATE && restart * RATE < span.from + span.frames)), 'a span lies astride each loop restart, at 12 s and 24 s').toBe(true);
    const failures: string[] = [];
    const peaks: number[] = [];
    const readings: Json[] = [];
    for (const [at, span] of SPANS.entries()) {
      const what = `${PIECE}, the second from ${span.from / RATE} s`;
      const measured = measuredMix(mixed[at]!, await played.tab.playSpan(span, what), what);
      failures.push(...measured.failures);
      if (measured.peak !== null) peaks.push(measured.peak);
      readings.push({ from_s: span.from / RATE, peak: measured.peak === null ? 'not measured' : dbfs(measured.peak) });
    }
    const worst = peaks.length ? Math.max(...peaks) : null;
    const reading = `${PIECE}: the player's mix against the app's over ${SPANS.length} sampled 1 s spans: the largest per-sample difference is ${worst === null ? 'not measured' : dbfs(worst)}`;
    keep('mix', 'flac-fixture', { reading, spans: readings });
    console.log(`${AC[1]} ${reading}`);
    none(failures, 'the player played every sampled span, and none of them as silence');
    if (worst !== null && !acrossArchitectures(worst)) inconclusive(`${reading}, above the ${ACROSS_ARCHITECTURES_DBFS} dBFS at which audio across architectures counts as the same (Determinism)`);
  }, PLAY_MS);
});
