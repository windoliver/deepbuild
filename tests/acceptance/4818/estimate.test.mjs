import assert from 'node:assert/strict';
import { test } from 'node:test';
import { AC2, FULL_DISPLAY, HD, PASS, RW_BYTES_PER_PX, WITHIN, costsWith, loadPassTerms, off, passGpuMs, plantedNs, showAtSize, useDeepShow } from './helpers.mjs';

const show = useDeepShow();

test(`${AC2} the estimate of the bench's ${PASS} at ${HD.join(' × ')} and at ${FULL_DISPLAY.join(' × ')} is within 5% of what it was planted to read at each`, async () => {
  const bin = show.bin();
  const { PASS_SIZES, passTerms } = await loadPassTerms();
  const terms = passTerms({ pass: PASS, rw_bytes_per_px: RW_BYTES_PER_PX, readings: PASS_SIZES.map((size) => ({ size, ns: plantedNs(size) })) });
  const costs = costsWith(show.dir(), 'fitted', terms);
  const readings = [HD, FULL_DISPLAY].map((size) => {
    const estimate = passGpuMs(showAtSize(bin, costs, size).cost);
    const planted = plantedNs(size) / 1e6;
    return { size: size.join(' × '), estimate_ms: estimate, planted_ms: planted, off: off(estimate, planted) };
  });
  console.log(JSON.stringify({ pass: PASS, terms, readings }));
  for (const r of readings) {
    assert.ok(r.off <= WITHIN, `${PASS} at ${r.size}: the estimate is ${r.estimate_ms.toFixed(4)} ms, planted to read ${r.planted_ms.toFixed(4)} ms, ${(r.off * 100).toFixed(1)}% off; the bench wrote ${JSON.stringify(terms)}`);
  }
});
