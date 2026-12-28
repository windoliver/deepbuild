import { describe, expect, it } from 'vitest';
import { INCH_CUBE } from './cad.ts';
import { AC, OCCT, TIMEOUT, hubOf, lastPos, proof, runJob, statusOf, unblockAsks } from './helpers.ts';

describe(`${AC[2]} With no tool installed, the job is BLOCKED with one unblock ask, answered once, and never PASS`, () => {
  it(`${AC[2]} with no tessellate tool installed, the job on ${OCCT} run twice is BLOCKED naming the tool, both replies carry its one unblock ask, and nothing starts or is kept`, async () => {
    const w = await hubOf('main');
    const pos = await lastPos(w);
    const once = await runJob(w, OCCT, INCH_CUBE);
    const twice = await runJob(w, OCCT, INCH_CUBE);
    const asks = await unblockAsks(w, pos);
    proof('ac2-blocked.json', { once: once.outcome.value, twice: twice.outcome.value, asks });
    for (const [label, r] of [['run once', once], ['run again', twice]] as const) {
      expect(statusOf(r.outcome), `the job, ${label}, is BLOCKED, never done: ${r.outcome.text.slice(0, 800)}`).toBe('BLOCKED');
      expect(String(r.outcome.value.cause ?? ''), `the job, ${label}, names ${OCCT} in its cause`).toContain(OCCT);
      expect(r.outcome.value.outputs, `the job, ${label}, keeps no output`).toBeUndefined();
      expect(r.started, `the job, ${label}, starts no process`).toBe(0);
    }
    expect(asks.length, `one unblock ask over both runs: ${JSON.stringify(asks).slice(0, 1200)}`).toBe(1);
    expect(asks[0]!.text, 'the ask names the tool').toContain(OCCT);
    expect([once.outcome.value.ask, twice.outcome.value.ask], 'both replies carry that one ask').toEqual([asks[0]!.handle, asks[0]!.handle]);
  }, TIMEOUT);
});
