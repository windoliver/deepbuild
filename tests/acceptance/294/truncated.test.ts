import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { CUT, cutPiece, makeCutFlac } from './fixtures.ts';
import {
  AC, EXPORT_MS, PLANTED, PLAY_MS, carried, exportPiece, keep, none, play, plantedFails, receiptOf, run, shared, stored, unwrittenFailures, useFileTemp,
  usePages, useShow, useTemp,
} from './helpers.ts';
import { atStartFailures, brief, decodedInWorker, isMap, stoppedFailures, undecodedRefusalFailures } from './judges.ts';

const show = useShow();
const folder = useFileTemp();
const temp = useTemp();
const pages = usePages();
const EXPORT = 'the web export of the piece with the cut stem';

const world = shared(async () => {
  const evidence = folder();
  const cut = await makeCutFlac(evidence);
  const { replies } = run(show(), [{ call: 'media_decode', path: stored(evidence, cut.file), out: folder(), video_frames: 0 }], evidence, [], 'the cut file in the decode worker');
  const decoded = replies[0]!['decoded'];
  const stream = isMap(decoded) && Array.isArray(decoded['streams']) ? decoded['streams'].filter(isMap).find((entry) => entry['type'] === 'audio') : undefined;
  const frames = stream && typeof stream['samples'] === 'number' ? stream['samples'] : null;
  expect(frames === null || frames < CUT.frames, `the stream of ${cut.name} ends early: of the ${CUT.frames} frames it declares, in ${cut.bytes} of its ${cut.whole} bytes, the decode worker decodes ${frames === null ? `none (${brief(replies[0], 300)})` : frames}`).toBe(true);
  return { evidence, cut, document: cutPiece(cut) };
});

describe(`${AC[6]} a file the decode worker doesn't decode whole is never bundled`, () => {
  it(`${AC[6]} a FLAC file whose stream ends early is refused at export when the decode worker decodes it, naming the file`, async () => {
    const { evidence, cut, document } = await world();
    const exported = exportPiece(show(), evidence, document, join(temp(), 'bundle'), EXPORT);
    keep('refused', 'stream-ends-early', exported.reply);
    none(undecodedRefusalFailures(exported.reply, cut, EXPORT), 'the export is refused, naming the file');
    expect(decodedInWorker(exported.workers, cut.file, exported.show), `${EXPORT}: a decode worker of the run decoded ${cut.name} (${cut.file}): ${brief(exported.workers, 500)}`).toBe(true);
    none(unwrittenFailures(exported, EXPORT), 'a refused export writes nothing');
  }, EXPORT_MS);

  it(`${AC[6]} a planted export that skips that decode bundles it, the player stops before ready, and the check fails, naming the export`, async () => {
    const { evidence, cut, document } = await world();
    const exported = exportPiece(show(), evidence, document, join(temp(), 'bundle'), EXPORT, { planted: PLANTED.skipsWorkerDecode });
    plantedFails(PLANTED.skipsWorkerDecode, undecodedRefusalFailures(exported.reply, cut, EXPORT), EXPORT, 'the refusal of a file whose stream ends early');
    const receipt = receiptOf(exported, `${EXPORT}, as the planted export makes it`);
    expect(decodedInWorker(exported.workers, cut.file, exported.show), `${EXPORT}: the planted export skips the decode worker's decode of ${cut.name}: ${brief(exported.workers, 500)}`).toBe(false);
    const what = `the piece with the cut stem, bundled by the planted export, in headless Chrome`;
    const held = carried(exported.out, receipt.raw, cut, what);
    none(held.failures, 'the planted export bundles the cut file by hash');
    const played = pages(await play(exported.out));
    none(stoppedFailures(await played.tab.settle(what, [cut.file, held.path!]), cut, held.path, what), 'the player stops before ready, naming the file');
    await played.tab.attempt(1, what);
    none(atStartFailures(await played.tab.afterFrames(3, what), `${what}, after play() and a seek to 1 s`), 'the stopped player takes no play or seek');
  }, EXPORT_MS + PLAY_MS);
});
