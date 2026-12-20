import { describe, expect, it } from 'vitest';
import {
  PLANTED_PASS, SAVES_WITHIN, WORK_PRODUCT_GPU_MS, brief, expectInconclusiveNamingReferenceMac, expectMeasuredOnReferenceMac, frameGpuMs,
  onReferenceMac, rankingFailures, readFrameCost, rowsOf, sceneWithVeil, useDeepShow, useScratch,
} from './helpers.ts';

const bin = useDeepShow();
const scratch = useScratch();

describe('#5876 AC1: the frame_cost read ranks a planted pass that shades every pixel eight times first, and its saves_ms is within 25% of the measured drop', () => {
  it('on the reference Mac the veiled scene is over its work product class, its first row is the planted pass, rows rank by measured time, and saves_ms is within 25% of the drop once the veil is removed; off it both reads are INCONCLUSIVE naming the reference Mac with no number', async () => {
    const machine = await onReferenceMac();
    const veiled = readFrameCost(bin(), scratch(), sceneWithVeil(true)).read;
    const plain = readFrameCost(bin(), scratch(), sceneWithVeil(false)).read;
    if (!machine.yes) {
      expectInconclusiveNamingReferenceMac(veiled, 'the veiled scene\'s read');
      expectInconclusiveNamingReferenceMac(plain, 'the plain scene\'s read');
      return;
    }
    expectMeasuredOnReferenceMac(veiled, 'the veiled scene\'s read');
    expectMeasuredOnReferenceMac(plain, 'the plain scene\'s read');
    expect(frameGpuMs(veiled, 'p95', 'the veiled scene'), 'the veiled scene\'s frame is over the work product class\'s GPU time').toBeGreaterThan(WORK_PRODUCT_GPU_MS);
    const rows = rowsOf(veiled, 'the veiled scene\'s read');
    expect({ kind: rows[0]!['kind'], id: rows[0]!['id'] }, `the first row is the planted pass: ${brief(rows.slice(0, 5), 2000)}`).toEqual({ kind: 'pass', id: PLANTED_PASS });
    expect(rankingFailures(veiled, 'the veiled scene\'s read'), 'the rows rank by measured time').toEqual([]);
    expect(rowsOf(plain, 'the plain scene\'s read').map((r) => r['id']), 'the planted pass exists only while the veil is in the document').not.toContain(PLANTED_PASS);
    const saves = rows[0]!['saves_ms'];
    expect(typeof saves, `the planted pass's row carries saves_ms: ${brief(rows[0])}`).toBe('number');
    const drop = frameGpuMs(veiled, 'p50', 'the veiled scene') - frameGpuMs(plain, 'p50', 'the plain scene');
    expect(drop, 'removing the veil lowers the measured frame GPU time').toBeGreaterThan(0);
    expect(Math.abs((saves as number) - drop), `saves_ms ${String(saves)} is within 25% of the measured drop ${drop} ms`).toBeLessThanOrEqual(SAVES_WITHIN * drop);
  }, 3_600_000);
});
