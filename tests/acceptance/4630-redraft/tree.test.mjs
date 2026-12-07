import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  ALWAYS_DRAWING_FLOOR, DRAWER, REAL_PIXELS,
  drawerAsChild, frameBudgetCall, gpuLimitOf, inconclusive, ioregReadings, readingLine, requireDrawingAllTheTime, requireOutsideUse, requireReferenceMac,
  runWatched, sharesOf, showpiece, startDrawer, stopDrawer, useBuild, useDrawer, useOut,
} from './helpers.mjs';

const build = useBuild();
const drawer = useDrawer();
const out = useOut();
const ID = '#4630.195516f0';
const COUNTING_PLANT = 'reader_counts_every_process';
const SAME_MACHINE = 0.15;
const CHILD_SEEN = 0.3;
const LONG = { timeout: 3_600_000 };
const isDrawer = (client) => client.command === DRAWER;

async function realRun(what, { planted, child, drawing } = {}) {
  const call = frameBudgetCall({ doc: showpiece(out(), REAL_PIXELS), pixels: REAL_PIXELS, ...(child ? { child } : {}) });
  const { reply, samples, pid } = await runWatched(build.run(), out(), call, { planted });
  const gpu = gpuLimitOf(reply, what);
  const ioreg = ioregReadings(samples, pid, drawing ? isDrawer : null, (client) => client.pid !== pid && !(child && isDrawer(client)));
  console.log(`${ID}: ${readingLine(what, reply, ioreg)}`);
  for (const [r, share] of sharesOf(gpu).entries()) assert.notEqual(share, null, `${what}: run ${r + 1}'s gpu_others is read`);
  return { shares: sharesOf(gpu), ioreg };
}

async function childReadsAsNoneStartedProblems(planted) {
  const suffix = planted ? ` under --planted ${planted}` : '';
  const none = await realRun(`nothing started${suffix}`, { planted });
  const what = `the always-drawing process started as the run's child${suffix}`;
  const child = await realRun(what, { planted, child: drawerAsChild(drawer()), drawing: true });
  requireDrawingAllTheTime(what, child.ioreg);
  if (!(child.ioreg.drawer >= CHILD_SEEN)) {
    inconclusive(`${what}: the child used as little as ${child.ioreg.drawer} of a run's length of GPU time, as ioreg counts it, under the ${CHILD_SEEN} a reader counting it would add above the ${SAME_MACHINE} allowed`);
  }
  if (child.ioreg.outside_call - none.ioreg.outside_call > SAME_MACHINE) {
    inconclusive(`${what}: the processes outside the run's tree used ${child.ioreg.outside_call} of the GPU beside the drawing child and ${none.ioreg.outside_call} with none started, as ioreg counts them (${JSON.stringify(child.ioreg.top_outside)} against ${JSON.stringify(none.ioreg.top_outside)}): the machine itself read more beside the child, as WindowServer does with the display awake, so what it read with none started can't be had; run with the display asleep (README)`);
  }
  const ceiling = Math.max(...none.shares) + SAME_MACHINE;
  return child.shares.flatMap((share, r) => (share > ceiling ? [`run ${r + 1} beside its own child reads gpu_others ${share}, above what the machine read with none started (at most ${Math.max(...none.shares)}) by more than ${SAME_MACHINE}`] : []));
}

describe(`${ID} gpu_others counts only processes outside the run's tree`, () => {
  it(`${ID} with the always-drawing process started outside the run's tree, every run's gpu_others is at least 0.5`, LONG, async () => {
    requireReferenceMac();
    const what = 'the always-drawing process started outside the run';
    const started = await startDrawer(drawer(), 1);
    let taken;
    try {
      taken = await realRun(what, { drawing: true });
    } finally {
      await stopDrawer(started);
    }
    requireDrawingAllTheTime(what, taken.ioreg);
    requireOutsideUse(what, taken.ioreg);
    for (const [r, share] of taken.shares.entries()) assert.ok(share >= ALWAYS_DRAWING_FLOOR, `run ${r + 1}'s gpu_others is at least ${ALWAYS_DRAWING_FLOOR}, got ${share}`);
  });

  it(`${ID} started as a child of the run, the always-drawing process reads what the machine read with none started`, LONG, async () => {
    requireReferenceMac();
    assert.deepEqual(await childReadsAsNoneStartedProblems(), []);
  });

  it(`${ID} a planted reader that counts every process calls the child another's and fails this criterion`, LONG, async () => {
    requireReferenceMac();
    const problems = await childReadsAsNoneStartedProblems(COUNTING_PLANT);
    assert.ok(problems.length > 0, `--planted ${COUNTING_PLANT} reads the child as another's`);
  });
});
