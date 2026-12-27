import { describe, expect, it } from 'vitest';
import { fingerprint, idleMark, idleSince, judgeMachine } from '../../../scripts/benchmark.mjs';
import { productDoc } from './fixtures.ts';
import {
  AC, TIMEOUT, finalCall, finalOf, judgeReading, num, obj, sub, timedFinal, uniformHdr, useDir, useGpu, writeJson, expectJudged, type Judged, type Size,
} from './helpers.ts';

const gpu = useGpu({ release: true });
const dir = useDir();
const HD: Size = [1920, 1080];
const GB = 1_000_000_000;

function judgeFrame(what: string, samples: number, denoise: 'none' | 'oidn', perFrame: number, frames: number): Judged[] {
  const machine = judgeMachine(fingerprint());
  const idleCores = idleSince(idleMark());
  const out = dir(); const env = uniformHdr(out);
  const doc = writeJson(out, 'product', productDoc(env.sha, HD));
  const run = timedFinal(gpu(), out, finalCall(doc, { path: { samples, denoise }, size: HD, from: 0, frames, targets: ['final'], store: sub(out, 'store'), assets: { [env.sha]: env.path } }));
  const receipt = finalOf(run.reply, what);
  expect(receipt.samples, `${what} traced ${samples} samples a pixel`).toBe(samples);
  const matchSeconds = num(obj(receipt.raw['timing'], `${what}: final.timing`)['match'], `${what}: final.timing.match`);
  const readings: Judged[] = [
    judgeReading({ what: `${what}: time per frame`, value: run.seconds / frames, limit: perFrame, unit: 's', machine, idleCores, loadBound: true }),
    judgeReading({ what: `${what}: final.match per frame`, value: matchSeconds, limit: 0.5, unit: 's', machine, idleCores, loadBound: true }),
  ];
  if (denoise === 'none') {
    expect(run.footprint, `${what}: /usr/bin/time -l printed the peak memory footprint`).not.toBeNull();
    readings.push(judgeReading({ what: `${what}: peak memory footprint`, value: run.footprint! / GB, limit: 4, unit: 'GB', machine, idleCores, loadBound: false }));
  }
  return readings;
}

describe(`${AC[16]} the final's budgets on the reference Mac`, () => {
  it(`${AC[16]} a 1080p final of the product fixture at 1,024 samples renders in under 60 s a frame and holds under 4 GB, final.match adding under 0.5 s a frame`, () => {
    expectJudged(judgeFrame('the 1080p final at 1,024 samples', 1024, 'none', 60, 2));
  }, TIMEOUT);

  it(`${AC[16]} the same final at 64 samples with denoise oidn renders in under 10 s a frame`, () => {
    expectJudged(judgeFrame('the 1080p final at 64 samples, denoised', 64, 'oidn', 10, 3));
  }, TIMEOUT);

  it(`${AC[16]} a frame 1 s over its limit reads FAIL on a quiet reference Mac, INCONCLUSIVE under load and off the reference Mac`, () => {
    const quiet = { status: 'PASS' }; const over = { what: 'a frame', value: 61, limit: 60, unit: 's', loadBound: true };
    expect(judgeReading({ ...over, machine: quiet, idleCores: 8000 }).status).toBe('FAIL');
    expect(judgeReading({ ...over, machine: quiet, idleCores: 400 }).status).toBe('INCONCLUSIVE');
    expect(judgeReading({ ...over, machine: { status: 'INCONCLUSIVE', reason: 'another Mac' }, idleCores: 8000 }).status).toBe('INCONCLUSIVE');
    expect(judgeReading({ ...over, value: 59, machine: quiet, idleCores: 400 }).status).toBe('PASS');
  });
});
