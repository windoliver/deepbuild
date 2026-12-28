import { describe, expect, it } from 'vitest';
import { FRAME_CPU_MS, TAG, TEST_MS, bench, cores, inconclusive, live, load, logicBin, pipelinedByCheck, play, prebuild, show, unitsPiece } from './helpers.ts';

prebuild(() => { logicBin(true); });

describe(`${TAG} the 600-unit item at 30 Hz runs pipelined within the render worker's 4 ms`, () => {
  it(`${TAG} no render-worker frame of the pipelined 600-unit item at 30 Hz passes 4 ms, on five runs after warm-up`, async () => {
    const bin = logicBin(true);
    const p = unitsPiece('figure', bin);
    expect(pipelinedByCheck(p, bin), 'check says the 30 Hz item with only linear and hold writes runs pipelined').toBe(true);
    const { fingerprint, judgeLimit } = await bench();
    const runs: number[] = [];
    const loads: { start: number; end: number }[] = [];
    const worst: string[] = [];
    const l = live(bin);
    try {
      for (let run = 0; run <= 5; run++) {
        const start = load();
        const frames = await play(l, p);
        const top = frames.reduce((a, f) => (f.evalNs > a.evalNs ? f : a), frames[0]!);
        if (run > 0) {
          runs.push(top.evalNs / 1e6);
          loads.push({ start, end: load() });
          worst.push(`run ${run}: frame ${top.frame} took ${(top.evalNs / 1e6).toFixed(3)} ms of the render worker's CPU`);
        }
      }
    } finally { l.stop(); }
    const judged = judgeLimit({ limit: FRAME_CPU_MS, runs, fingerprint: fingerprint(), loads });
    console.log(`${TAG} the render worker's busiest frame a run: ${judged.status} (limit ${FRAME_CPU_MS} ms; ${worst.join('; ')}${judged.reason ? `; ${judged.reason}` : ''}; load ${load().toFixed(1)} on ${cores()} cores)`);
    expect(judged.status === 'FAIL' || judged.status === 'BLOCKED' ? `${judged.status}: ${judged.reason ?? ''} (${worst.join('; ')})` : '', 'no render-worker frame passes 4 ms').toBe('');
    if (judged.status !== 'PASS') inconclusive(`the frames' CPU is a reading here, not a budget result: ${judged.reason ?? judged.status} (${show(runs)})`);
  // deadline: a release build of deep-logic and six runs of 240 frames; this only turns a hang into a failure
  }, TEST_MS);
});
