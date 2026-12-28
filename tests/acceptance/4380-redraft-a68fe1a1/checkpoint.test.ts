import { describe, expect, it } from 'vitest';
import { numberIn, runTool, sampleName, type Reading } from './helpers.ts';

const MINUTES = 30 * 60_000;

let packedReading: Reading | undefined;
const packedRoundtrip = (): Reading => (packedReading ??= runTool('reverb-packed', ['checkpoint']));

const sampleNameOrNone = (index: unknown): string => (typeof index === 'number' ? sampleName(index) : 'no sample');

describe('AC4 #4380.a68fe1a1 the reverb\'s checkpoint roundtrips bit for bit, holds no JSON number array, and a restore without its tail fails', () => {
  it('AC4 #4380.a68fe1a1 a reverb restored from its packed checkpoint at 9 minutes plays the last minute bit for bit as playing straight through, and writes the same bytes again', () => {
    const r = packedRoundtrip();
    expect(r['restored'], 'State::from_bytes reads back what State::to_bytes wrote').toBe(true);
    expect(numberIn(r, 'peak_after'), 'the reverb still sounds after the checkpoint, so its state matters').toBeGreaterThan(1e-3);
    expect(r['packed_again_equal'], 'the restored state packs to the same bytes').toBe(true);
    expect(r['first_diff'], `the restored reverb's ${numberIn(r, 'samples')} samples match playing straight through bit for bit; the first that differs is ${sampleNameOrNone(r['first_diff'])}`).toBeNull();
  }, MINUTES);

  it('AC4 #4380.a68fe1a1 the reverb\'s JSON checkpoint at 9 minutes holds no array of numbers and restores to play the last minute bit for bit as playing straight through', () => {
    const r = runTool('reverb-play', ['json']);
    expect(numberIn(r, 'number_arrays'), `State::to_json holds arrays of numbers at ${JSON.stringify(r['number_array_paths'])} (${numberIn(r, 'json_bytes')} bytes)`).toBe(0);
    expect(r['restored'], 'State::from_json reads back what State::to_json wrote').toBe(true);
    expect(r['first_diff'], `the reverb restored from its JSON checkpoint matches playing straight through bit for bit; the first sample that differs is ${sampleNameOrNone(r['first_diff'])}`).toBeNull();
  }, MINUTES);

  it('AC4 #4380.a68fe1a1 planted: a restore whose delay lines are zeroed (State::without_tail) fails, differing from the first sample after the 9-minute checkpoint', () => {
    const r = packedRoundtrip();
    expect(r['restored'], 'State::from_bytes reads back what State::to_bytes wrote').toBe(true);
    expect(r['planted_first_diff'], `the planted restore without its tail differs from playing straight through at ${sampleNameOrNone(r['planted_first_diff'])}, not at the first sample after the checkpoint, ${sampleName(0)}`).toBe(0);
  }, MINUTES);
});
