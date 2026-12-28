import { afterEach, describe, it } from 'vitest';
import {
  AC2, AUDIT, CRATE, FLOATING_CODE, FLOATING_MOVED, RESTING_MOVED, TEST_MS, THREE, claimAndRunEach, cleanup, evidenceText, judgedBy, must, namesItem, openSession,
  outcomeOf, runsOf, sayRuns, sayVerdicts, showThenMove,
} from './helpers.ts';

afterEach(cleanup, 60_000);

const NAMES = THREE.map((c) => c.name);

describe(`${AC2} the scene run's claim is judged by its three document checks' runs alone`, () => {
  it(`${AC2} with the crate moved along the slab, deep_run of each check passes and the claim's verdict is PASS from those three runs alone`, async () => {
    const { hub, s } = await openSession(AC2);
    await showThenMove(s, RESTING_MOVED, AC2);
    const { claim, events, ran } = await claimAndRunEach(hub, s, AC2);
    for (const r of ran) must(r.value?.outcome === 'passed', `${AC2} ${claim}: deep_run of ${String(r.value?.check ?? r.value?.results?.[0]?.check)} must pass on the patched revision: ${JSON.stringify(r.value).slice(0, 900)}`);
    const runs = runsOf(events, claim);
    const others = runs.filter((r) => !NAMES.some((n) => r.check.includes(n)));
    must(others.length === 0, `${AC2} ${claim}: only ${NAMES.join(', ')} judge the claim; it also ran ${others.map((r) => r.check).join(', ')}`);
    for (const n of NAMES) {
      const mine = runs.filter((r) => r.check.includes(n));
      must(mine.length > 0 && mine.every((r) => r.finished?.data.outcome === 'passed'), `${AC2} ${claim}: ${n}'s runs on the claim must all finish passed: ${sayRuns(events, claim)}`);
    }
    const last = judgedBy(events, claim).at(-1);
    must(outcomeOf(last) === 'PASS', `${AC2} ${claim}: the verdict is PASS from the runs of ${NAMES.join(', ')}: ${sayVerdicts(judgedBy(events, claim))}`);
  }, TEST_MS);

  it(`${AC2} planted twin: the patch lifts the crate 0.2 m above the slab, so ${AUDIT.kind} FAILs naming ${CRATE} and the claim's verdict is FAIL naming ${CRATE}`, async () => {
    const { w, hub, s } = await openSession(AC2);
    await showThenMove(s, FLOATING_MOVED, AC2);
    const { claim, events, ran } = await claimAndRunEach(hub, s, AC2);
    const audit = ran[THREE.indexOf(AUDIT)]!;
    must(audit.value?.outcome === 'failed', `${AC2} ${claim}: deep_run of ${AUDIT.name} must fail on the revision with ${CRATE} floating: ${JSON.stringify(audit.value).slice(0, 900)}`);
    const runs = runsOf(events, claim).filter((r) => r.check.includes(AUDIT.name) && r.finished);
    must(runs.length > 0 && runs.every((r) => r.finished!.data.outcome === 'failed'), `${AC2} ${claim}: ${AUDIT.name}'s runs must finish failed: ${sayRuns(events, claim)}`);
    const evidence = await evidenceText(w, runs.at(-1)!.finished);
    must(evidence.includes(FLOATING_CODE) && namesItem(evidence, CRATE), `${AC2} ${claim}: ${AUDIT.name}'s evidence must name ${CRATE} with ${FLOATING_CODE}: ${evidence.slice(0, 1200) || 'none'}`);
    const last = judgedBy(events, claim).at(-1);
    must(outcomeOf(last) === 'FAIL', `${AC2} ${claim}: the verdict is FAIL once ${AUDIT.name} fails: ${sayVerdicts(judgedBy(events, claim))}`);
    must(namesItem(JSON.stringify(last!.data), CRATE), `${AC2} ${claim}: the FAIL names ${CRATE}: ${sayVerdicts([last!])}`);
  }, TEST_MS);
});
