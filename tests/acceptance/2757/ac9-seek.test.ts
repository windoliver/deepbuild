import { describe, it } from 'vitest';
import { GLIDE_SIZE, MAPPING, drawing, glide } from './fixtures.ts';
import { AC, arr, frameOf, none, obj, requireMetal, runGpu, useBin, useDir, type JsonObject } from './helpers.ts';

const gpu = useBin('deep-gpu');
const dir = useDir();
const FPS = 30;
const FRAMES = 10 * FPS;
const SAMPLED = Array.from({ length: 20 }, (_, k) => (k * 47 + 13) % FRAMES).sort((a, b) => a - b);

describe(`${AC[9]} a 10 s shot through the mapped lens`, () => {
  it(`${AC[9]} the shot gives one pixel hash at each of 20 sampled times, sought in reverse and played, and another at every other time`, () => {
    requireMetal();
    const out = dir(); const document = glide({ mapping: MAPPING });
    const frame = { size: GLIDE_SIZE, fps: FPS, targets: ['final', 'linear'] };
    const [play] = runGpu(gpu(), out, [drawing(out, document, { ...frame, from: 0, frames: FRAMES, capture: SAMPLED })]);
    frameOf(play!, 'the shot played');
    const played = new Map(arr(play!['frames'], 'the shot played: frames').map((f, i) => obj(f, `frames[${i}]`)).map((f) => [Number(f['frame']), f]));
    const order = [...SAMPLED].reverse();
    const sought = new Map(runGpu(gpu(), out, order.map((from) => drawing(out, document, { ...frame, from }))).map((reply, k) => [order[k]!, frameOf(reply, `frame ${order[k]} sought`)]));
    const hash = (f: JsonObject | undefined): string => `${String(f?.['final'])} ${String(f?.['linear'])}`;
    none([
      ...SAMPLED.filter((n) => typeof played.get(n)?.['final'] !== 'string' || hash(played.get(n)) !== hash(sought.get(n))).map((n) => `frame ${n}, at ${(n / FPS).toFixed(2)} s, hashes ${hash(played.get(n))} played and ${hash(sought.get(n))} sought`),
      ...(new Set(SAMPLED.map((n) => hash(sought.get(n)))).size === SAMPLED.length ? [] : ['two sampled times of a moving camera hash alike']),
    ], 'the 20 sampled times, sought against played');
  });
});
