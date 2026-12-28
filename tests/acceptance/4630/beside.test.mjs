import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  ALWAYS_DRAWING_FLOOR, NEIGHBOUR_COMMAND, REAL_PIXELS, RUNS,
  frameBudgetCall, gpuLimitOf, readingLine, requireReferenceMac, runOne, sharesOf, showpiece, startNeighbour, stopNeighbour, useBuild, useOut,
} from './helpers.mjs';

const build = useBuild();
const out = useOut();
const ID = '#4630.e123e510';
const LONG = { timeout: 3_600_000 };

async function realRunBeside(duty) {
  const neighbour = duty > 0 ? await startNeighbour(build.neighbour(), duty) : null;
  try {
    return runOne(build.run(), out(), frameBudgetCall({ doc: showpiece(out(), REAL_PIXELS), pixels: REAL_PIXELS }));
  } finally {
    if (neighbour) await stopNeighbour(neighbour);
  }
}

describe(`${ID} a reference Mac's frame-budget run beside nothing, a quarter-time drawer and an always-drawing one`, () => {
  it(`${ID} the three ways' p95s and gpu_others are read, and beside the always-drawing process every run's gpu_others is at least 0.5 and the check reads INCONCLUSIVE naming its command`, LONG, async () => {
    const model = requireReferenceMac();
    const ways = [['nothing started beside it', 0], ['beside a process drawing a quarter of the time', 0.25], ['beside a process drawing all the time', 1]];
    const replies = [];
    for (const [way, duty] of ways) {
      const reply = await realRunBeside(duty);
      gpuLimitOf(reply, way);
      console.log(`${ID} on ${model}: ${readingLine(way, reply)}`);
      replies.push(reply);
    }
    for (const [i, reply] of replies.entries()) {
      for (const [r, share] of sharesOf(reply.limits.gpu).entries()) assert.notEqual(share, null, `${ways[i][0]}: run ${r + 1}'s gpu_others is read`);
    }
    const always = replies[2];
    const gpu = always.limits.gpu;
    for (const [r, share] of sharesOf(gpu).entries()) assert.ok(share >= ALWAYS_DRAWING_FLOOR, `beside the always-drawing process run ${r + 1}'s gpu_others is at least ${ALWAYS_DRAWING_FLOOR}, got ${share}`);
    assert.equal(gpu.verdict, 'INCONCLUSIVE', 'beside the always-drawing process the GPU limit reads INCONCLUSIVE');
    assert.equal(always.verdict, 'INCONCLUSIVE', 'beside the always-drawing process the check reads INCONCLUSIVE');
    assert.deepEqual(gpu.others.shared.map((s) => s.run), Array.from({ length: RUNS }, (_, i) => i + 1), 'every run is named as shared');
    for (const s of gpu.others.shared) assert.match(s.command, new RegExp(NEIGHBOUR_COMMAND), `run ${s.run} names the always-drawing process's command`);
  });
});
