import { describe, expect, it } from 'vitest';
import { AC, MARGINS, TIMEOUT, doc, ninePatch, solveAll, useBuilt, type Box, type JsonObject, type Margins } from './helpers.ts';

const layout = useBuilt('deep-layout');
const PADDING = 8;

const panelHolding = (id: string, box: Box, margins: Margins): JsonObject => doc(id, [320, 180], [
  { id: 'panel', kind: 'frame@1', layer: 'main', name: 'panel', order: 'a0', at: { pos: [0, 0, 0] }, params: { layout: 'column', padding: PADDING } },
  ninePatch('plate', { box: [...box], margins: { ...margins } }, { parent: 'panel' }),
]);

describe(`${AC[1]} a nine_patch@1's Taffy minimum size under deep-layout solve`, () => {
  it(`${AC[1]} margins {left: 10, top: 20, right: 30, bottom: 40} lay out at exactly 40 × 60 and at 10 × 60 once right is 0, the hugging frame at that plus its padding, and a larger box keeps its size`, () => {
    const [minimum, rightZero, larger] = solveAll(layout(), [
      panelHolding('minimum', [0, 0, 0, 0], MARGINS),
      panelHolding('right-zero', [0, 0, 0, 0], { ...MARGINS, right: 0 }),
      panelHolding('larger', [0, 0, 100, 100], MARGINS),
    ]);
    expect(minimum!['plate'], 'the plate with box [0, 0, 0, 0] and margins {10, 20, 30, 40} in a column frame of padding 8 lays out at its minimum (40, 60)').toEqual([PADDING, PADDING, 40, 60]);
    expect(minimum!['panel'], 'the frame hugging that plate is 40 × 60 plus its padding of 8 each side').toEqual([0, 0, 40 + 2 * PADDING, 60 + 2 * PADDING]);
    expect(rightZero!['plate'], 'the same plate with right changed to 0 lays out at its minimum (10, 60)').toEqual([PADDING, PADDING, 10, 60]);
    expect(rightZero!['panel'], 'the frame hugging that plate is 10 × 60 plus its padding of 8 each side').toEqual([0, 0, 10 + 2 * PADDING, 60 + 2 * PADDING]);
    expect(larger!['plate'], 'a plate whose box [0, 0, 100, 100] is larger than its minimum keeps that box').toEqual([PADDING, PADDING, 100, 100]);
    expect(larger!['panel'], 'the frame hugging the larger plate is 100 × 100 plus its padding').toEqual([0, 0, 100 + 2 * PADDING, 100 + 2 * PADDING]);
  }, TIMEOUT);
});
