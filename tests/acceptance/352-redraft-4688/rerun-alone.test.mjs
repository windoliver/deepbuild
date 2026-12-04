import assert from 'node:assert/strict';
import { test } from 'node:test';
import { claimTimed, CORES, missingBuild, r1Of, runsOf, shown, sleep, underLoad, verdictOf, World } from './helpers.mjs';

test(`#352.d7ef24cb a timing check's run that fails with 0.4 cores idle at a load of 0.5 on 4 cores is set aside, rerun alone once, and the rerun decides; the verdict keeps the set-aside run with its idle and its load`, { timeout: 1_200_000 }, async () => { // deadline: a definition lock, two check runs, a 60 s wait for the cart's time and the verdict
  assert.deepEqual(missingBuild(), [], 'build the CLI and the native helpers first (README, Run)');
  const w = new World({ idle: 400, load: 0.5 });
  try {
    await w.startHub();
    const { claim, readyAt } = await claimTimed(w, 60_000);
    let all = await w.until((x) => { const [r] = runsOf(x, claim); return underLoad(x).length > 0 || r?.outcome === 'passed' || (r?.outcome != null && verdictOf(x, claim, r.endPos) !== undefined); }, 300_000); // deadline: the claim's first run starts and ends within 5 min
    await sleep(5000); // deadline: a set-aside record written just after the run's end shows in the record
    all = await w.events();
    const [first] = runsOf(all, claim);
    assert.ok(first, `the claim's timing check ran: ${shown(all, claim)}`);
    if (first.outcome !== 'failed' && underLoad(all).length === 0) throw Error(`BLOCKED: the first run had to fail before the cart's time ${readyAt}, and ended ${first.outcome}: ${shown(all, claim)}`);
    const aside = underLoad(all);
    assert.equal(aside.length, 1, `the run that failed with 0.4 cores idle at a load of 0.5 on ${CORES} cores is set aside, once: ${shown(all, claim)}`);
    assert.equal(aside[0].data.run, first.run, `the run set aside is the failed run ${first.run}: ${shown(all, claim)}`);
    assert.equal(aside[0].data.idle, 400, 'the set-aside run keeps its idle reading');
    assert.equal(aside[0].data.load, 0.5, 'the set-aside run keeps its load reading');
    assert.equal(aside[0].data.cores, CORES, 'the set-aside run keeps the cores');
    while (Date.now() <= readyAt + 1000) await sleep(500); // deadline: the cart's time passes, so a rerun from now on passes
    w.setIdle(2000);
    all = await w.until((x) => { const runs = runsOf(x, claim); return runs.length >= 2 && runs.every((r) => r.outcome !== null) && verdictOf(x, claim, runs.at(-1).endPos) !== undefined; }, 600_000); // deadline: the rerun alone and its verdict within 10 min
    await sleep(5000); // deadline: a third run, if the hub started one, shows in the record
    all = await w.events();
    const runs = runsOf(all, claim);
    assert.equal(runs.length, 2, `the set-aside run is rerun alone exactly once: ${shown(all, claim)}`);
    const rerun = runs[1];
    assert.ok(rerun.pos > aside[0].log_pos, `the rerun ${rerun.run} starts after its run was set aside: ${shown(all, claim)}`);
    assert.equal(rerun.outcome, 'passed', `the rerun alone passes, the cart's time being past: ${shown(all, claim)}`);
    const verdict = verdictOf(all, claim, rerun.endPos);
    assert.ok(verdict, `a verdict follows the rerun: ${shown(all, claim)}`);
    const r1 = r1Of(verdict);
    assert.ok(r1, `the verdict judges R1: ${shown(all, claim)}`);
    assert.deepEqual(r1.runs.counted, [rerun.run], `the rerun alone decides: R1 counts ${rerun.run} and not the set-aside ${first.run}: ${shown(all, claim)}`);
    assert.equal(r1.outcome, 'PASS', `the rerun passed, so R1 passes: ${shown(all, claim)}`);
    const kept = verdict.data.reasons.filter((line) => line.includes(first.run));
    assert.ok(kept.some((line) => /\b0\.4\b/.test(line) && /\b0\.5\b/.test(line)), `the verdict keeps the set-aside run ${first.run} with its 0.4 cores idle and its load of 0.5: ${JSON.stringify(verdict.data.reasons)}`);
  } finally {
    await w.stop();
  }
});

test(`#352.d7ef24cb a timing check's run that fails with 1.5 cores idle at a load of 200 on 4 cores counts as failed: nothing set aside, no rerun alone`, { timeout: 900_000 }, async () => { // deadline: a definition lock, one check run and the verdict
  assert.deepEqual(missingBuild(), [], 'build the CLI and the native helpers first (README, Run)');
  const w = new World({ idle: 1500, load: 200 });
  try {
    await w.startHub();
    const { claim } = await claimTimed(w, 3_600_000);
    let all = await w.until((x) => { const runs = runsOf(x, claim); return runs.length > 0 && runs.every((r) => r.outcome !== null) && verdictOf(x, claim, runs.at(-1).endPos) !== undefined; }, 600_000); // deadline: the run and its verdict within 10 min
    await sleep(5000); // deadline: a rerun, if the hub started one, shows in the record
    all = await w.events();
    const runs = runsOf(all, claim);
    assert.ok(runs.length > 0, `the claim's timing check ran: ${shown(all, claim)}`);
    const [first] = runs;
    assert.equal(first.outcome, 'failed', `the run fails before the cart's time: ${shown(all, claim)}`);
    assert.deepEqual(underLoad(all).map((e) => e.data.run), [], `with 1.5 cores idle the failed run ${first.run} is not set aside, whatever the load of 200: ${shown(all, claim)}`);
    assert.equal(runs.length, 1, `no rerun alone follows a counted failure: ${shown(all, claim)}`);
    const r1 = r1Of(verdictOf(all, claim, first.endPos));
    assert.ok(r1, `the verdict judges R1: ${shown(all, claim)}`);
    assert.ok(r1.runs.counted.includes(first.run), `the failed run ${first.run} counts: ${shown(all, claim)}`);
    assert.equal(r1.outcome, 'FAIL', `R1 fails on its counted failure: ${shown(all, claim)}`);
  } finally {
    await w.stop();
  }
});
