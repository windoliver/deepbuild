import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { cfr30 } from '../499/video/helpers.ts';
import { EFFECT, VIDEO_STRIP, asSound, effectPiece, formatsPiece, makeMp3, makeWav, videoPiece } from './fixtures.ts';
import {
  AC, EXPORT_MS, PLANTED, PLAY_MS, appMix, carried, decodeAll, exportPiece, heldByPlayer, inconclusive, keep, none, play, plantedFails, receiptOf, shared,
  unwrittenFailures, useFileTemp, usePages, useShow, useTemp,
} from './helpers.ts';
import {
  ACROSS_ARCHITECTURES_DBFS, RATE, acrossArchitectures, atStartFailures, dbfs, formatRefusalFailures, measuredMix, namesFailures, pcmFailures,
  playerFilesFailures, receiptAudioFailures, sha256, stoppedFailures, underrunFailures, underrunsOf, unnamedFailures,
} from './judges.ts';

const show = useShow();
const folder = useFileTemp();
const temp = useTemp();
const pages = usePages();
const MIXED = 'the piece with a WAV effect and an MP3';
const EFFECT_PIECE = 'the piece with a 2 s WAV effect';
const WHOLE = { from: 0, frames: 2.75 * RATE };

const world = shared(() => {
  const evidence = folder();
  const wav = makeWav(evidence);
  const mp3 = makeMp3(evidence, folder());
  const [decoded, lossy] = decodeAll(show(), evidence, [wav, mp3], [folder(), folder()], 'the WAV effect and the MP3 in the decode worker');
  expect([decoded!.frames, decoded!.channels, decoded!.sample_rate], `the decode worker decodes ${wav.name} to its ${EFFECT.frames} stereo frames at ${RATE} Hz`).toEqual([EFFECT.frames, 2, RATE]);
  expect(sha256(decoded!.pcm), `the decode worker decodes ${wav.name} to each sample it was written with, ÷ 2^15`).toBe(sha256(wav.reference));
  expect(lossy!.frames, `the decode worker decodes ${mp3.name}, so the app plays it`).toBeGreaterThan(0);
  return { evidence, wav, mp3, decoded: decoded! };
});

describe(`${AC[4]} sound in another compressed format is refused, and PCM ships as it is`, () => {
  it(`${AC[4]} a strip whose asset is MP3 is refused at export, naming the file, with transcoding to FLAC as the fix; the WAV beside it isn't named, and a video strip is refused as before`, async () => {
    const { evidence, wav, mp3 } = await world();
    const store = temp();
    const mp4 = join(temp(), 'clip.mp4');
    cfr30(mp4);
    const video = exportPiece(show(), store, videoPiece(store, readFileSync(mp4)), join(temp(), 'bundle'), 'a piece with a video strip');
    none(namesFailures(video.reply, VIDEO_STRIP, 'a piece with a video strip'), 'a video strip is refused, naming the strip');
    none(unwrittenFailures(video, 'a piece with a video strip'), 'a refused export writes nothing');
    const exported = exportPiece(show(), evidence, formatsPiece(wav, mp3), join(temp(), 'bundle'), MIXED);
    keep('refused', 'another-compressed-format', exported.reply);
    none(formatRefusalFailures(exported.reply, mp3, MIXED), 'the export is refused, naming the MP3 file, with FLAC as the fix');
    none(unnamedFailures(exported.reply, wav, MIXED), 'the refusal names no file that ships');
    none(unwrittenFailures(exported, MIXED), 'a refused export writes nothing');
  }, EXPORT_MS);

  it(`${AC[4]} a 2 s WAV effect ships as it is and plays`, async () => {
    const { evidence, wav, decoded } = await world();
    const document = effectPiece(wav);
    const [wanted] = appMix(show(), evidence, document, [WHOLE], `the app's mix of ${EFFECT_PIECE}`);
    const exported = exportPiece(show(), evidence, document, join(temp(), 'bundle'), EFFECT_PIECE);
    const receipt = receiptOf(exported, EFFECT_PIECE);
    none(carried(exported.out, receipt.raw, wav, EFFECT_PIECE).failures, 'the bundle carries the WAV file by hash, as it is');
    none(receiptAudioFailures(receipt.raw, [asSound(wav)], EFFECT_PIECE), 'the receipt lists the file with its bytes and decoded bytes');
    const what = `${EFFECT_PIECE} in headless Chrome`;
    const played = pages(await play(exported.out));
    await played.tab.mustBeReady(what);
    const probe = await played.tab.probe(what);
    none(playerFilesFailures(probe, [wav], what), 'the player holds the effect decoded');
    none(pcmFailures(wav, decoded.pcm, await played.tab.pcm(wav, heldByPlayer(probe, wav, what), what), wav.channels, what), 'the effect\'s samples in the player are the decode worker\'s');
    const measured = measuredMix(wanted!, await played.tab.playSpan(WHOLE, what), what);
    none([...measured.failures, ...underrunFailures(underrunsOf(probe), underrunsOf(await played.tab.probe(what)), what)], 'the effect plays, with no underrun');
    const reading = `${EFFECT_PIECE}: the player's mix of its first 2.75 s against the app's: the largest per-sample difference is ${dbfs(measured.peak!)}`;
    keep('mix', 'wav-effect', { reading });
    console.log(`${AC[4]} ${reading}`);
    if (!acrossArchitectures(measured.peak!)) inconclusive(`${reading}, above the ${ACROSS_ARCHITECTURES_DBFS} dBFS at which audio across architectures counts as the same (Determinism)`);
  }, EXPORT_MS + PLAY_MS);

  it(`${AC[4]} a planted export that passes the MP3 leaves the player stopped before ready, naming the file, and fails`, async () => {
    const { evidence, wav, mp3 } = await world();
    const exported = exportPiece(show(), evidence, formatsPiece(wav, mp3), join(temp(), 'bundle'), MIXED, { planted: PLANTED.passesMp3 });
    plantedFails(PLANTED.passesMp3, formatRefusalFailures(exported.reply, mp3, MIXED), mp3.file, 'the refusal of a strip whose asset is MP3');
    const receipt = receiptOf(exported, `${MIXED}, as the planted export passes it`);
    const what = `${MIXED}, bundled by the planted export, in headless Chrome`;
    const path = carried(exported.out, receipt.raw, mp3, what).path;
    const played = pages(await play(exported.out));
    none(stoppedFailures(await played.tab.settle(what, [mp3.file, ...(path === null ? [] : [path])]), mp3, path, what), 'the player stops before ready, naming the MP3 file');
    await played.tab.attempt(1, what);
    none(atStartFailures(await played.tab.afterFrames(3, what), `${what}, after play() and a seek to 1 s`), 'the stopped player takes no play or seek');
  }, EXPORT_MS + PLAY_MS);
});
