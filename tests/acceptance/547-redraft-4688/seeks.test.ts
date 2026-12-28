import { describe, expect, it } from 'vitest';
import {
  CACHE_BUDGET, KEYFRAME_STEPS, LIMIT_MS, PLANT, SEEKS, TAG, TEST_MS,
  bench, bytesUnder, fitMachine, prebuild, reading, readingText, recordMatch, seekName, seekOnce, show,
  type Landed, type Reading,
} from './helpers.ts';

prebuild();

describe('#547.636c1d36 seeks into a recorded 72,000-step, 300-unit match at 30 Hz', () => {
  it('#547.636c1d36 a recorded 72,000-step, 300-unit match at 30 Hz lands each of 20 seeded seeks within 2 s on the reference Mac with keyframes under a 512 MiB cache budget', async (ctx) => {
    const m = await recordMatch([]);
    try {
      const cache = bytesUnder(m.cache);
      expect(cache.files, `the recorded match spilled keyframes to its cache folder: ${show(cache)}`).toBeGreaterThan(0);
      expect(cache.bytes, `the keyframes hold ${cache.bytes} bytes in the cache, over its ${CACHE_BUDGET}-byte budget`).toBeLessThanOrEqual(CACHE_BUDGET);
      const landed: Landed[] = [];
      for (let n = 0; n < SEEKS; n++) landed.push(await seekOnce(m, n));
      const wrong = landed.filter((l) => JSON.stringify(l.deep) !== JSON.stringify(m.straight.get(l.to))).map((l) => `${seekName(l)} gives ${show(l.deep)}, the straight run ${show(m.straight.get(l.to))}`);
      expect(wrong, `each seek lands on the state the straight run reached`).toEqual([]);
      const far = landed.filter((l) => l.to + 1 - l.from > KEYFRAME_STEPS).map((l) => `${seekName(l)} re-runs ${l.to + 1 - l.from} steps, over 10 s of play (${KEYFRAME_STEPS})`);
      expect(far, 'each seek re-runs at most 10 s of steps from a keyframe').toEqual([]);
      const b = await bench();
      const machine = b.fingerprint();
      const unfit = fitMachine(b, machine);
      const readings: Reading[] = [];
      for (const l of landed) readings.push(await reading(m, l, machine));
      for (const r of readings) console.log(`${TAG} ${readingText(r)}`);
      const failed = readings.filter((r) => r.verdict.status === 'FAIL' || r.verdict.status === 'BLOCKED').map(readingText);
      expect(failed, `every seek lands within ${LIMIT_MS} ms`).toEqual([]);
      const loadRead = readings.filter((r) => r.verdict.status === 'INCONCLUSIVE' && unfit.length === 0 && r.idleOk).map(readingText);
      expect(loadRead, 'on a fit reference Mac with a core or more idle over every run, no seek reads INCONCLUSIVE').toEqual([]);
      const unsure = readings.filter((r) => r.verdict.status !== 'PASS');
      if (unsure.length) ctx.skip(`INCONCLUSIVE ${unfit.length ? unfit.join('; ') : 'a run left under one core idle'}: ${unsure.map(readingText).join(' | ')}`);
      expect(readings.map((r) => r.verdict.status), 'each of the 20 seeks reads PASS').toEqual(Array(SEEKS).fill('PASS'));
    } finally {
      m.s.stop();
    }
  }, TEST_MS); // deadline: a release build, 72,000 steps and 120 timed seek runs; this only turns a hang into a failure

  it('#547.636c1d36 a planted ring held to 64 MiB, keyframes kept in it, misses 2 s on a seek of the recorded match, naming the seek', async (ctx) => {
    const m = await recordMatch([PLANT]);
    try {
      const landed: Landed[] = [];
      for (let n = 0; n < SEEKS; n++) landed.push(await seekOnce(m, n));
      const wrong = landed.filter((l) => JSON.stringify(l.deep) !== JSON.stringify(m.straight.get(l.to))).map((l) => `${seekName(l)} gives ${show(l.deep)}, the straight run ${show(m.straight.get(l.to))}`);
      expect(wrong, 'the planted ring still lands each seek on the straight run\'s state').toEqual([]);
      const b = await bench();
      const machine = b.fingerprint();
      const unfit = fitMachine(b, machine);
      const order = [...landed].sort((x, y) => (y.to - y.from) - (x.to - x.from));
      const passed: Reading[] = [];
      const unsure: Reading[] = [];
      let missed: Reading | undefined;
      let loadRead: Reading | undefined;
      for (const l of order) {
        const r = await reading(m, l, machine);
        console.log(`${TAG} planted ${readingText(r)}`);
        if (r.verdict.status === 'FAIL') { missed = r; break; }
        if (r.verdict.status === 'PASS') { passed.push(r); continue; }
        if (unfit.length === 0 && r.idleOk) { loadRead = r; break; }
        unsure.push(r);
        if (unfit.length) break;
      }
      expect(loadRead ? readingText(loadRead) : null, 'on a fit reference Mac with a core or more idle over every run, the planted seek does not read INCONCLUSIVE').toBeNull();
      if (!missed && unsure.length) ctx.skip(`INCONCLUSIVE ${unfit.length ? unfit.join('; ') : 'a run left under one core idle'}: ${unsure.map(readingText).join(' | ')}`);
      expect(missed ? seekName(missed) : null, `the planted ring misses ${LIMIT_MS} ms on a seek: ${passed.map(readingText).join(' | ')}`).not.toBeNull();
      expect(missed!.verdict.status, `the planted ring misses 2 s on ${seekName(missed!)}`).toBe('FAIL');
      console.log(`${TAG} the planted ring misses 2 s on ${seekName(missed!)}`);
    } finally {
      m.s.stop();
    }
  }, TEST_MS); // deadline: a release build, 72,000 steps and the planted ring's long seeks; this only turns a hang into a failure
});
