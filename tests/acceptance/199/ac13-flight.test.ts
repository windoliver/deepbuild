import { describe, expect, it } from 'vitest';
import { chunksOf, type V3 } from './formula.ts';
import { ITEM, TIMEOUT, channels, chunkRow, failsNaming, frameAt, framesOf, hashOf, meshItem, none, reading, requireMetal, runGpu, sceneDoc, stepped, useBin, useFolder, viewCall, type GpuPlant, type JsonObject } from './helpers.ts';
import { STRIP, grouped, lineBoxes, type Grouped } from './trees.ts';

const gpu = useBin('deep-gpu');
const folder = useFolder();
const HEIGHT = 100;
const SCREEN = 2 * HEIGHT * Math.tan(Math.PI / 6);
const FRAMES = Math.floor((STRIP.leaves * STRIP.leaf) / SCREEN);
const FPS = 30;
const MOST = 0.1;
const eyes: V3[] = Array.from({ length: FRAMES }, (_, n) => [Math.round(SCREEN * (n + 0.5)), HEIGHT, 0]);
const LAST = FRAMES - 1;

function flightDoc(tree: Grouped): JsonObject {
  return sceneDoc('flight-over-1000', {
    items: { [ITEM]: meshItem(tree.sha) }, eye: eyes[0]!, target: [eyes[0]![0], 0, -5], near: 1, far: 20_000,
    extra: { budget: { class: 'showpiece' }, residency: { bytes: 64 * 1024 * 1024 }, ...channels([...stepped(FPS, eyes), ...stepped(FPS, eyes.map((e): V3 => [e[0], 0, -5]), 'target')]) },
  });
}
interface Flown { decoded: number; unselected: number; hash: string; selected: number[] }
function fly(tree: Grouped, store: string, planted?: GpuPlant): Flown {
  const out = folder();
  const [reply] = runGpu(gpu(), out, [viewCall(out, { doc: flightDoc(tree), store, cls: 'live', fps: FPS, frames: FRAMES, capture: [LAST], more: { settle: [LAST] } })], planted);
  const frame = frameAt(framesOf(reply!, 'the flight'), LAST, 'the flight');
  const row = chunkRow(frame, ITEM, 'the flight\'s last frame');
  return { decoded: reading(row.raw, 'decoded', 'the last frame\'s chunks row'), unselected: reading(row.raw, 'decoded_unselected', 'the last frame\'s chunks row'), hash: hashOf(frame, 'the settled last frame'), selected: row.selected };
}
const countFailures = (f: Flown): string[] => (f.decoded > 0 && f.unselected < MOST * f.decoded ? [] : [`${f.unselected} of ${f.decoded} decoded chunks were decoded but not selected on arrival, not under 10%`]);

describe('#199.d173b41d a scripted flight at one screen a frame over 1,000 chunks', () => {
  it('#199.d173b41d chunks decoded but not selected on arrival stay under 10%, and the settled last frame has the hash of its export', () => {
    requireMetal();
    const store = folder();
    const tree = grouped(store, lineBoxes(STRIP.leaves, STRIP.leaf), STRIP.cells);
    expect({ chunks: chunksOf(tree.tree).length, leaves: tree.leafIds.length }, 'the fixture tree').toEqual({ chunks: STRIP.chunks, leaves: STRIP.leaves });
    const flown = fly(tree, store);
    console.log(`#199.d173b41d ${flown.unselected} of ${flown.decoded} decoded chunks weren't selected on arrival`);
    none(countFailures(flown), 'the flight\'s decodes');
    const out = folder();
    const [reply] = runGpu(gpu(), out, [viewCall(out, { doc: flightDoc(tree), store, cls: 'export', fps: FPS, from: LAST, frames: 1, capture: 'every' })]);
    const frame = frameAt(framesOf(reply!, 'the export of the last frame'), LAST, 'the export of the last frame');
    expect(flown.hash, 'the settled live frame against its export').toBe(hashOf(frame, 'the export of the last frame'));
    expect(flown.selected).toEqual(chunkRow(frame, ITEM, 'the export of the last frame').selected);
  }, TIMEOUT);

  it('#199.d173b41d the planted loader with no cancel fails on that count', () => {
    requireMetal();
    const store = folder();
    const tree = grouped(store, lineBoxes(STRIP.leaves, STRIP.leaf), STRIP.cells);
    failsNaming(countFailures(fly(tree, store, 'chunks_loader_never_cancels')), 'decoded but not selected on arrival', 'the planted loader');
  }, TIMEOUT);
});
