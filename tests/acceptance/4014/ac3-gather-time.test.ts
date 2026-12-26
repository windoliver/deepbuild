import { expect, it } from 'vitest';
import { FPS, cornerDoc } from './corner.ts';
import { AC, TIMEOUT, framesLitByRays, gatherMs, inconclusive, judgeP95, loadNow, look, runWithRays, useDir, useGpu, writeJson, type Size } from './helpers.ts';

const gpu = useGpu();
const dir = useDir();
const SIZE: Size = [1920, 1080];
const LIMIT_MS = 2.5;
const COLD_FRAMES = 10;
const WARM_FRAMES = 40;

it(`${AC[3]} at 1080p with 16 px tiles and 16 rays a probe, the screen-probe gather takes under 2.5 ms of GPU time at the 95th percentile of the warm frames, read with the machine's load`, () => {
  const out = dir();
  const [reply] = runWithRays(gpu(), out, [{
    call: 'view3d', class: 'live', doc: writeJson(out, 'corner', cornerDoc(SIZE, 'passing', 'screen_probes')), look: look({ live: 1, export: 1, history: false }),
    size: SIZE, fps: FPS, from: 0, frames: COLD_FRAMES + WARM_FRAMES, receipt: true, timings: true,
  }]);
  const warm = framesLitByRays(reply!, 'the 1080p view').filter((f) => Number(f['frame']) >= COLD_FRAMES);
  expect(warm.length, 'every warm frame is timed').toBe(WARM_FRAMES);
  const reading = judgeP95(warm.map((f) => gatherMs(f, `frame ${String(f['frame'])}`)), LIMIT_MS, ...loadNow());
  console.log(`${AC[3]}: ${reading.status}: ${reading.said}`);
  if (reading.status === 'INCONCLUSIVE') inconclusive(reading.said);
  expect(reading.status, reading.said).toBe('PASS');
}, TIMEOUT);

it(`${AC[3]} a gather over 2.5 ms in one frame of ten reads FAIL on a quiet machine and INCONCLUSIVE on a loaded one, and a gather with no time or no frames never reads PASS`, () => {
  const slow = Array.from({ length: 40 }, (_, i) => (i % 10 === 0 ? 2.6 : 1));
  expect([judgeP95(slow, LIMIT_MS, 1, 16), judgeP95(slow, LIMIT_MS, 40, 16), judgeP95([0, 0], LIMIT_MS, 1, 16), judgeP95([], LIMIT_MS, 1, 16), judgeP95([1, 2.4], LIMIT_MS, 40, 16)].map((r) => r.status))
    .toEqual(['FAIL', 'INCONCLUSIVE', 'INCONCLUSIVE', 'INCONCLUSIVE', 'PASS']);
});
