import { afterEach, describe, expect, it } from 'vitest';
import {
  AC2, AUDIT, CHECK_NAMES, FLOATING_ITEM, TEST_MS, checksRunOn, cleanup, evidenceText, finishedOutcomes, judgedBy, namesItem, outcomeOf, runsOfCheck, sayRuns,
  sayVerdicts, sceneRun,
} from './helpers.ts';

afterEach(cleanup, 60_000);

describe(`${AC2} the scene run's claim is judged by its three document checks alone`, () => {
  it(`${AC2} the resting scene's claim reads PASS from passed runs of document.validate, geometry.audit and document.determinism and no other check`, async () => {
    const { claim, events } = await sceneRun(false, `${AC2} the resting scene:`);
    const runs = sayRuns(events, claim);
    for (const name of CHECK_NAMES) {
      const outcomes = finishedOutcomes(events, claim, name);
      expect(outcomes.length, `${AC2} ${name} has a finished run on ${claim}; runs: ${runs}`).toBeGreaterThan(0);
      expect(outcomes.every((o) => o === 'passed'), `${AC2} every run of ${name} on ${claim} passed; runs: ${runs}`).toBe(true);
    }
    const others = checksRunOn(events, claim).filter((check) => !CHECK_NAMES.some((name) => check.includes(name)));
    expect(others, `${AC2} no check but the spec's three ran on ${claim}; runs: ${runs}`).toEqual([]);
    const verdicts = judgedBy(events, claim);
    const last = verdicts.at(-1);
    expect(outcomeOf(last), `${AC2} ${claim}'s verdict is PASS; verdicts: ${sayVerdicts(verdicts)}; runs: ${runs}`).toBe('PASS');
    const lastFinish = Math.max(...CHECK_NAMES.flatMap((name) => runsOfCheck(events, claim, name).map((r) => r.finished?.log_pos ?? Infinity)));
    expect(verdicts.some((v) => outcomeOf(v) === 'PASS' && v.log_pos < lastFinish), `${AC2} no PASS on ${claim} comes before its checks' runs finished; verdicts: ${sayVerdicts(verdicts)}`).toBe(false);
  }, TEST_MS);

  it(`${AC2} the planted twin, the crate patched 0.2 m above the slab, makes geometry.audit FAIL and the verdict FAIL, each naming the crate`, async () => {
    const { w, claim, events } = await sceneRun(true, `${AC2} the planted twin:`);
    const runs = sayRuns(events, claim);
    const audits = runsOfCheck(events, claim, AUDIT);
    expect(audits.length, `${AC2} ${AUDIT} ran on ${claim}; runs: ${runs}`).toBeGreaterThan(0);
    expect(audits.every((r) => r.finished?.data.outcome === 'failed'), `${AC2} every run of ${AUDIT} on ${claim} failed; runs: ${runs}`).toBe(true);
    for (const r of audits) {
      const text = `${JSON.stringify(r.finished?.data ?? {})}\n${await evidenceText(w, r.finished)}`;
      expect(namesItem(text, FLOATING_ITEM), `${AC2} ${AUDIT}'s run ${r.run} names ${FLOATING_ITEM}: ${text.slice(0, 1200)}`).toBe(true);
    }
    const verdicts = judgedBy(events, claim);
    const last = verdicts.at(-1);
    expect(outcomeOf(last), `${AC2} ${claim}'s verdict is FAIL; verdicts: ${sayVerdicts(verdicts)}; runs: ${runs}`).toBe('FAIL');
    expect(namesItem(JSON.stringify(last!.data), FLOATING_ITEM), `${AC2} ${claim}'s FAIL names ${FLOATING_ITEM}: ${sayVerdicts([last!])}`).toBe(true);
    expect(verdicts.some((v) => outcomeOf(v) === 'PASS'), `${AC2} no verdict on ${claim} reads PASS; verdicts: ${sayVerdicts(verdicts)}`).toBe(false);
  }, TEST_MS);
});
