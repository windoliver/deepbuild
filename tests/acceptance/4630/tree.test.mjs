import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  ALWAYS_DRAWING_FLOOR, REAL_PIXELS,
  frameBudgetCall, gpuLimitOf, neighbourAsChild, readingLine, requireReferenceMac, runOne, sharesOf, showpiece, startNeighbour, stopNeighbour, useBuild, useOut,
} from './helpers.mjs';

const build = useBuild();
const out = useOut();
const ID = '#4630.195516f0';
const COUNTING_PLANT = 'reader_counts_every_process';
const CHILD_ALLOWANCE = 0.2;
const LONG = { timeout: 3_600_000 };

function realRun(what, { planted, child } = {}) {
  const call = frameBudgetCall({ doc: showpiece(out(), REAL_PIXELS), pixels: REAL_PIXELS, ...(child ? { child } : {}) });
  const reply = runOne(build.run(), out(), call, { planted });
  const gpu = gpuLimitOf(reply, what);
  console.log(`${ID}: ${readingLine(what, reply)}`);
  for (const [r, share] of sharesOf(gpu).entries()) assert.notEqual(share, null, `${what}: run ${r + 1}'s gpu_others is read`);
  return sharesOf(gpu);
}

function childReadsAsNoneStartedProblems(planted) {
  const suffix = planted ? ` under --planted ${planted}` : '';
  const none = realRun(`nothing started${suffix}`, { planted });
  const child = realRun(`the always-drawing process started as the run's child${suffix}`, { planted, child: neighbourAsChild(build.neighbour()) });
  const ceiling = Math.max(...none) + CHILD_ALLOWANCE;
  return child.flatMap((share, r) => (share > ceiling ? [`run ${r + 1} beside its own child reads gpu_others ${share}, above what the machine read with none started (at most ${Math.max(...none)}) by more than ${CHILD_ALLOWANCE}`] : []));
}

describe(`${ID} gpu_others counts only processes outside the run's tree`, () => {
  it(`${ID} with the always-drawing process started outside the run's tree, every run's gpu_others is at least 0.5`, LONG, async () => {
    requireReferenceMac();
    const neighbour = await startNeighbour(build.neighbour(), 1);
    let shares;
    try {
      shares = realRun('the always-drawing process started outside the run');
    } finally {
      await stopNeighbour(neighbour);
    }
    for (const [r, share] of shares.entries()) assert.ok(share >= ALWAYS_DRAWING_FLOOR, `run ${r + 1}'s gpu_others is at least ${ALWAYS_DRAWING_FLOOR}, got ${share}`);
  });

  it(`${ID} started as a child of the run, the always-drawing process reads what the machine read with none started`, LONG, () => {
    requireReferenceMac();
    assert.deepEqual(childReadsAsNoneStartedProblems(), []);
  });

  it(`${ID} a planted reader that counts every process calls the child another's and fails this criterion`, LONG, () => {
    requireReferenceMac();
    const problems = childReadsAsNoneStartedProblems(COUNTING_PLANT);
    assert.ok(problems.length > 0, `--planted ${COUNTING_PLANT} reads the child as another's`);
  });
});
