import { describe, expect, it } from 'vitest';
import { TIMEOUT, failsNaming, frameAt, framesOf, none, useDir, useGpu, type Frame, type JsonObject } from '../1634/helpers.ts';
import { fence } from '../3257/chains.ts';
import { onReferenceMac, writeMap, type Asset } from '../3257/helpers.ts';
import { AC, FRAME, MOVE, countOf, draw, fenceDoc, headOn, moveDoc, onlyFrame, showsLight, useBase, viewCall, type Timing, type Twin } from './helpers.ts';

const bin = useGpu();
const base = useBase();
const dir = useDir();
const SIX = [160, 128, 90, 64, 46, 28];
const AT = 30;

function sixFrames(b: string, map: Asset, shift: [number, number], twin?: Twin): Frame[] {
  const out = dir();
  const calls = SIX.map((px, i) => viewCall(out, `six-${i}-${shift[0]}`, fenceDoc(`six-${i}`, map.sha, headOn(px, shift), { ground: true }), [map], ['final', 'ids']));
  return draw(b, out, calls, twin).map((r, i) => onlyFrame(out, r, FRAME, `the fence at ${SIX[i]} px over the ground`));
}
function fenceAt(f: Frame): (x: number, y: number) => boolean {
  expect(f.ids, `frame ${f.frame}: the object-ID pass is in the reply`).not.toBeNull();
  return (x, y) => f.ids!.at(x, y) === 'fence';
}
function itemDifference(a: Frame, b: Frame): number {
  let n = 0;
  for (let y = 0; y < FRAME[1]; y++) for (let x = 0; x < FRAME[0]; x++) if (a.ids!.at(x, y) !== b.ids!.at(x, y)) n++;
  return n;
}

function expectTheChange(mine: Frame[], map: Asset): void {
  const theirs = sixFrames(base(), map, [0, 0]);
  expect(SIX.filter((_, i) => mine[i]!.raw['ids'] !== theirs[i]!.raw['ids']), 'the six frames\' IDs differ from the merge base\'s somewhere, so the checks see the change').not.toEqual([]);
}
function movedFaults(map: Asset, still: Frame[], twin?: Twin): string[] {
  const moved = sixFrames(bin(), map, [1, 0], twin);
  let differ = 0; let total = 0;
  const each = SIX.map((px, i) => {
    const [a, b] = [fenceAt(still[i]!), fenceAt(moved[i]!)];
    let d = 0;
    for (let y = 0; y < FRAME[1]; y++) for (let x = 1; x < FRAME[0]; x++) if (a(x, y) !== b(x - 1, y)) d++;
    const n = countOf(still[i]!, 'fence', `the fence at ${px} px`);
    differ += d; total += n;
    return `${px} px: ${d} of ${n}`;
  });
  console.log(`${AC[5]}${twin ? ` planted ${twin}` : ''}: moved by one pixel, the fence differs one pixel over at ${each.join(', ')}`);
  expect(total, 'the fence shows some pixels').toBeGreaterThan(0);
  return differ <= 0.001 * total ? [] : [`moved by one pixel, the fence is not itself one pixel over on ${differ} of its ${total} pixels (${((100 * differ) / total).toFixed(2)}%), more than 0.1%: ${each.join(', ')}`];
}

describe(`${AC[5]} color and IDs agree and the cutout stays on the surface`, () => {
  it(`${AC[5]} at six distances the pixels that show the white fence are exactly those whose ID is the fence's, and the frame drawn first, after a seek, in a longer session and with the square last is the same bytes`, () => {
    onReferenceMac();
    const map = writeMap(dir(), 'fence', fence());
    const still = sixFrames(bin(), map, [0, 0]);
    expectTheChange(still, map);
    const faults = still.flatMap((f, i) => {
      expect(f.final, `the fence at ${SIX[i]} px: the final target is in the reply`).not.toBeNull();
      const [lit, isFence] = [showsLight(f.final!), fenceAt(f)];
      let colorOnly = 0; let idOnly = 0;
      for (let y = 0; y < FRAME[1]; y++) for (let x = 0; x < FRAME[0]; x++) { if (lit(x, y) && !isFence(x, y)) colorOnly++; if (!lit(x, y) && isFence(x, y)) idOnly++; }
      return colorOnly + idOnly === 0 ? [] : [`at ${SIX[i]} px ${colorOnly} pixels show the fence's color without its ID and ${idOnly} carry its ID over black`];
    });

    const out = dir();
    const ways: { name: string; doc: JsonObject; t: Timing }[] = [
      { name: 'drawn first', doc: moveDoc('move', map.sha, { ground: true }), t: { fps: MOVE.fps, from: AT, frames: 1, capture: [AT] } },
      { name: 'after a seek', doc: moveDoc('move', map.sha, { ground: true }), t: { fps: MOVE.fps, from: MOVE.frames - 1, frames: 2, seeks: [{ after: MOVE.frames - 1, to: AT }], capture: [AT] } },
      { name: 'in a longer session', doc: moveDoc('move', map.sha, { ground: true }), t: { fps: MOVE.fps, from: 0, frames: MOVE.frames, capture: [AT] } },
      { name: 'with the square drawn last', doc: moveDoc('move', map.sha, { ground: true, squareLast: true }), t: { fps: MOVE.fps, from: AT, frames: 1, capture: [AT] } },
    ];
    const frames = draw(bin(), out, ways.map((w, i) => viewCall(out, `way-${i}`, w.doc, [map], ['final', 'ids'], w.t))).map((r, i) => frameAt(framesOf(out, r, FRAME, ways[i]!.name), AT, ways[i]!.name));
    const first = frames[0]!;
    for (const [i, f] of frames.entries()) {
      if (f.raw['final'] !== first.raw['final']) faults.push(`frame ${AT} ${ways[i]!.name} is ${String(f.raw['final'])}, not ${String(first.raw['final'])} as drawn first`);
      const d = itemDifference(first, f);
      if (d) faults.push(`frame ${AT} ${ways[i]!.name} names another item than drawn first on ${d} pixels`);
    }
    none(faults, 'the fence\'s color, its IDs and its frame drawn four ways');
  }, TIMEOUT);

  it(`${AC[5]} the view moved by exactly one pixel shows the same fence one pixel over on all but 0.1% of its pixels`, () => {
    onReferenceMac();
    const map = writeMap(dir(), 'fence', fence());
    const still = sixFrames(bin(), map, [0, 0]);
    expectTheChange(still, map);
    none(movedFaults(map, still), 'the fence moved by one pixel');
  }, TIMEOUT);

  it(`${AC[5]} a planted hash of the pixel's own place does not keep the fence one pixel over and fails`, () => {
    onReferenceMac();
    const map = writeMap(dir(), 'fence', fence());
    failsNaming(movedFaults(map, sixFrames(bin(), map, [0, 0], 'mask_hash_by_pixel'), 'mask_hash_by_pixel'), ['moved by one pixel'], 'the planted pixel hash (mask_hash_by_pixel)');
  }, TIMEOUT);
});
