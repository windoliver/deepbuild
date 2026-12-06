import { describe, expect, it } from 'vitest';
import { AC, REVERB_TOOL, buildTool, loadReading, runTool } from './helpers.ts';

const RUNS = 5;

describe(`${AC[4]} the SIMD reverb and its binary checkpoints`, () => {
  it(`${AC[4]} ten minutes of reverb run at least 4x faster p50 than the base's scalar reverb, the same output every run and within 1e-3 RMS of the scalar output`, () => {
    const bin = buildTool(REVERB_TOOL);
    const r = runTool(bin, ['bench', String(RUNS), '600']);
    const [ours, base] = [Number(r['ours_p50_s']), Number(r['base_p50_s'])];
    console.log(`${AC[4]}: 600 s of 48 kHz stereo, ${RUNS} runs: ours p50 ${ours.toFixed(3)} s, the base's ${base.toFixed(3)} s (${(base / ours).toFixed(2)}x); deterministic ${String(r['deterministic'])}; relative RMS difference ${String(r['relative_rms_difference'])}; ${loadReading()}`);
    const failures: string[] = [];
    if (r['deterministic'] !== true) failures.push('two runs of the same input give different samples');
    if (!(Number(r['relative_rms_difference']) <= 1e-3)) failures.push(`the output is ${String(r['relative_rms_difference'])} RMS off the scalar reverb's, over 1e-3: not the same reverb`);
    if (!(base / ours >= 4)) failures.push(`p50 ${(base / ours).toFixed(2)}x the base's speed, under 4x (${loadReading()})`);
    expect(failures).toEqual([]);
  }, 1_800_000);

  it(`${AC[4]} a reverb checkpoint saved as packed bytes restores bit for bit, its JSON holds no number arrays, and it is at least 10x smaller and 20x faster to save and to restore than the base's JSON`, () => {
    const bin = buildTool(REVERB_TOOL);
    const r = runTool(bin, ['checkpoint', '21']);
    const smaller = Number(r['base_json_bytes']) / Number(r['binary_bytes']);
    const save = Number(r['base_serialize_p50_s']) / Number(r['serialize_p50_s']);
    const restore = Number(r['base_deserialize_p50_s']) / Number(r['deserialize_p50_s']);
    console.log(`${AC[4]}: checkpoint ${String(r['binary_bytes'])} B against the base's JSON ${String(r['base_json_bytes'])} B (${smaller.toFixed(1)}x smaller); save ${save.toFixed(1)}x, restore ${restore.toFixed(1)}x faster; ${loadReading()}`);
    const failures = [...(r['failures'] as string[])];
    if (!(smaller >= 10)) failures.push(`the checkpoint is ${smaller.toFixed(2)}x smaller than the base's JSON, under 10x`);
    if (!(save >= 20)) failures.push(`saving is ${save.toFixed(2)}x faster than the base's JSON, under 20x`);
    if (!(restore >= 20)) failures.push(`restoring is ${restore.toFixed(2)}x faster than the base's JSON, under 20x`);
    expect(failures).toEqual([]);
  }, 1_800_000);

  it(`${AC[4]} planted restore: a checkpoint restored with its delay lines zeroed fails, naming the first sample that differs from playing straight through`, () => {
    const bin = buildTool(REVERB_TOOL);
    const r = runTool(bin, ['checkpoint-planted', '3']);
    const failures = r['failures'] as string[];
    console.log(`${AC[4]} planted without_tail: ${JSON.stringify(failures)}`);
    expect(failures.join('\n'), 'the planted restore fails').toMatch(/differs from playing straight through from sample \d+/);
  }, 1_800_000);
});
