import assert from 'node:assert/strict';
import { test } from 'node:test';
import { AC1, FULL_DISPLAY, HD, PASS, PLANTED, RW_BYTES_PER_PX, WITHIN, loadPassTerms, off, plantedNs, trafficMb } from './helpers.mjs';

test(`${AC1} the bench measures a pass up to the full display and writes ${PASS}'s term under 40 MB, 0.84 µs a megabyte, its term above, 1.70, and the traffic between them`, async () => {
  const { PASS_SIZES, passTerms } = await loadPassTerms();
  const full = FULL_DISPLAY[0] * FULL_DISPLAY[1];
  assert.ok(PASS_SIZES.some(([w, h]) => w * h >= full), `the bench measures ${PASS} at the showpiece's full display, ${FULL_DISPLAY.join(' × ')}, or larger; it measures ${JSON.stringify(PASS_SIZES)}`);
  const readings = PASS_SIZES.map((size) => ({ size, ns: plantedNs(size) }));
  const terms = passTerms({ pass: PASS, rw_bytes_per_px: RW_BYTES_PER_PX, readings });
  const written = JSON.stringify(terms);
  assert.ok(off(terms.us_per_mb, PLANTED.under) <= WITHIN, `${PASS}: the term under the step is ${PLANTED.under} µs a megabyte; the bench wrote ${written}`);
  assert.ok(off(terms.us_per_mb_above, PLANTED.above) <= WITHIN, `${PASS}: the term above the step is ${PLANTED.above} µs a megabyte; the bench wrote ${written}`);
  assert.ok(terms.step_mb > trafficMb(HD) && terms.step_mb <= trafficMb(FULL_DISPLAY), `${PASS}: the step's traffic lies above ${HD.join(' × ')}'s ${trafficMb(HD).toFixed(1)} MB and at most the full display's ${trafficMb(FULL_DISPLAY).toFixed(1)} MB; the bench wrote ${written}`);
  assert.equal(terms.rw_bytes_per_px, RW_BYTES_PER_PX, `${PASS}: the bytes a pixel it reads and writes are written with its terms; the bench wrote ${written}`);
});
