import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  FPS, ID, RAYS_BUILD, RECORD, REPO, TIMEOUT, arr, inconclusive, obj, passesNotRun, playEnvelope, rebuildsNotCounted, recordProblems, requireMetal, sceneRow, useDir, useGpu,
  type EnvelopeRun, type JsonValue,
} from './helpers.ts';

const gpu = useGpu();
const dir = useDir();
const ONE_SECOND: EnvelopeRun = { size: [1280, 720], seconds: 1, warmup: 10, frames: true, volume: true };

describe(`${ID} ray-traced light in the combined envelope`, () => {
  it(`${ID} the envelope's scene runs the ray passes beside skin, hair, fog and frame history, and each moving frame's GPU time counts its top-level rebuild`, () => {
    requireMetal();
    const reply = playEnvelope(gpu(), dir(), ONE_SECOND);
    expect(passesNotRun(sceneRow(reply))).toEqual([]);
    expect(rebuildsNotCounted(reply, FPS * ONE_SECOND.seconds).slice(0, 20)).toEqual([]);
  }, TIMEOUT);

  it(`${ID} planted ray_rebuild_untimed builds the structures outside any timed pass and fails, naming the frame and scene3d.rays_build`, () => {
    requireMetal();
    const reply = playEnvelope(gpu(), dir(), { ...ONE_SECOND, planted: 'ray_rebuild_untimed' });
    const problems = rebuildsNotCounted(reply, FPS * ONE_SECOND.seconds);
    expect(problems.filter((p) => /^run \d, frame \d+ /.test(p) && p.endsWith(`times no ${RAYS_BUILD}`)), `the check names a frame and its rebuild: ${problems.slice(0, 5).join('\n')}`).not.toEqual([]);
    expect(passesNotRun(sceneRow(reply)).map((p) => p.split(' ')[0]), 'the scene lists every pass but the rebuild').toEqual([RAYS_BUILD]);
  }, TIMEOUT);

  it(`${ID} the M1's and the M3's runs with rays on are recorded as readings beside the reference Mac's`, () => {
    const path = join(REPO, RECORD);
    expect(existsSync(path), `${RECORD} holds the runs`).toBe(true);
    const record = obj(JSON.parse(readFileSync(path, 'utf8')) as JsonValue, RECORD);
    const machines = arr(record['machines'], 'machines').map((m, i) => obj(m, `machines[${i}]`));
    expect(recordProblems(machines)).toEqual([]);
    const measured = machines.filter((m) => m['status'] === 'measured');
    const unread = ['Apple M1', 'Apple M3'].filter((chip) => !measured.some((m) => new RegExp(`^${chip}( |$)`).test(String(m['chip']))));
    if (unread.length > 0) inconclusive(`no run on ${unread.join(' or ')} is recorded in ${RECORD}`);
  });
});
