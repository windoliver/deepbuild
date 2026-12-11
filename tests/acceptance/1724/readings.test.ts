import { afterEach, describe, expect, it } from 'vitest';
import { readEvidence } from '../806/helpers.ts';
import { AC, CLEAN, SCENE_CHECKS, TEST_MS, cleanup, judged, keepReadings, readingsOf, sceneRun, settled, verdictsOf } from './helpers.ts';

afterEach(cleanup, 120_000);

const NAMES = SCENE_CHECKS.map((c) => c.name);

describe(`${AC.readings} the run's readings are kept as evidence by hash and never pass or fail it`, () => {
  it(`${AC.readings} the readings and the transcript of calls by hash are kept in the evidence store by their hash, and the claim's verdict names none of them`, async () => {
    const s = await sceneRun(AC.readings, CLEAN(), 'readings');
    const readings = readingsOf(s.r, await settled(s.r.hub, () => true, 0));
    expect(readings.calls, `${AC.readings} the run counts its calls`).toBe(s.r.calls.length);
    const kept = await keepReadings(s.r, AC.readings, readings);
    expect(kept.sha, `${AC.readings} deep_evidence answers the readings' hash: ${JSON.stringify(kept.value)}`).toBe(kept.value['expected']);
    const stored = JSON.parse((await readEvidence(s.r.home, kept.sha)).toString('utf8'));
    expect(stored.readings, `${AC.readings} the store holds the readings by their hash`).toEqual(readings);
    expect(stored.transcript.length, `${AC.readings} and every call with its arguments and reply by hash`).toBe(s.r.calls.length);
    const { events, verdict } = await judged(s.r, s.claim, NAMES);
    expect(String(verdict?.data['outcome']), `${AC.readings} the verdict stands on the checks`).toBe('PASS');
    expect(verdictsOf(events, s.claim).some((v) => JSON.stringify(v.data).includes(kept.sha)), `${AC.readings} no verdict names the readings`).toBe(false);
  }, TEST_MS);

  it(`${AC.readings} planted: readings that count refusals and asks leave the verdict PASS`, async () => {
    const s = await sceneRun(AC.readings, CLEAN(), 'readings-planted');
    const kept = await keepReadings(s.r, AC.readings, { calls: 99, refusals: 42, rounds: 17, tokens: [1_000_000], asks: 3 });
    expect(kept.sha, `${AC.readings} the planted readings are kept by their hash`).toBe(kept.value['expected']);
    const { verdict } = await judged(s.r, s.claim, NAMES);
    expect(String(verdict?.data['outcome']), `${AC.readings} readings of 42 refusals and 3 asks neither fail nor pass the run: ${JSON.stringify(verdict?.data ?? 'none').slice(0, 600)}`).toBe('PASS');
  }, TEST_MS);
});
