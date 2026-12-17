import { describe, expect, it } from 'vitest';
import {
  AC, CASTLE_FPS, castle, castleView, failsNaming, framesByNumber, frameNumbered, none, run, skipOffMetal, str, trailRows, useDir, useGpu,
  type JsonObject, type Planted,
} from './helpers.ts';

const bin = useGpu();
const dir = useDir();

interface AtTime { t: string; frame: number; off: string; on: string; trailRows: number }

function castleWithTrailOffAndOn(planted?: Planted): AtTime[] {
  const c = castle();
  const frames = c.samples.map((s) => s.frame);
  const call = (trail: boolean): JsonObject => ({
    call: 'view3d', ...castleView(), frames: Math.max(...frames) + 1, fps: CASTLE_FPS, capture: frames, targets: ['final'], ...(trail ? { trail: true } : {}),
  });
  const what = `the castle${planted ? ` (--planted ${planted})` : ''}`;
  const [off] = run(bin(), dir(), [call(false)], planted);
  const [on] = run(bin(), dir(), [call(true)], planted);
  const offFrames = framesByNumber(off!, `${what}, trail off`);
  const onFrames = framesByNumber(on!, `${what}, trail on`);
  return c.samples.map((s) => {
    const a = frameNumbered(offFrames, s.frame, `${what}, trail off, at ${s.t}`);
    const b = frameNumbered(onFrames, s.frame, `${what}, trail on, at ${s.t}`);
    return {
      t: s.t, frame: s.frame,
      off: str(a['pixel_hash'], `${what}, trail off, at ${s.t}: pixel_hash`),
      on: str(b['pixel_hash'], `${what}, trail on, at ${s.t}: pixel_hash`),
      trailRows: trailRows(b['trail'], `${what}, trail on, at ${s.t}: trail`).length,
    };
  });
}

const hashesThatDiffer = (times: AtTime[]): string[] =>
  times.filter((x) => x.off !== x.on).map((x) => `t = ${x.t} (frame ${x.frame}): pixel_hash ${x.off} with the trail off, ${x.on} with it on`);

describe(`${AC[13]} the trail changes no pixel`, () => {
  it(`${AC[13]} the castle's frame hash is equal with the trail on and off at four sampled times of its orbit`, (ctx) => {
    skipOffMetal(ctx.skip);
    const times = castleWithTrailOffAndOn();
    for (const x of times) expect(x.trailRows, `t = ${x.t}: the frame drawn with the trail on carries its trail`).toBeGreaterThan(0);
    none(hashesThatDiffer(times), 'the castle with the trail on and off');
  }, 3_600_000);

  it(`${AC[13]} planted trail_readback_resamples: a trail whose readback forces a different sample pattern changes the frame hash and fails`, (ctx) => {
    skipOffMetal(ctx.skip);
    failsNaming(hashesThatDiffer(castleWithTrailOffAndOn('trail_readback_resamples')), ['pixel_hash'], 'the castle under --planted trail_readback_resamples');
  }, 3_600_000);
});
