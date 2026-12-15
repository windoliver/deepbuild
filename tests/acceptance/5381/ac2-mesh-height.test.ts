import { describe, expect, it } from 'vitest';
import { TIMEOUT, job, meshArgs, openWorld, statusOf } from '../125/jobs/helpers.ts';

const AC2 = 'AC2 #5381.291a8169';
const PROMPT = 'a lighthouse keeper with a lamp';

describe(`${AC2} meshgen's mesh kind refuses a targets.height at or below 0 before its tool runs, naming the field`, () => {
  it(`${AC2} a mesh run with targets.height 1.8 runs to done, and runs with targets.height 0 and -1 are refused naming height with nothing reaching the provider`, async () => {
    const w = await openWorld();
    const valid = await job(w, meshArgs(PROMPT, { targets: { height: 1.8 } }));
    expect(statusOf(valid), `the mesh run with targets.height 1.8: ${valid.text.slice(0, 800)}`).toBe('done');
    expect(w.provider.submits.map((s) => s.stage), 'what the provider was asked for by the run with targets.height 1.8').toEqual(['text-to-3d']);
    for (const height of [0, -1]) {
      const from = w.provider.hits.length;
      const r = await job(w, meshArgs(PROMPT, { targets: { height } }));
      expect(statusOf(r), `the mesh run with targets.height ${height}: ${r.text.slice(0, 800)}`).toBe('refused');
      expect(String(r.value.reason ?? ''), `the refusal of targets.height ${height} names the field`).toMatch(/height/);
      expect(w.provider.hits.slice(from).map((h) => `${h.method} ${h.path}`), `what reached the provider by the time targets.height ${height} was answered`).toEqual([]);
    }
  }, TIMEOUT);
});
