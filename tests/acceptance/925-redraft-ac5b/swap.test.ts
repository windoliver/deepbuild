import { beforeAll, describe, expect, it } from 'vitest';
import { OTHER, REFERENCE, buildDeepLogic, callDeepLogic, interfaceFixturesRun, piecesBeforeAndAfterTheSwap, receiptOf, type JsonObject, type Swap } from './helpers.ts';

let swap: Swap;
let checked: { before: JsonObject; after: JsonObject };

beforeAll(() => {
  buildDeepLogic();
  swap = piecesBeforeAndAfterTheSwap();
  const [before, after] = callDeepLogic([{ call: 'check', piece: swap.before }, { call: 'check', piece: swap.after }]);
  checked = { before: before!, after: after! };
}, 3_600_000);

describe('#925.e5a9d2ee swapping nav.astar for another nav.lib@1 library', () => {
  it('#925.e5a9d2ee a piece that swaps nav.astar for another nav.lib@1 library links again: the same program, the other library, a new merged module', () => {
    const a = receiptOf(checked.before, 'seek'), b = receiptOf(checked.after, 'seek');
    expect(a.libraries, 'before the swap the item links nav.astar').toEqual([{ name: REFERENCE, hash: swap.referenceAsset }]);
    expect(b.libraries, 'after the swap it links the other library in its place').toEqual([{ name: OTHER, hash: swap.otherAsset }]);
    expect(b.program, 'the program is the same').toBe(a.program);
    expect(b.linked, 'the swapped item is linked into a merged module').not.toBeNull();
    expect(b.linked, 'its merged module is linked again, not kept from before the swap').not.toBe(a.linked);
    expect(receiptOf(checked.after, 'stay').linked, 'the item that still links nav.astar keeps its merged module').toBe(receiptOf(checked.before, 'stay').linked);
  });

  it('#925.e5a9d2ee a piece that swaps nav.astar for another nav.lib@1 library reruns exactly nav.lib@1\'s fixtures, on the swapped library', () => {
    expect(interfaceFixturesRun(checked.after), 'the interface fixtures run by the check after the swap')
      .toEqual(swap.interfaceFixtures.map((f) => `seek ${OTHER} nav.lib@1 ${f} PASS`).sort());
  });
});
