import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  FPS, ID, REPO, TIMEOUT, TOP_LEVEL, arr, inconclusive, obj, passesNotRun, playEnvelope, readingProblems, rebuildsNotCounted, requireMetal, sceneRow, str, useDir, useGpu,
  type EnvelopeRun, type JsonObject, type JsonValue,
} from './helpers.ts';

const gpu = useGpu();
const dir = useDir();
const ONE_SECOND: EnvelopeRun = { size: [1280, 720], seconds: 1, warmup: 10, frames: true, volume: true };
const RECORD = 'docs/evidence/477/envelope.json';

describe(`${ID} ray-traced light in the combined envelope`, () => {
  it(`${ID} the envelope's scene runs the ray passes beside skin, hair, fog and frame history, and each moving frame's GPU time counts its top-level rebuild`, () => {
    requireMetal();
    const reply = playEnvelope(gpu(), dir(), ONE_SECOND);
    expect(passesNotRun(sceneRow(reply))).toEqual([]);
    expect(rebuildsNotCounted(reply, FPS * ONE_SECOND.seconds).slice(0, 20)).toEqual([]);
  }, TIMEOUT);

  it(`${ID} planted frame_time_leaves_out_top_level times each frame without its top-level rebuild and fails, naming the frame and the rebuild`, () => {
    requireMetal();
    const problems = rebuildsNotCounted(playEnvelope(gpu(), dir(), { ...ONE_SECOND, planted: 'frame_time_leaves_out_top_level' }), FPS * ONE_SECOND.seconds);
    expect(problems.filter((p) => /^run \d, frame \d+ /.test(p) && p.endsWith(`it leaves out ${TOP_LEVEL}`)), `the check names a frame and its rebuild: ${problems.slice(0, 5).join('\n')}`).not.toEqual([]);
  }, TIMEOUT);

  it(`${ID} the M1's and the M3's runs with rays on are recorded as readings beside the reference Mac's`, () => {
    const path = join(REPO, RECORD);
    expect(existsSync(path), `${RECORD} holds the runs`).toBe(true);
    const record = obj(JSON.parse(readFileSync(path, 'utf8')) as JsonValue, RECORD);
    const chipOf = (r: JsonObject): string => str(obj(r['device'], 'device')['chip'], 'device.chip');
    const runs = [obj(record['reference'], 'reference'), ...arr(record['readings'], 'readings').map((r, i) => obj(r, `readings[${i}]`))];
    const ran = runs.filter((r) => r['not_run'] === undefined);
    expect(ran.flatMap((r) => readingProblems(r, chipOf(r)))).toEqual([]);
    const unread = ['Apple M1', 'Apple M3'].filter((chip) => !ran.some((r) => new RegExp(`^${chip}( |$)`).test(chipOf(r))));
    if (unread.length > 0) inconclusive(`no run on ${unread.join(' or ')} is recorded in ${RECORD}`);
  });
});
