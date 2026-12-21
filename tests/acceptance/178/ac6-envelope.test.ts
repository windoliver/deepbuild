import { describe, expect, it } from 'vitest';
import { fingerprint, idleMark, idleSince, judgeMachine } from '../../../scripts/benchmark.mjs';
import { envelopeDoc } from './fixtures.ts';
import {
  AC, TIMEOUT, expectJudged, finalCall, finalOf, frameAt, framesOf, idsOf, judgeReading, pixelsOf, sub, timedFinal, uniformHdr, useDir, useGpu, writeJson,
  type Size,
} from './helpers.ts';

const gpu = useGpu({ release: true });
const dir = useDir();
const HD: Size = [1920, 1080];
const GB = 1_000_000_000;
const IN_FRAME = ['face', 'hair_card', 'dropped', 'bottle', 'can', 'cube'];

describe(`${AC[6]} a final of the envelope's scene within the final's time and memory`, () => {
  it(`${AC[6]} the envelope stand-in, with skin, hair, a fog volume and a physics world in frame, renders a 1080p final at 1,024 samples in under 60 s a frame and under 4 GB`, () => {
    const machine = judgeMachine(fingerprint());
    const idleCores = idleSince(idleMark());
    const out = dir(); const env = uniformHdr(out);
    const doc = writeJson(out, 'envelope', envelopeDoc(env.sha, HD));
    const frames = 2;
    const run = timedFinal(gpu(), out, finalCall(doc, { path: { samples: 1024 }, size: HD, fps: 30, from: 30, frames, store: sub(out, 'store'), assets: { [env.sha]: env.path } }));
    expect(finalOf(run.reply, 'the envelope final').samples, 'the envelope final traced 1,024 samples a pixel').toBe(1024);
    const ids = idsOf(out, frameAt(framesOf(run.reply, 'the envelope final'), 30, 'the envelope final'), 'the envelope final at frame 30');
    for (const id of IN_FRAME) expect(pixelsOf(ids, HD, id, 0).length, `${id} is in frame`).toBeGreaterThan(100);
    expect(run.footprint, '/usr/bin/time -l printed the peak memory footprint').not.toBeNull();
    expectJudged([
      judgeReading({ what: 'the envelope final: time per frame', value: run.seconds / frames, limit: 60, unit: 's', machine, idleCores, loadBound: true }),
      judgeReading({ what: 'the envelope final: peak memory footprint', value: run.footprint! / GB, limit: 4, unit: 'GB', machine, idleCores, loadBound: false }),
    ]);
  }, TIMEOUT);
});
