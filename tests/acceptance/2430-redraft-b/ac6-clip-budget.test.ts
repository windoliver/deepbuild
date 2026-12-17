import { describe, expect, it } from 'vitest';
import { beginJob } from '../1923/helpers.ts';
import {
  CRITERION, LIMIT_S, PATIENCE_S, TIMEOUT, character, inconclusive, jobThrough, judgedClipSeconds, meshArgs, openWorld, patientMcp, statusOf,
} from './helpers.ts';

describe(`${CRITERION} budget on the reference Mac: keying and registering a 145-frame clip of 720 px takes under 60 s off the UI thread, judged by scripts/benchmark.mjs judgeLimit`, () => {
  it(`${CRITERION} the suite's Codex-named deep mcp client, given tool_timeout_sec ${PATIENCE_S}, gets the reply of a deep_job call that runs past 55 s, so a run over the budget is read rather than cut off`, async () => {
    const w = await openWorld();
    const patient = await patientMcp(w);
    w.provider.script = () => ({ files: { glb: character() }, polls: [{ retryAfter: 60 }] });
    const args = meshArgs('a lamplighter who waits a minute before the lamp is lit');
    const start = performance.now();
    const asked = jobThrough(patient, args).then((o) => ({ o, s: performance.now() }));
    const plain = beginJob(w.mcp, args).outcome.then((o) => ({ o, s: performance.now() }));
    const [{ o: r, s: end }, cut] = await Promise.all([asked, plain]);
    const seconds = (end - start) / 1000;
    console.log(`${CRITERION} a mesh run held 60 s by its provider: the Codex-named client got ${statusOf(r)} after ${seconds.toFixed(1)} s; the plain client got ${cut.o.text.slice(0, 300)} after ${((cut.s - start) / 1000).toFixed(1)} s`);
    expect(statusOf(r), `the Codex-named client's reply: ${r.text.slice(0, 1500)}`).toBe('done');
    expect(seconds, 'the call ran past the 55 s a plain client is answered within').toBeGreaterThan(55);
  }, TIMEOUT);

  it(`${CRITERION} a drawing with motion whose provider delivers a 145-frame 720 × 720 H.264 clip stores its flipbook under ${LIMIT_S} s from the clip's last byte to deep_job's reply, five runs after a warm-up`, async () => {
    const { status, told } = await judgedClipSeconds();
    expect(status, told).not.toBe('FAIL');
    if (status !== 'PASS') inconclusive(told);
  }, TIMEOUT);

  it(`${CRITERION} planted clip-key-slow, which waits 0.5 s after keying each frame, reads FAIL against the ${LIMIT_S} s budget`, async () => {
    const { status, told } = await judgedClipSeconds('clip-key-slow');
    expect(status, told).not.toBe('PASS');
    if (status !== 'FAIL') inconclusive(told);
  }, TIMEOUT);
});
