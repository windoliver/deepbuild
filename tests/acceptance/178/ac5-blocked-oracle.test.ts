import { describe, expect, it } from 'vitest';
import { productDoc } from './fixtures.ts';
import {
  AC, TIMEOUT, darkened, decodePng, encodePng, failsNaming, filesIn, finalCall, finalOf, finalPng, frameAt, framesOf, none, num, obj, arr, realtimeCall,
  runFinals, runGpu, shown, sub, uniformHdr, useDir, useGpu, writeAsset, writeJson, type JsonObject, type Planted, type Size, type TestAdapter,
} from './helpers.ts';

const gpu = useGpu();
const dir = useDir();
const SIZE: Size = [192, 108];
const SOFTWARE: TestAdapter = {
  name: 'llvmpipe (LLVM 17.0.6, 256 bits)', type: 'cpu', vendor: 65541, device: 0, driver: 'Mesa 24.0.5', memory: 4_294_967_296,
  features: ['texture_compression_bc', 'timestamps', 'depth_clip_control'],
};
const NO_RAY_QUERIES: TestAdapter = {
  name: 'Integrated GPU without ray queries', type: 'integrated_gpu', vendor: 4203, device: 0, driver: 'Metal', memory: 34_359_738_368,
  features: ['texture_compression_bc', 'timestamps', 'depth_clip_control'],
};

function blockedOn(adapter: TestAdapter, want: RegExp, planted?: Planted): string[] {
  const out = dir(); const env = uniformHdr(out); const store = sub(out, 'store');
  const doc = writeJson(out, 'product', productDoc(env.sha, SIZE));
  const [reply] = runGpu(gpu(), out, [finalCall(doc, { path: { samples: 16 }, size: SIZE, store, assets: { [env.sha]: env.path } })], { adapters: [adapter], ...(planted ? { planted } : {}) });
  const failures: string[] = [];
  if (reply!['code'] !== 'blocked') failures.push(`on ${adapter.name}: the final answered ${shown(reply!['code'] ?? 'frames')}, not blocked`);
  else if (!want.test(String(reply!['reason'] ?? ''))) failures.push(`on ${adapter.name}: the reason ${shown(reply!['reason'])} does not say ${want}`);
  if (filesIn(store).length) failures.push(`on ${adapter.name}: the store holds ${filesIn(store).length} files`);
  if (Array.isArray(reply!['frames']) && reply!['frames'].length) failures.push(`on ${adapter.name}: ${reply!['frames'].length} frames were drawn`);
  return failures;
}

describe(`${AC[5]} a final without ray queries is BLOCKED, and the outside path tracer's still is a reading`, () => {
  it(`${AC[5]} on a software adapter, and on a GPU without ray queries, a final is BLOCKED with the reason and writes nothing`, () => {
    none([...blockedOn(SOFTWARE, /software/i), ...blockedOn(NO_RAY_QUERIES, /ray quer/i)], 'a final where no ray query can run');
  }, TIMEOUT);

  it(`${AC[5]} a still given as the outside path tracer's, 2 EV darker than the frame, is compared by final.match as a reading and gates nothing`, () => {
    const out = dir(); const env = uniformHdr(out);
    const doc = writeJson(out, 'product', productDoc(env.sha, SIZE));
    const [realtime] = runFinals(gpu(), out, [realtimeCall(doc, { size: SIZE, targets: ['final'], assets: { [env.sha]: env.path } })]);
    const frame = frameAt(framesOf(realtime!, 'the real-time frame'), 0, 'the real-time frame');
    const still = writeAsset(out, encodePng(darkened(decodePng(finalPng(out, frame, 'the real-time frame')), 2)), '.png');
    const call: JsonObject = finalCall(doc, { path: { samples: 64, denoise: 'oidn' }, size: SIZE, store: sub(out, 'store'), assets: { [env.sha]: env.path, [still.sha]: still.path }, oracle: { still: still.sha, frame: 0 } });
    const [reply] = runFinals(gpu(), out, [call]);
    const receipt = finalOf(reply!, 'the final beside the outside still');
    const readings = arr(receipt.raw['oracle'], 'final.oracle').map((r, i) => obj(r, `final.oracle[${i}]`));
    const atFrame = readings.filter((r) => r['frame'] === 0);
    expect(atFrame.length, `final.oracle reads frame 0: ${shown(readings)}`).toBe(1);
    expect(num(atFrame[0]!['ev'], 'final.oracle[frame 0].ev'), 'the final reads about 2 EV brighter than the darkened still').toBeGreaterThan(1.5);
    expect(num(atFrame[0]!['ev'], 'final.oracle[frame 0].ev'), 'the final reads about 2 EV brighter than the darkened still').toBeLessThan(2.5);
  }, TIMEOUT);

  it(`${AC[5]} planted final_falls_back_to_raster draws frames on the software adapter and fails`, () => {
    failsNaming(blockedOn(SOFTWARE, /software/i, 'final_falls_back_to_raster'), ['llvmpipe'], 'a final that falls back to raster light');
  }, TIMEOUT);
});
