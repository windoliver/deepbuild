import { describe, expect, it } from 'vitest';
import { SCAN } from './fixtures.ts';
import { HD, chunksOf, focalPx, local, select } from './formula.ts';
import { readPayload } from './glb.ts';
import { ITEM, SLOW, chunkRow, frameAt, framesOf, hashOf, requireMetal, runGpu, useBin, useFolder, viewCall } from './helpers.ts';
import { SCAN_VIEW, scanDoc, useBuilt } from './terrain.ts';
import { MOST_ROWS } from './trees.ts';
import { storedBytes } from './world.ts';

const gpu = useBin('deep-gpu');
const folder = useFolder();
const scan = useBuilt('points');

describe('#199.02900429 the 50M-point scan draws as a 3D mark.point set', () => {
  it('#199.02900429 chunks.build splits the scan into chunks of at most 65,536 points whose leaves hold all 50,000,000, and at the fixture\'s view the drawn point count equals the count the selection formula gives', () => {
    requireMetal();
    const { w, tree } = scan();
    expect(tree.tree.payload, 'the tree\'s payload kind').toBe('points');
    const rows = new Map<number, number>();
    for (const chunk of chunksOf(tree.tree)) {
      if (chunk.payload === null) { rows.set(chunk.id, 0); continue; }
      const payload = readPayload(storedBytes(w, chunk.payload, `chunk ${chunk.id}'s payload`), `chunk ${chunk.id}'s payload`);
      expect(payload.mode, `chunk ${chunk.id}'s payload is point rows`).toBe(0);
      rows.set(chunk.id, payload.count);
    }
    const over = [...rows].filter(([, count]) => count > MOST_ROWS).map(([id, count]) => `chunk ${id} holds ${count} rows`);
    expect(over, 'chunks of more than 65,536 points').toEqual([]);
    const inLeaves = chunksOf(tree.tree).filter((c) => c.children.length === 0).reduce((sum, c) => sum + rows.get(c.id)!, 0);
    expect(inLeaves, 'the points in the tree\'s leaves').toBe(SCAN.points);

    const out = folder();
    const [reply] = runGpu(gpu(), out, [viewCall(out, { doc: scanDoc(tree.tree, tree.sha), store: w.store, frames: 1, capture: 'every' })]);
    const frame = frameAt(framesOf(reply!, 'the scan'), 0, 'the scan');
    const row = chunkRow(frame, ITEM, 'the scan');
    const want = select(tree.tree, local(SCAN_VIEW.eye, tree.tree.origin), focalPx(HD)).selected;
    const count = want.reduce((sum, id) => sum + rows.get(id)!, 0);
    console.log(`#199.02900429 the formula selects ${want.length} of ${rows.size} chunks holding ${count} points; drawn ${String(row.points)}`);
    expect(row.selected, 'the chunks the point set selects against the formula\'s').toEqual(want);
    expect(row.points, 'the drawn point count against the formula\'s').toBe(count);
    expect(count, 'the view draws points').toBeGreaterThan(0);
    hashOf(frame, 'the drawn scan');
  }, SLOW);
});
