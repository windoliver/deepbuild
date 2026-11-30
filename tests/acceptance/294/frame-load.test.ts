import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { FRAME_CLASS, makeStems, stemsPiece } from './fixtures.ts';
import {
  AC, EXPORT_MS, PLANTED, PLAY_MS, exportPiece, inconclusive, keep, load, none, offReferenceMac, play, plantedFails, receiptOf, shared, useFileTemp,
  usePages, useShow, useTemp, type Tab,
} from './helpers.ts';
import { RATE, STARVED_GAP_MS, blockFailures, holdFailures, longestGap, starved, underrunFailures, underrunsOf, type Frame } from './judges.ts';

const show = useShow();
const folder = useFileTemp();
const temp = useTemp();
const pages = usePages();
const PIECE = 'the ten-stem piece';
const HOLD_MS = 1.5 * FRAME_CLASS.frame_cpu_ms;
const SPAN = { from: 0, frames: 2 * RATE };
const SPAN_MS = 2000;

const app = shared(async () => {
  const evidence = folder();
  return { evidence, document: stemsPiece(await makeStems(evidence)) };
});

interface Played { mix: Buffer | null; frames: Frame[]; before: number | string; after: number | string }

async function playSpan(tab: Tab, hold: number, what: string): Promise<Played> {
  const before = underrunsOf(await tab.probe(what));
  await tab.record(true, what);
  await tab.hold(hold, what);
  const mix = await tab.playSpan(SPAN, what);
  await tab.hold(0, what);
  const frames = await tab.frames(what);
  await tab.record(false, what);
  return { mix, frames, before, after: underrunsOf(await tab.probe(what)) };
}

const counted = (played: Played, what: string): void => {
  expect([typeof played.before, typeof played.after], `${what}: probe().audio.underruns is a count before and after the play: ${String(played.before)}, ${String(played.after)}`).toEqual(['number', 'number']);
};

describe(`${AC[8]} a slow frame never starves the mix`, () => {
  it(`${AC[8]} with every frame held at ${HOLD_MS} ms, 1.5 × the ${FRAME_CLASS.name} class's ${FRAME_CLASS.frame_cpu_ms} ms of frame CPU, for 2 s the ten-stem piece records 0 underruns, and its mix in 10 ms blocks equals by hash the same span played without the load`, async () => {
    const { evidence, document } = await app();
    const exported = exportPiece(show(), evidence, document, join(folder(), 'bundle'), PIECE);
    receiptOf(exported, PIECE);
    const what = `${PIECE} in headless Chrome`;
    const played = pages(await play(exported.out));
    await played.tab.mustBeReady(what);
    const calm = await playSpan(played.tab, 0, `${what}, its first 2 s without the load`);
    const held = await playSpan(played.tab, HOLD_MS, `${what}, its first 2 s with every frame held at ${HOLD_MS} ms`);
    counted(calm, what);
    counted(held, what);
    none(holdFailures(held.frames, HOLD_MS, SPAN_MS, what), `every frame of the 2 s was held at ${HOLD_MS} ms`);
    const made = await played.tab.made(what);
    const shares = await played.tab.evaluate<boolean>('typeof SharedArrayBuffer !== "undefined" || crossOriginIsolated === true');
    expect([(made.AudioWorkletNode ?? 0) > 0, made.Worker ?? 0, made.SharedWorker ?? 0, shares], `${what}: the player mixes in an audio worklet, starts no worker and shares no memory; the page made ${JSON.stringify(made)}`).toEqual([true, 0, 0, false]);
    const failures = [
      ...underrunFailures(calm.before, calm.after, `${what}, without the load`),
      ...underrunFailures(held.before, held.after, `${what}, with every frame held at ${HOLD_MS} ms`),
      ...blockFailures(held.mix, calm.mix, SPAN.from, SPAN.frames, what),
    ];
    const gap = Math.max(longestGap(held.frames), longestGap(calm.frames));
    const reading = `${what} at ${load()}: ${held.frames.length} frames held at ${HOLD_MS} ms over 2 s, the longest wait between two frames ${gap.toFixed(0)} ms; ${failures.length ? failures.join('; ') : '0 underruns, and each of its 200 blocks of 10 ms equal by hash to the span played without the load'}`;
    keep('readings', 'frame-load', { reading });
    console.log(`${AC[8]} ${reading}`);
    const off = await offReferenceMac();
    if (off) inconclusive(`${reading}; a reading only, never a pass or a fail: ${off}`);
    if (starved(held.frames) || starved(calm.frames)) inconclusive(`${reading}; the machine starved the page (a frame came more than ${STARVED_GAP_MS} ms after the one before it ended, which a ${HOLD_MS} ms hold doesn't cause), so this is a reading only, never a pass or a fail`);
    none(failures, 'under the frame load the player counts no underrun and its mix is the unloaded play\'s, block for block');
  }, EXPORT_MS + PLAY_MS);

  it(`${AC[8]} a planted player that mixes inside the frame loop underruns under the held frames and fails, naming the underrun count`, async () => {
    const { evidence, document } = await app();
    const what = `${PIECE} in the planted player, its first 2 s with every frame held at ${HOLD_MS} ms`;
    const exported = exportPiece(show(), evidence, document, join(temp(), 'bundle'), `${PIECE}, exported`, { planted: PLANTED.mixesInFrameLoop });
    receiptOf(exported, `${PIECE} with the planted player`);
    const played = pages(await play(exported.out));
    await played.tab.mustBeReady(what);
    const held = await playSpan(played.tab, HOLD_MS, what);
    counted(held, what);
    none(holdFailures(held.frames, HOLD_MS, SPAN_MS, what), `every frame of the 2 s was held at ${HOLD_MS} ms`);
    plantedFails(PLANTED.mixesInFrameLoop, underrunFailures(held.before, held.after, what), 'the player counts', 'no underrun under the frame load');
  }, EXPORT_MS + PLAY_MS);
});
