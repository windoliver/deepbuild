import { expect, it } from 'vitest';
import { MAPPING, drawing, grid } from './acceptance/2757/fixtures.ts';
import { arr, obj, requireMetal, runGpu, useBin, useDir, type JsonObject } from './acceptance/2757/helpers.ts';

const gpu = useBin('deep-gpu');
const dir = useDir();
const FRAMES = 10;
const WARM = 3;

function shareOfGeometry(reply: JsonObject, pass: string): number {
  const shares = arr(reply['frames'], 'the timed frames').slice(WARM).map((frame) => {
    const ms = obj(obj(frame, 'a frame')['passes_ms'], 'its passes');
    return Number(ms[pass]) / Number(ms['scene3d.geometry']);
  }).sort((a, b) => a - b);
  return shares[Math.floor(shares.length / 2)]!;
}

it('the pass after the geometry is timed on its own, without the multisampled view\'s resolve', () => {
  requireMetal();
  const out = dir();
  const timed = { frames: FRAMES, fps: 30, from: 0, capture: [], targets: [], timings: true };
  const [flat, mapped] = runGpu(gpu(), out, [{}, { mapping: MAPPING }].map((lens) => drawing(out, grid(lens), timed)));
  const shares = { output: shareOfGeometry(flat!, 'scene3d.output'), lens: shareOfGeometry(mapped!, 'scene3d.lens_resample') };
  console.log(`of the geometry's time: ${JSON.stringify(shares)}`);
  expect(shares.output, 'the output pass over the geometry pass').toBeLessThan(0.25);
  expect(shares.lens, 'the lens pass over the geometry pass').toBeLessThan(0.25);
}, 900_000);
