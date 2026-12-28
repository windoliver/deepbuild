import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { STEM, makeStems, stemsPiece } from './fixtures.ts';
import {
  AC, EXPORT_MS, PLANTED, PLAY_MS, appMix, carried, decodeAll, exportPiece, heldByPlayer, keep, none, play, plantedFails, receiptOf, shared, useFileTemp,
  usePages, useShow, useTemp,
} from './helpers.ts';
import { RATE, atStartFailures, dbfs, measuredMix, pcmFailures, playerFilesFailures, underrunFailures, underrunsOf } from './judges.ts';

const show = useShow();
const folder = useFileTemp();
const temp = useTemp();
const pages = usePages();
const PIECE = 'the ten-stem piece';
const FIRST_SECOND = { from: 0, frames: RATE };

const app = shared(async () => {
  const evidence = folder();
  const stems = await makeStems(evidence);
  const last = stems[STEM.count - 1]!;
  const [decoded] = decodeAll(show(), evidence, [last], [folder()], 'the last stem in the decode worker');
  const document = stemsPiece(stems);
  const [first] = appMix(show(), evidence, document, [FIRST_SECOND], `the app's mix of ${PIECE}`);
  return { evidence, stems, last, decoded: decoded!, document, first: first! };
});

const bundle = shared(async () => {
  const made = await app();
  const exported = exportPiece(show(), made.evidence, made.document, join(folder(), 'bundle'), PIECE);
  return { ...made, exported, receipt: receiptOf(exported, PIECE) };
});

describe(`${AC[5]} the player decodes every file before it is ready`, () => {
  it(`${AC[5]} until every file decodes, the clock stays at the start and the player takes no play, seek or input`, async () => {
    const { stems, last, decoded, exported, receipt } = await bundle();
    const what = `${PIECE} in headless Chrome, its last stem held back`;
    const held = carried(exported.out, receipt.raw, last, what);
    none(held.failures, 'the bundle carries the last stem by hash');
    const played = pages(await play(exported.out, [held.path!]));
    expect(await played.server.asked(held.path!), `${what}: the page asks for the stem while it loads`).toBe(true);
    expect((await played.tab.clock(what)).ready, `${what}: the player is ready before the stem arrived`).toBe(false);
    await played.tab.attempt(5, what);
    await played.tab.poke();
    const waiting = await played.tab.afterFrames(3, what);
    expect(waiting.ready, `${what}: the player is ready before the stem arrived`).toBe(false);
    none(atStartFailures(waiting, `${what}, after play(), a seek to 5 s, a click and three typed keys`), 'before every file has arrived and decoded, the player takes no play, seek or input');
    played.server.release();
    await played.tab.mustBeReady(what);
    const atReady = await played.tab.atReady(what);
    expect(atReady, `${what}: the page heard the player's ready event`).not.toBeNull();
    none(atStartFailures(atReady!, `${what}, at its ready event`), 'the player is ready at the start, paused');
    none(atStartFailures(await played.tab.afterFrames(3, what), `${what}, three frames after ready with no play since`), 'what was asked before ready is not played after it');
    const probe = await played.tab.probe(what);
    expect(probe['step'], `${what}: probe().step once ready`).toBe(0);
    none(playerFilesFailures(probe, stems, what), 'once ready, the player holds every stem decoded');
    none(pcmFailures(last, decoded.pcm, await played.tab.pcm(last, heldByPlayer(probe, last, what), what), last.channels, what), 'the stem that arrived last is decoded before any play');
  }, EXPORT_MS + PLAY_MS);

  it(`${AC[5]} once ready, the first second plays with no underrun`, async () => {
    const { exported, first } = await bundle();
    const what = `${PIECE} in headless Chrome, its first second`;
    const played = pages(await play(exported.out));
    await played.tab.mustBeReady(what);
    const before = underrunsOf(await played.tab.probe(what));
    const measured = measuredMix(first, await played.tab.playSpan(FIRST_SECOND, what), what);
    const after = underrunsOf(await played.tab.probe(what));
    const reading = `${what}: ${typeof after === 'number' && typeof before === 'number' ? after - before : 'uncounted'} underruns; its mix against the app's differs by ${measured.peak === null ? 'not measured' : dbfs(measured.peak)} at most`;
    keep('readings', 'first-second', { reading });
    console.log(`${AC[5]} ${reading}`);
    none([...underrunFailures(before, after, what), ...measured.failures], 'the first second reaches the output whole, with no underrun');
  }, EXPORT_MS + PLAY_MS);

  it(`${AC[5]} a planted player that decodes on first play underruns in the first second and fails, naming the underrun count`, async () => {
    const { evidence, document } = await app();
    const what = `${PIECE} in the planted player, its first second`;
    const exported = exportPiece(show(), evidence, document, join(temp(), 'bundle'), `${PIECE}, exported`, { planted: PLANTED.decodesOnFirstPlay });
    receiptOf(exported, `${PIECE} with the planted player`);
    const played = pages(await play(exported.out));
    await played.tab.mustBeReady(what);
    const before = underrunsOf(await played.tab.probe(what));
    await played.tab.playUntil(1, what);
    const after = underrunsOf(await played.tab.probe(what));
    expect([typeof before, typeof after], `${what}: probe().audio.underruns is a count before and after the play: ${String(before)}, ${String(after)}`).toEqual(['number', 'number']);
    plantedFails(PLANTED.decodesOnFirstPlay, underrunFailures(before, after, what), 'the player counts', 'no underrun in the first second');
  }, EXPORT_MS + PLAY_MS);
});
