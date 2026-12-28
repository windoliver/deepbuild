import { describe, expect, it } from 'vitest';
import { loadReading, numberIn, numbersIn, p50, runTool, type Reading } from './helpers.ts';

const MINUTES = 30 * 60_000;

let checkpointReading: { reading: Reading; before: string; after: string } | undefined;
function checkpointTimings(): { reading: Reading; before: string; after: string } {
  if (!checkpointReading) {
    const before = loadReading();
    const reading = runTool('reverb-packed', ['checkpoint-speed', '21']);
    checkpointReading = { reading, before, after: loadReading() };
  }
  return checkpointReading;
}

const roundedMs = (xs: number[]): string => JSON.stringify(xs.map((x) => Math.round(x * 10) / 10));

describe('AC4 #4380.a68fe1a1 the reverb is at least 4x faster and its packed checkpoint at least 5x smaller and 20x faster', () => {
  it('AC4 #4380.a68fe1a1 #499\'s 10-minute reverb (decay 3 s, size 0.8, damping 0.3, mix 0.5, 48 kHz stereo, 128-frame blocks over a looping noise bed) plays at least 4x faster p50 than the base\'s scalar reverb', () => {
    const before = loadReading();
    const r = runTool('reverb-play', ['speed', '5']);
    const after = loadReading();
    const base = numbersIn(r, 'base_ms');
    const simd = numbersIn(r, 'ms');
    const ratio = p50(base) / p50(simd);
    expect(ratio, `10 minutes of reverb took ${p50(simd).toFixed(1)} ms p50 ${roundedMs(simd)} against the base's scalar ${p50(base).toFixed(1)} ms p50 ${roundedMs(base)}: ${ratio.toFixed(2)}x, not >= 4x; ${before} at start, ${after} at end`).toBeGreaterThanOrEqual(4);
  }, MINUTES);

  it('AC4 #4380.a68fe1a1 the 10-minute reverb gives the same output bit for bit on two runs, every sample finite and within 1e-4 of the base\'s scalar reverb', () => {
    const a = runTool('reverb-play', ['ten-minutes']);
    const b = runTool('reverb-play', ['ten-minutes']);
    expect(a['sha256'], `two runs of the same 10 minutes hash the same: ${JSON.stringify(a)} and ${JSON.stringify(b)}`).toBe(b['sha256']);
    expect(numberIn(a, 'non_finite'), 'every output sample is finite').toBe(0);
    expect(numberIn(a, 'base_peak'), 'the base\'s scalar reverb sounds over the 10 minutes').toBeGreaterThan(0.01);
    expect(numberIn(a, 'max_diff'), `the reverb's output stays within 1e-4 of the base's scalar output (peak ${numberIn(a, 'peak')} against ${numberIn(a, 'base_peak')})`).toBeLessThanOrEqual(1e-4);
  }, MINUTES);

  it('AC4 #4380.a68fe1a1 the reverb\'s packed checkpoint at 9 minutes into #499\'s 10-minute run is at least 5x smaller than the base\'s JSON checkpoint', () => {
    const { reading: r } = checkpointTimings();
    expect(r['restored'], 'State::from_bytes reads back what State::to_bytes wrote').toBe(true);
    const json = numberIn(r, 'json_bytes');
    const packed = numberIn(r, 'packed_bytes');
    expect(packed, 'the packed checkpoint has bytes').toBeGreaterThan(0);
    expect(json / packed, `the packed checkpoint is ${packed} bytes against the base's JSON ${json} bytes: ${(json / packed).toFixed(2)}x smaller, not >= 5x`).toBeGreaterThanOrEqual(5);
  }, MINUTES);

  it('AC4 #4380.a68fe1a1 saving and restoring the reverb\'s packed checkpoint are each at least 20x faster p50 than the base\'s JSON checkpoint', () => {
    const { reading: r, before, after } = checkpointTimings();
    expect(r['restored'], 'State::from_bytes reads back what State::to_bytes wrote').toBe(true);
    const baseSave = numbersIn(r, 'base_save_us');
    const save = numbersIn(r, 'save_us');
    const baseRestore = numbersIn(r, 'base_restore_us');
    const restore = numbersIn(r, 'restore_us');
    const saveRatio = p50(baseSave) / p50(save);
    const restoreRatio = p50(baseRestore) / p50(restore);
    const load = `${before} at start, ${after} at end`;
    expect(saveRatio, `save took ${p50(save).toFixed(1)} µs p50 against the base's JSON ${p50(baseSave).toFixed(1)} µs p50: ${saveRatio.toFixed(1)}x, not >= 20x; ${load}`).toBeGreaterThanOrEqual(20);
    expect(restoreRatio, `restore took ${p50(restore).toFixed(1)} µs p50 against the base's JSON ${p50(baseRestore).toFixed(1)} µs p50: ${restoreRatio.toFixed(1)}x, not >= 20x; ${load}`).toBeGreaterThanOrEqual(20);
  }, MINUTES);
});
