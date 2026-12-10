import { describe, expect, it } from 'vitest';
import { AC4, FPS, W, liveCall, liveReply, reopenProblems, runStartup, sceneDoc, useBuild, useDir, writeDoc, type JsonObject, type Planted } from './helpers.ts';

const bin = useBuild();
const dir = useDir();
const FROM = 30;
const FRAMES = FROM + 11 * FPS;

function failingRun(planted?: Planted) {
  const d = dir();
  const doc = writeDoc(d, `failing-${planted ?? 'shipped'}`, sceneDoc('Failing'));
  const call: JsonObject = { ...liveCall({ frames: FRAMES, sessions: [{ session: 'alpha', writer: W.alpha, doc }] }), events: [{ frame: FROM, fail_buffers: {} }] };
  return liveReply(runStartup(bin(), d, [call], planted ? { planted } : {})[0]!, `the live call with every buffer failing from frame ${FROM}${planted ? ` (--planted ${planted})` : ''}`);
}

describe(`${AC4} repeated failed buffers take the reopen path, at most 3 times in 10 s`, () => {
  it(`${AC4} with every native buffer failing from frame ${FROM} for 11 s, the view reopens at least once and at most 3 times in 10 s, off the UI thread`, () => {
    const live = failingRun();
    expect(live.reopens.length, 'repeated failures reach the reopen path').toBeGreaterThan(0);
    expect(reopenProblems(live.reopens), 'the reopens are bounded and off the UI thread').toEqual([]);
  }, 3_600_000);

  it(`${AC4} a reopen in a tight loop (--planted reopens_tight_loop) fails, naming the count`, () => {
    const problems = reopenProblems(failingRun('reopens_tight_loop').reopens);
    expect(problems.length, 'the check fails the tight loop').toBeGreaterThan(0);
    expect(problems[0], 'the failure names the count').toMatch(/^\d+ reopens happened in 10 s, more than 3$/);
  }, 3_600_000);
});
