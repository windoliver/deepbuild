import { afterEach, describe, expect, it } from 'vitest';
import { AC, CLEAN, FLOATING, SCENE_CHECKS, TEST_MS, TWIN, claimOf, cleanup, evidenceOf, judged, runsOn, sceneRun, settled, type JsonObject } from './helpers.ts';

afterEach(cleanup, 120_000);

const NAMES = SCENE_CHECKS.map((c) => c.name);

async function verdictFor(document: JsonObject, label: string) {
  const s = await sceneRun(AC.claim, document, label);
  const claim = s.claim.startsWith('claim:') ? s.claim : claimOf(await settled(s.r.hub, () => true, 0), s.r);
  expect(claim, `${AC.claim} deep_claim names the claim it made`).toMatch(/^claim:/);
  const { events, verdict } = await judged(s.r, claim, NAMES);
  return { s, claim, runs: runsOn(events, claim), verdict };
}

describe(`${AC.claim} the claim's verdict is PASS from the three checks' runs alone`, () => {
  it(`${AC.claim} the scene's claim has finished, passed runs of document.validate, geometry.audit and document.determinism, and its verdict is PASS`, async () => {
    const { claim, runs, verdict } = await verdictFor(CLEAN(), 'claim');
    for (const c of SCENE_CHECKS) {
      const mine = runs.filter((x) => x.check.includes(c.name));
      expect(mine.length, `${AC.claim} ${claim} has a run of ${c.name} (${c.kind}): ${JSON.stringify(runs)}`).toBeGreaterThan(0);
      expect(mine.every((x) => x.outcome === 'passed'), `${AC.claim} every run of ${c.name} (${c.kind}) on ${claim} passed: ${JSON.stringify(mine.map((x) => x.outcome))}`).toBe(true);
    }
    expect(runs.every((x) => NAMES.some((n) => x.check.includes(n))), `${AC.claim} ${claim}'s runs are the three checks' alone: ${JSON.stringify(runs.map((x) => x.check))}`).toBe(true);
    expect(String(verdict?.data['outcome']), `${AC.claim} ${claim}'s verdict: ${JSON.stringify(verdict?.data ?? 'none').slice(0, 900)}`).toBe('PASS');
  }, TEST_MS);

  it(`${AC.claim} planted twin: the crate 0.2 m above the slab makes geometry.audit fail and the verdict FAIL, naming ${FLOATING}`, async () => {
    const { s, claim, runs, verdict } = await verdictFor(TWIN(), 'claim-twin');
    const audit = runs.filter((x) => x.check.includes('scene-audit')).at(-1);
    expect(audit?.outcome, `${AC.claim} ${claim}: geometry.audit's run on the twin: ${JSON.stringify(audit?.finished?.data ?? 'none').slice(0, 900)}`).toBe('failed');
    const evidence = await evidenceOf(s.r.home, audit?.finished);
    expect(`${evidence} ${JSON.stringify(audit?.finished?.data ?? {})}`, `${AC.claim} geometry.audit's run names the floating item`).toMatch(new RegExp(`\\b${FLOATING}\\b`));
    expect(String(verdict?.data['outcome']), `${AC.claim} ${claim}'s verdict on the twin: ${JSON.stringify(verdict?.data ?? 'none').slice(0, 900)}`).toBe('FAIL');
    expect(JSON.stringify(verdict?.data ?? {}), `${AC.claim} the FAIL names ${FLOATING}`).toMatch(new RegExp(`\\b${FLOATING}\\b`));
  }, TEST_MS);
});
