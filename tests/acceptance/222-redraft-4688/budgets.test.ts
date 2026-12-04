import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import {
  CORES, CUES, FLICKS, FRAME, PLANTED_LOAD, SPAN, brief, buildRelease, channelDoc, cueDoc, docId, errors, fiveRuns, isObject, judged, load, present, run,
  unfit, type JsonObject,
} from './helpers.ts';

const ID = '#222.21cc8a35';
const EXPAND_LIMIT_MS = 10;
const PER_FRAME_LIMIT_PCT = 120;
const FRAMES = 360;

const made: string[] = [];
const folder = (): string => {
  const d = mkdtempSync(join(tmpdir(), 'deep-222-redraft-'));
  made.push(d);
  return d;
};
afterAll(() => {
  for (const d of made.splice(0)) rmSync(d, { recursive: true, force: true });
});

let release: { bin: string; error: string } | undefined;
function bin(): string {
  release ??= buildRelease();
  expect(release.error, 'deep-show builds in release').toBe('');
  return release.bin;
}

function expandOnce(exe: string, calls: number): number[] {
  const doc = cueDoc();
  const replies = run(exe, folder(), Array.from({ length: calls }, (_, k) => present(docId(k + 1), doc, ['issues', 'timing'])));
  return replies.map((reply, k) => {
    expect(reply['outcome'], `the ${CUES}-cue list is presented (call ${k + 1}): ${brief(reply, 2000)}`).toBe('presented');
    expect(errors(reply), `the ${CUES}-cue list raises no error (call ${k + 1})`).toEqual([]);
    const timing = reply['timing'];
    const ms = isObject(timing) && isObject(timing['expand_ms']) ? timing['expand_ms']['list'] : undefined;
    expect(typeof ms === 'number' && Number.isFinite(ms) && ms >= 0, `timing.expand_ms.list is the expander's time in ms (call ${k + 1}): ${brief(timing ?? null)}`).toBe(true);
    return ms as number;
  });
}

function frameMs(reply: JsonObject, what: string): number {
  const frames = reply['frames'];
  expect(Array.isArray(frames) && frames.length === FRAMES, `${what}: ${FRAMES} frames: ${brief(reply, 800)}`).toBe(true);
  return (frames as JsonObject[]).reduce((sum, f) => {
    const ms = f['frame_ms'];
    expect(typeof ms === 'number' && Number.isFinite(ms) && ms >= 0, `${what}: each frame's frame_ms is a time: ${brief(f)}`).toBe(true);
    return sum + (ms as number);
  }, 0);
}

function perFrameOnce(exe: string): number[] {
  const [cues, hand] = [docId(1), docId(2)];
  const frames = (doc: string): JsonObject => ({ call: 'frames', doc, count: FRAMES, from: 0, step: FRAME });
  const replies = run(exe, folder(), [
    present(cues, cueDoc(), ['issues']), present(hand, channelDoc(), ['issues']),
    frames(cues), frames(hand), frames(hand), frames(cues),
  ]);
  for (const [k, what] of [[0, 'the cue list'], [1, 'the hand-written channels']] as const) {
    expect(replies[k]!['outcome'], `${what} is presented: ${brief(replies[k], 2000)}`).toBe('presented');
    expect(errors(replies[k]!), `${what} raises no error`).toEqual([]);
  }
  const listed = frameMs(replies[2]!, 'the cue list') + frameMs(replies[5]!, 'the cue list');
  const written = frameMs(replies[3]!, 'the hand-written channels') + frameMs(replies[4]!, 'the hand-written channels');
  expect(written > 0, `the hand-written channels' frames took a measurable time: ${written} ms`).toBe(true);
  return [(100 * listed) / written];
}

describe(`${ID} budgets of a cue list on the reference Mac`, () => {
  it(`${ID} ${CUES} cues expand in under ${EXPAND_LIMIT_MS} ms at check, judged by judgeLimit on idle cores with the load planted above the cores`, async (ctx) => {
    expect(load(), 'the one-minute load the judge could read is planted above the cores').toBeGreaterThan(CORES);
    const off = await unfit();
    if (off.length) ctx.skip(`INCONCLUSIVE not a fit reference Mac: ${off.join('; ')}`);
    const exe = bin();
    expandOnce(exe, 4);
    const timed = await fiveRuns(() => expandOnce(exe, 4));
    await judged(ctx, `expanding ${CUES} cues at check (timing.expand_ms.list, the mean over each run's calls), planted load ${PLANTED_LOAD}`, EXPAND_LIMIT_MS, timed);
  },
  // deadline: the release build plus a warm-up and five runs of a few deep-show processes each
  1_080_000);

  it(`${ID} a cue list costs nothing per frame beyond the channels it writes, judged by judgeLimit on idle cores with the load planted above the cores`, async (ctx) => {
    expect(load(), 'the one-minute load the judge could read is planted above the cores').toBeGreaterThan(CORES);
    const off = await unfit();
    if (off.length) ctx.skip(`INCONCLUSIVE not a fit reference Mac: ${off.join('; ')}`);
    const exe = bin();
    const [cues, hand] = [docId(1), docId(2)];
    const times = [0, SPAN / 2, 100 * SPAN + SPAN / 3, 300 * SPAN + (2 * SPAN) / 3, 511 * SPAN + SPAN / 2, CUES * SPAN, 6 * FLICKS - FRAME];
    const evals = times.flatMap((t) => [{ call: 'eval', doc: cues, t, data_hash: true }, { call: 'eval', doc: hand, t, data_hash: true }]);
    const same = run(exe, folder(), [present(cues, cueDoc(), ['issues']), present(hand, channelDoc(), ['issues']), ...evals]);
    times.forEach((t, k) => {
      const [a, b] = [same[2 + 2 * k]!, same[3 + 2 * k]!];
      expect(typeof a['data_hash'] === 'string' && a['data_hash'] !== '', `the cue list has an evaluated-data hash at ${t} flicks: ${brief(a, 800)}`).toBe(true);
      expect(a['data_hash'], `at ${t} flicks the cue list evaluates to what the hand-written channels do, so they are the channels it writes`).toBe(b['data_hash']);
    });
    perFrameOnce(exe);
    const timed = await fiveRuns(() => perFrameOnce(exe));
    await judged(ctx, `a frame of the ${CUES}-cue list as a percentage of a frame of the hand-written channels it writes (frame_ms summed over 2 x ${FRAMES} frames each), planted load ${PLANTED_LOAD}`, PER_FRAME_LIMIT_PCT, timed);
  },
  // deadline: the release build plus a warm-up and five runs of a few deep-show processes each
  1_080_000);
});
