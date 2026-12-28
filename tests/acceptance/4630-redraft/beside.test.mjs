import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  ALWAYS_DRAWING_FLOOR, DRAWER, REAL_PIXELS, RUNS,
  frameBudgetCall, gpuLimitOf, inconclusive, ioregReadings, readingLine, requireDrawingAllTheTime, requireOutsideUse, requireReferenceMac, runWatched,
  sharesOf, showpiece, startDrawer, stopDrawer, useBuild, useDrawer, useOut,
} from './helpers.mjs';

const build = useBuild();
const drawer = useDrawer();
const out = useOut();
const ID = '#4630.e123e510';
const LONG = { timeout: 3_600_000 };

async function takeWay(way, duty) {
  const started = duty > 0 ? await startDrawer(drawer(), duty) : null;
  try {
    const { reply, samples, pid } = await runWatched(build.run(), out(), frameBudgetCall({ doc: showpiece(out(), REAL_PIXELS), pixels: REAL_PIXELS }));
    const isDrawer = started ? (client) => client.pid === started.pid : null;
    return { way, reply, ioreg: ioregReadings(samples, pid, isDrawer, (client) => client.pid !== pid) };
  } finally {
    if (started) await stopDrawer(started);
  }
}

describe(`${ID} a reference Mac's frame-budget run beside nothing, a quarter-time drawer and an always-drawing one`, () => {
  it(`${ID} the three ways' p95s and gpu_others are read, and beside the always-drawing process every run's gpu_others is at least 0.5 and the check reads INCONCLUSIVE naming its command`, LONG, async () => {
    const model = requireReferenceMac();
    const taken = [];
    for (const [way, duty] of [['nothing started beside it', 0], ['beside a process drawing a quarter of the time', 0.25], ['beside a process drawing all the time', 1]]) {
      const result = await takeWay(way, duty);
      gpuLimitOf(result.reply, way);
      console.log(`${ID} on ${model}: ${readingLine(way, result.reply, result.ioreg)}`);
      taken.push(result);
    }
    for (const { way, reply } of taken) {
      for (const [r, share] of sharesOf(reply.limits.gpu).entries()) assert.notEqual(share, null, `${way}: run ${r + 1}'s gpu_others is read`);
    }
    const { way, reply, ioreg } = taken[2];
    requireDrawingAllTheTime(way, ioreg);
    requireOutsideUse(way, ioreg);
    if (ioreg.top_outside[0]?.command !== DRAWER) inconclusive(`${way}: the always-drawing process wasn't the outside process that used the most GPU over the run, as ioreg counts it: ${JSON.stringify(ioreg.top_outside)}`);
    const gpu = reply.limits.gpu;
    for (const [r, share] of sharesOf(gpu).entries()) assert.ok(share >= ALWAYS_DRAWING_FLOOR, `beside the always-drawing process run ${r + 1}'s gpu_others is at least ${ALWAYS_DRAWING_FLOOR}, got ${share}`);
    assert.equal(gpu.verdict, 'INCONCLUSIVE', 'beside the always-drawing process the GPU limit reads INCONCLUSIVE');
    assert.equal(reply.verdict, 'INCONCLUSIVE', 'beside the always-drawing process the check reads INCONCLUSIVE');
    assert.deepEqual(gpu.others.shared.map((s) => s.run), Array.from({ length: RUNS }, (_, i) => i + 1), 'every run is named as shared');
    for (const s of gpu.others.shared) assert.match(s.command, new RegExp(DRAWER), `run ${s.run} names the always-drawing process's command`);
  });
});
