import { expect, it } from 'vitest';
import { buildToolOrThrowBlocked, oneMinuteLoad, runToolForJson } from './helpers.ts';

const RUNS = 5;

it('AC4 #4380.11d282b6 the reverb renders #499\'s ten-minute reverb at least 1.5x faster p50 than the base\'s scalar reverb, its output the base\'s within float reordering, while the base\'s scalar reverb timed against itself stays under 1.5x', () => {
  const bin = buildToolOrThrowBlocked('speed');
  const startLoad = oneMinuteLoad();
  const r = runToolForJson(bin, [String(RUNS)], 3 * 60 * 60 * 1000);
  const endLoad = oneMinuteLoad();
  const baseP50 = r['base_p50'] as number;
  const nowP50 = r['now_p50'] as number;
  const againP50 = r['base_again_p50'] as number;
  const ratio = baseP50 / nowP50;
  const twinRatio = baseP50 / againP50;
  const reading = `ten minutes of reverb (decay 3 s, size 0.8, damping 0.3, mix 0.5, 48 kHz stereo, 128-frame blocks), ${RUNS} interleaved runs an arm, one reading: base scalar p50 ${baseP50.toFixed(3)} s ${JSON.stringify(r['base_seconds'])}, now p50 ${nowP50.toFixed(3)} s ${JSON.stringify(r['now_seconds'])}, base again p50 ${againP50.toFixed(3)} s ${JSON.stringify(r['base_again_seconds'])}; speedup ${ratio.toFixed(3)}x, base against itself ${twinRatio.toFixed(3)}x; one-minute load ${startLoad.toFixed(1)} at start, ${endLoad.toFixed(1)} at end`;
  const baseRms = r['base_rms'] as number;
  const diffRms = r['diff_rms'] as number;
  expect(baseRms > 1e-3, `the base reverb's ten-minute output is not silent (rms ${baseRms}); ${reading}`).toBe(true);
  expect(diffRms <= 1e-3 * baseRms, `the reverb's ten-minute output is the base's within float reordering: rms difference ${diffRms} (max ${String(r['max_diff'])}) against base rms ${baseRms}; ${reading}`).toBe(true);
  expect(twinRatio < 1.5, `the base's scalar reverb timed against itself reads under 1.5x; ${reading}`).toBe(true);
  expect(ratio >= 1.5, `the reverb is at least 1.5x faster p50 than the base's scalar reverb; ${reading}`).toBe(true);
}, 6 * 60 * 60 * 1000);
