import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { CAP, PIECE, asSound, capPiece, makeLarge, type Fixture } from './fixtures.ts';
import { AC, EXPORT_MS, PLANTED, carried, exportPiece, keep, none, plantedFails, receiptOf, run, shared, stored, unwrittenFailures, useFileTemp, useShow, useTemp } from './helpers.ts';
import { RATE, capRefusalFailures, inMib, isMap, namesFailures, receiptAudioFailures, workerDecodeFailures } from './judges.ts';

const show = useShow();
const folder = useFileTemp();
const temp = useTemp();
const OVER = 'the piece whose decoded sound is 300 MiB';
const UNDER = 'the piece whose decoded sound is 200 MiB';
const total = (files: readonly Fixture[]): number => files.reduce((sum, file) => sum + file.decoded, 0);

const world = shared(async () => {
  const evidence = folder();
  const under: Fixture[] = [];
  for (const mib of CAP.under) under.push(await makeLarge(evidence, mib));
  const all = [...under];
  for (const mib of CAP.beyond) all.push(await makeLarge(evidence, mib));
  const { replies } = run(show(), all.map((file) => ({ call: 'media_import', path: stored(evidence, file.file) })), evidence, [], 'the large files probed in the decode worker');
  all.forEach((file, at) => {
    const asset = replies[at]!['asset'];
    const probe = isMap(asset) && isMap(asset['probe']) && Array.isArray(asset['probe']['streams']) ? asset['probe']['streams'][0] : null;
    const read = isMap(probe) ? [probe['codec'], probe['sample_rate'], probe['channels'], probe['duration']] : null;
    expect(read, `the decode worker probes ${file.name} as ${file.frames} stereo frames of FLAC at ${RATE} Hz, ${inMib(file.decoded)} at 16 bits`).toEqual(['flac', RATE, 2, [file.frames, RATE]]);
  });
  expect([total(under), total(all)], 'the pieces\' decoded sound is 200 MiB and 300 MiB, from frames × channels × 2 bytes').toEqual([CAP.under_total, CAP.over_total]);
  const largest = [...all].sort((a, b) => b.decoded - a.decoded).slice(0, 3);
  return { evidence, under, all, largest, over: capPiece(PIECE.capOver, 'Fifteen layers', all), within: capPiece(PIECE.capUnder, 'Ten layers', under) };
});

describe(`${AC[3]} audio_max caps the decoded sound a bundle may hold`, () => {
  it(`${AC[3]} with audio_max 256, a piece whose decoded sound is 300 MiB is refused at export, naming its three largest files and 300 MiB`, async () => {
    const { evidence, over, largest } = await world();
    const exported = exportPiece(show(), evidence, over, join(temp(), 'bundle'), OVER, { audioMax: CAP.audio_max });
    keep('refused', 'over-audio-max', exported.reply);
    none(capRefusalFailures(exported.reply, { largest, total: CAP.over_total }, OVER), 'the export is refused, naming the three largest files and the total');
    none(unwrittenFailures(exported, OVER), 'a refused export writes nothing');
  }, EXPORT_MS);

  it(`${AC[3]} with audio_max 256, a piece whose decoded sound is 200 MiB exports, its receipt listing 209,715,200 decoded bytes`, async () => {
    const { evidence, within, under } = await world();
    const exported = exportPiece(show(), evidence, within, join(temp(), 'bundle'), UNDER, { audioMax: CAP.audio_max });
    const receipt = receiptOf(exported, UNDER);
    none(receiptAudioFailures(receipt.raw, under.map((file) => asSound(file)), UNDER), 'the receipt lists each file with its bytes and decoded bytes, and their sums');
    expect(isMap(receipt.raw['audio']) ? receipt.raw['audio']['decoded_bytes'] : null, `${UNDER}: the receipt's audio.decoded_bytes`).toBe(CAP.under_total);
    none(under.flatMap((file) => carried(exported.out, receipt.raw, file, UNDER).failures), 'the bundle carries each file by hash');
    none(workerDecodeFailures(exported.workers, under, exported.show, UNDER), 'the export decoded each file in the decode worker before it bundled it');
  }, EXPORT_MS);

  it(`${AC[3]} an audio_max above 256 is refused, naming audio_max`, async () => {
    const { evidence, within } = await world();
    const what = `${UNDER}, asked with audio_max 257`;
    const exported = exportPiece(show(), evidence, within, join(temp(), 'bundle'), what, { audioMax: CAP.audio_max + 1 });
    none(namesFailures(exported.reply, 'audio_max', what), 'the export is refused, naming audio_max');
    none(unwrittenFailures(exported, what), 'a refused export writes nothing');
  }, EXPORT_MS);

  it(`${AC[3]} a planted export that counts compressed bytes passes the 300 MiB piece and fails, naming the receipt`, async () => {
    const { evidence, over, largest } = await world();
    const exported = exportPiece(show(), evidence, over, join(temp(), 'bundle'), OVER, { planted: PLANTED.countsCompressedBytes, audioMax: CAP.audio_max });
    expect(exported.reply['outcome'], `the planted export passes ${OVER}`).toBe('exported');
    plantedFails(PLANTED.countsCompressedBytes, capRefusalFailures(exported.reply, { largest, total: CAP.over_total }, OVER), 'receipt', 'the refusal of a piece past audio_max');
  }, EXPORT_MS);
});
