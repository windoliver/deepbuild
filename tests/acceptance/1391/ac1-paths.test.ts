import { describe, expect, it } from 'vitest';
import { PRODUCT_SIZE, productDoc } from './fixtures.ts';
import {
  AC, TIMEOUT, decodePng, finalCall, finalPng, flatIn, fmt, frameAt, framesOf, idsOf, luminance8, none, runFinals, tileMapsOf, uniformHdr, useDir, useGpu, writeJson,
  type JsonObject,
} from './helpers.ts';

const gpu = useGpu();
const dir = useDir();
const CEILING = 1024;
const NOISE_MAX = 1 / (255 * 255);

function flatVariances(out: string, reply: JsonObject, what: string): Map<string, number> {
  const frames = framesOf(reply, what);
  const [a, b] = [0, 1].map((n) => { const frame = frameAt(frames, n, what); return { image: decodePng(finalPng(out, frame, what)), ids: idsOf(out, frame, what) }; });
  const seen = new Map<string, { n: number; sum: number; squares: number }>();
  for (let y = 1; y < PRODUCT_SIZE[1] - 1; y++) for (let x = 1; x < PRODUCT_SIZE[0] - 1; x++) {
    const id = a!.ids(x, y);
    if (id === null || !flatIn(a!.ids, b!.ids, x, y, id)) continue;
    const d = luminance8(a!.image, x, y) - luminance8(b!.image, x, y); const e = seen.get(id) ?? { n: 0, sum: 0, squares: 0 };
    seen.set(id, { n: e.n + 1, sum: e.sum + d, squares: e.squares + d * d });
  }
  return new Map([...seen].map(([id, e]) => [id, Math.max(e.squares / e.n - (e.sum / e.n) ** 2, 0) / 2]));
}
const noisyItems = (variances: Map<string, number>, what: string): string[] =>
  [...variances].filter(([, v]) => !(v <= NOISE_MAX)).map(([id, v]) => `${what}: ${id}'s flat pixels vary ${fmt(v)} between two frames, past ${fmt(NOISE_MAX)}`);

describe(`${AC[1]} a stopped product final traces fewer paths and is as clean as a fixed one`, () => {
  it(`${AC[1]} with a 1,024 ceiling the stopped product final traces at least 30% fewer paths, and render.noise's measure passes on it and on the fixed 1,024 final at one display step squared`, () => {
    const out = dir(); const env = uniformHdr(out); const doc = writeJson(out, 'product', productDoc(env.sha, PRODUCT_SIZE, false));
    const shared = { size: PRODUCT_SIZE, frames: 2, assets: [env] };
    const [fixed, stopped] = runFinals(gpu(), out, [
      finalCall(doc, { ...shared, path: { samples: CEILING } }), finalCall(doc, { ...shared, path: { samples: CEILING, stop: { noise: 0.01 } } }),
    ]);
    const clean = flatVariances(out, fixed!, 'the fixed final'); const quick = flatVariances(out, stopped!, 'the stopped final');
    console.log(`flat variance, fixed then stopped, against ${fmt(NOISE_MAX)}: ${[...clean].map(([id, v]) => `${id} ${fmt(v)} ${fmt(quick.get(id) ?? NaN)}`).join(', ')}`);
    expect([...clean.keys()].sort(), 'the noise is read on every item').toEqual(['bottle', 'can', 'cube', 'stage']);
    none(noisyItems(clean, 'the fixed 1,024 final'), 'the fixed final under render.noise');
    const paths = [0, 1].reduce((sum, n) => sum + tileMapsOf(out, stopped!, n, PRODUCT_SIZE, 'the stopped final').paths, 0);
    const full = 2 * CEILING * PRODUCT_SIZE[0] * PRODUCT_SIZE[1];
    expect(paths, `the stopped final traces ${paths} paths against the fixed final's ${full}, ${fmt(100 * (1 - paths / full))}% fewer`).toBeLessThanOrEqual(0.7 * full);
    none(noisyItems(quick, 'the stopped final'), 'the stopped final under render.noise');
  }, TIMEOUT);
});
