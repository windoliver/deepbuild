import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { OPUS, asSound, makeOpus, opusPiece } from './fixtures.ts';
import {
  AC, EXPORT_MS, PLANTED, PLAY_MS, carried, decodeAll, done, exportPiece, heldByPlayer, keep, keepBundle, none, play, plantedFails, receiptOf, shared,
  useFileTemp, usePages, useShow, useTemp, type JsonObject,
} from './helpers.ts';
import { RATE, floats, loudest, pcmFailures, playerFilesFailures, receiptAudioFailures, sha256, workerDecodeFailures, type Named } from './judges.ts';

const show = useShow();
const folder = useFileTemp();
const temp = useTemp();
const pages = usePages();
const PIECE = 'the Opus fixture';
const FIRST_SAMPLE = 'differs first at sample';

const app = shared(() => {
  const evidence = folder();
  const opus = makeOpus(evidence, folder());
  const [decoded] = decodeAll(show(), evidence, [opus], [folder()], `${PIECE} in the decode worker`);
  expect([decoded!.frames, decoded!.channels, decoded!.sample_rate], `the decode worker decodes ${PIECE} to its ${OPUS.frames} stereo frames at ${RATE} Hz`).toEqual([OPUS.frames, 2, RATE]);
  expect(loudest(floats(decoded!.pcm)), `the decode worker's decode of ${PIECE} is sound`).toBeGreaterThan(0.1);
  return { evidence, opus, decoded: decoded!, document: opusPiece(opus) };
});

async function asPlayerDecodes(out: string, sound: Named, what: string): Promise<{ probe: JsonObject; heard: Buffer }> {
  const played = pages(await play(out));
  await played.tab.mustBeReady(what);
  const probe = await played.tab.probe(what);
  const heard = await played.tab.pcm(sound, heldByPlayer(probe, sound, what), what);
  await done(played);
  return { probe, heard };
}

const shipped = shared(async () => {
  const made = await app();
  const exported = exportPiece(show(), made.evidence, made.document, join(folder(), 'bundle'), PIECE);
  const receipt = receiptOf(exported, PIECE);
  return { ...made, exported, receipt, ...await asPlayerDecodes(exported.out, made.opus, `${PIECE} in headless Chrome`) };
});

async function plantedPlayer(planted: string): Promise<string[]> {
  const { evidence, opus, decoded, document } = await app();
  const what = `${PIECE} in the planted player`;
  const exported = exportPiece(show(), evidence, document, join(temp(), 'bundle'), `${PIECE}, exported`, { planted });
  receiptOf(exported, `${PIECE} with the planted player`);
  const { heard } = await asPlayerDecodes(exported.out, opus, what);
  return pcmFailures(opus, decoded.pcm, heard, decoded.channels, what);
}

describe(`${AC[2]} an Opus file decodes in the decode worker and in the player to the same samples`, () => {
  it(`${AC[2]} the 128 kbit/s Opus fixture decodes in the decode worker and in the player to the same samples by hash`, async () => {
    const { opus, decoded, exported, receipt, probe, heard } = await shipped();
    keepBundle('opus-fixture', exported.out, receipt.raw);
    none(carried(exported.out, receipt.raw, opus, PIECE).failures, 'the bundle carries the Opus file by hash');
    none(workerDecodeFailures(exported.workers, [opus], exported.show, PIECE), 'the export decoded the file in the decode worker before it bundled it');
    none(receiptAudioFailures(receipt.raw, [asSound(opus, [2, 4])], PIECE), 'the receipt lists the file with its bytes and decoded bytes');
    none(playerFilesFailures(probe, [opus], `${PIECE} in headless Chrome`), 'the player holds the file decoded, with the decode worker\'s frames, channels and rate');
    keep('decoded', 'opus-fixture', { [opus.name]: { file: opus.file, decode_worker: sha256(decoded.pcm), player: sha256(heard) } });
    none(pcmFailures(opus, decoded.pcm, heard, decoded.channels, `${PIECE} in headless Chrome`), 'the file\'s samples in the player are the decode worker\'s');
  }, PLAY_MS);

  it(`${AC[2]} a planted decode worker whose Opus arithmetic is the other build's differs from the player and fails, naming the first sample`, async () => {
    const { evidence, opus, decoded } = await app();
    const what = `${PIECE} in the planted decode worker`;
    const [planted] = decodeAll(show(), evidence, [opus], [temp()], what, PLANTED.workerOpusArithmetic);
    const { heard } = await shipped();
    none(pcmFailures(opus, decoded.pcm, heard, decoded.channels, PIECE), 'the shipped player and the shipped decode worker agree on the file');
    plantedFails(PLANTED.workerOpusArithmetic, pcmFailures(opus, planted!.pcm, heard, decoded.channels, what), FIRST_SAMPLE, 'the player\'s samples against the decode worker\'s');
  }, PLAY_MS);

  it(`${AC[2]} a planted player whose Opus arithmetic is the other build's differs from the decode worker and fails, naming the first sample`, async () => {
    plantedFails(PLANTED.playerOpusArithmetic, await plantedPlayer(PLANTED.playerOpusArithmetic), FIRST_SAMPLE, 'the player\'s samples against the decode worker\'s');
  }, PLAY_MS);
});

describe(`${AC[1]} the player decodes with our own decoders, never the browser's`, () => {
  it(`${AC[1]} a planted player that decodes with the browser's own audio decoder differs on the Opus fixture and fails, naming the file and the first sample that differs`, async () => {
    const { opus } = await app();
    const failures = await plantedPlayer(PLANTED.decodesWithBrowser);
    plantedFails(PLANTED.decodesWithBrowser, failures, opus.file, 'the player\'s samples against the decode worker\'s');
    expect(failures.some((failure) => failure.includes(FIRST_SAMPLE)), `a failure names the first sample that differs: ${failures.join(' | ')}`).toBe(true);
  }, EXPORT_MS + PLAY_MS);
});
