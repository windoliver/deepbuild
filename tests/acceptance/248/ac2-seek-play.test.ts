import { describe, it } from 'vitest';
import { AC, TIMEOUT, failsNaming, frameAt, framesOf, look, none, requireMetal, runWithRays, str, useDir, useGpu, writeJson, type Planted } from './helpers.ts';
import { CLOSE, exposureFor, orthoDown, streetDoc } from './street.ts';

const gpu = useGpu();
const dir = useDir();
const FPS = 20;
const AT = 15;
const FROM = 40;

function seekPlayFailures(planted?: Planted): string[] {
  const out = dir();
  const doc = writeJson(out, 'colored-street', streetDoc('colored-street', orthoDown(CLOSE), CLOSE.size, { range: 12, colored: true, ramp: { lamp: 256, keys: [[0, 400], [3, 1600]] } }));
  const call = { call: 'view3d', doc, look: look({ exportSamples: 4, exposure: exposureFor(0.15) }), size: CLOSE.size, fps: FPS, class: 'render_back', targets: ['final'], receipt: true };
  const [played] = runWithRays(gpu(), out, [{ ...call, from: 0, frames: AT + 1, capture: [AT] }], planted);
  const [, sought] = runWithRays(gpu(), out, [{ ...call, from: FROM, frames: 1, capture: [FROM] }, { ...call, from: AT, frames: 1, capture: [AT] }], planted);
  const hashOf = (reply: typeof played, what: string): string => str(frameAt(framesOf(reply!, what), AT, what)['pixel_hash'], `${what}: frame ${AT}'s pixel hash`);
  const a = hashOf(played, 'the render-back played from frame 0');
  const b = hashOf(sought, `the render-back sought back from frame ${FROM}`);
  return a === b ? [] : [`frame ${AT} hashes ${a} played from frame 0 and ${b} sought back from frame ${FROM}`];
}

describe(`${AC[2]} a canonical frame is one hash whether played or sought`, () => {
  it(`${AC[2]} the street of 512 lamps in three colours with overlapping ranges, one lamp's power ramping: the render-back's frame 15 has one pixel hash played from frame 0 and sought back from frame 40`, () => {
    requireMetal();
    none(seekPlayFailures(), 'seek against play');
  }, TIMEOUT);

  it(`${AC[2]} the planted sampler that reuses the previous frame's samples in a canonical render draws frame 15 differently played and sought, and fails, naming the frame`, () => {
    requireMetal();
    failsNaming(seekPlayFailures('reuse_previous_frame_samples'), [`frame ${AT} hashes`], 'reuse_previous_frame_samples');
  }, TIMEOUT);
});
