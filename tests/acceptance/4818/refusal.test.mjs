import assert from 'node:assert/strict';
import { test } from 'node:test';
import { AC3, FULL_DISPLAY, PASS, RW_BYTES_PER_PX, SHOWPIECE_GPU_MS, STEP_MB, costsWith, overBudget, showAtSize, trafficMb, useDeepShow } from './helpers.mjs';

const show = useDeepShow();
const HEAVY = { under: 60, above: 120 };

test(`${AC3} a showpiece whose ${PASS} fits ${SHOWPIECE_GPU_MS} ms at full display by its term under the step and not by its term above is refused at ${FULL_DISPLAY.join(' × ')}, naming ${PASS} among its top three`, () => {
  const bin = show.bin();
  const costs = costsWith(show.dir(), 'heavy', { rw_bytes_per_px: RW_BYTES_PER_PX, us_per_mb: HEAVY.under, step_mb: STEP_MB, us_per_mb_above: HEAVY.above });
  const mb = trafficMb(FULL_DISPLAY);
  const { shown } = showAtSize(bin, costs, FULL_DISPLAY);
  const issue = overBudget(shown);
  assert.ok(issue, `${PASS} moves ${mb.toFixed(1)} MB a frame at full display, ${(mb * HEAVY.under / 1000).toFixed(2)} ms by its term under the step and ${(mb * HEAVY.above / 1000).toFixed(2)} ms by its term above, past the showpiece's ${SHOWPIECE_GPU_MS} ms: the document is refused; the reply was ${JSON.stringify(shown).slice(0, 2000)}`);
  assert.match(issue.what, /GPU/, `the refusal says the GPU time is past its cap: ${JSON.stringify(issue)}`);
  assert.ok(issue.ids.slice(0, 3).includes(PASS) || issue.what.includes(PASS), `the refusal names ${PASS} among its top three contributors: ${JSON.stringify(issue)}`);
});
