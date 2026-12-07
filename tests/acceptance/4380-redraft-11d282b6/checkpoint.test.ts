import { expect, it } from 'vitest';
import { buildToolOrThrowBlocked, oneMinuteLoad, runToolForJson } from './helpers.ts';

const REPS = 51;

it('AC4 #4380.11d282b6 a full reverb checkpoint packs at least 5x smaller than the base\'s JSON, is no JSON, and restores bit for bit: rewritten to the same bytes and continuing exactly as the reverb it was taken from; a planted restore of its delay lines zeroed differs from the first sample', () => {
  const bin = buildToolOrThrowBlocked('checkpoint');
  const r = runToolForJson(bin, ['1'], 30 * 60 * 1000);
  const json = r['json_bytes'] as number;
  const packed = r['packed_bytes'] as number;
  expect(r['json_is_json'], 'the base\'s checkpoint reads as JSON, so the JSON check can see one').toBe(true);
  expect(r['packed_is_json'], `the packed checkpoint (${packed} bytes) is not JSON`).toBe(false);
  expect(json / packed >= 5, `the packed checkpoint is at least 5x smaller than the base's JSON: ${packed} bytes against ${json} (${(json / packed).toFixed(2)}x)`).toBe(true);
  expect(r['restores'], 'State::from_bytes reads back the bytes State::to_bytes wrote').toBe(true);
  expect(r['rewrite_equal'], 'the restored state writes the same bytes again').toBe(true);
  expect(r['continuation_samples'], 'two seconds of stereo output follow the checkpoint').toBe(2 * 2 * 48_000);
  expect(r['restore_first_difference'], 'the restored reverb continues bit for bit as the reverb the checkpoint was taken from').toBeNull();
  expect(r['planted_restores'], 'the planted checkpoint with its delay lines zeroed reads back').toBe(true);
  expect(r['planted_first_difference'], 'the planted restore of zeroed delay lines differs from the first sample after the restore').toBe(0);
}, 2 * 60 * 60 * 1000);

it('AC4 #4380.11d282b6 a full reverb checkpoint serializes and deserializes each at least 20x faster p50 than the base\'s JSON', () => {
  const bin = buildToolOrThrowBlocked('checkpoint');
  const startLoad = oneMinuteLoad();
  const r = runToolForJson(bin, [String(REPS)], 30 * 60 * 1000);
  const endLoad = oneMinuteLoad();
  const baseSer = r['base_serialize_p50'] as number;
  const baseDe = r['base_deserialize_p50'] as number;
  const nowSer = r['now_serialize_p50'] as number;
  const nowDe = r['now_deserialize_p50'] as number;
  const us = (s: number) => `${(s * 1e6).toFixed(1)} µs`;
  const reading = `${REPS} interleaved reps, one reading: base JSON serialize p50 ${us(baseSer)}, deserialize ${us(baseDe)}; packed serialize ${us(nowSer)}, deserialize ${us(nowDe)}; ${(baseSer / nowSer).toFixed(1)}x and ${(baseDe / nowDe).toFixed(1)}x; one-minute load ${startLoad.toFixed(1)} at start, ${endLoad.toFixed(1)} at end`;
  expect(baseSer / nowSer >= 20, `serialize is at least 20x faster p50 than the base's JSON; ${reading}`).toBe(true);
  expect(baseDe / nowDe >= 20, `deserialize is at least 20x faster p50 than the base's JSON; ${reading}`).toBe(true);
}, 2 * 60 * 60 * 1000);
