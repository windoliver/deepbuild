import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  AC, TIMEOUT, WHITE_AMBIENT_SKY, box, expectLight, failsNaming, frameAt, framesOf, look, matte, mergeBaseGpu, none, obj, orthoDown, requireMetal,
  runGpu, runWithRays, sceneDoc, sun, useDir, useGpu, writeJson, type JsonObject, type Planted, type TestAdapter,
} from './helpers.ts';

const gpu = useGpu();
const dir = useDir();
const SIZE: [number, number] = [320, 240];
const SOFTWARE: TestAdapter[] = [{
  name: 'llvmpipe (LLVM 17.0.6, 256 bits)', type: 'cpu', vendor: 65541, device: 0, driver: 'Mesa 24.0.5', memory: 4_294_967_296,
  features: ['texture_compression_bc', 'timestamps', 'depth_clip_control'],
}];

function fallbackDoc(rays: 'auto' | 'off' | null): JsonObject {
  return sceneDoc('fallback', SIZE, {
    cam: orthoDown([0, 0, 0], 4, 6), sky: WHITE_AMBIENT_SKY, grey: matte(0.6),
    floor: box([8, 8, 0.1], [0, 0, -0.05], { material: 'grey' }),
    block: box([1, 1, 1], [0, 0, 0.5], { material: 'grey' }),
    post: box([0.2, 0.2, 1.5], [1.2, 0.6, 0.75], { material: 'grey' }),
    sun: sun(2, [20, 35, 0]),
  }, rays === null ? {} : { light_policy: { rays } });
}
const drawCall = (doc: string, extra: JsonObject = {}): JsonObject =>
  ({ call: 'view3d', doc, look: look({ ao: true }), size: SIZE, frames: 1, capture: [0], targets: ['final', 'linear'], ...extra });
const bytesOf = (reply: JsonObject, what: string): { final: string; linear: string } => {
  const f = frameAt(framesOf(reply, what), 0, what);
  return { final: String(f['final']), linear: String(f['linear']) };
};

function snapshotFailures(planted?: Planted): string[] {
  const out = dir();
  const store = join(out, 'snapshots');
  mkdirSync(store);
  const doc = writeJson(out, 'revision', fallbackDoc('auto'));
  const back = (rays?: 'off'): JsonObject => drawCall(doc, { class: 'render_back', receipt: true, snapshots: store, ...(rays ? { rays } : {}) });
  const replies = runWithRays(gpu(), out, [back(), back('off'), back(), back('off')], planted);
  const named = ['drawn with rays', 'drawn with rays off', 'asked again with rays', 'asked again with rays off'];
  const shots = replies.map((r, k) => {
    const f = frameAt(framesOf(r, named[k]!), 0, named[k]!);
    const s = obj(f['snapshot'], `${named[k]}: the frame's render-back snapshot`);
    expect(typeof s['key'] === 'string' && s['key'] !== '', `${named[k]}: the snapshot has a key`).toBe(true);
    expect(typeof s['cached'], `${named[k]}: the snapshot says whether it came from the cache`).toBe('boolean');
    return { key: String(s['key']), cached: s['cached'] as boolean, final: String(f['final']), light: String(obj(r['receipt'], `${named[k]}: receipt`)['light']) };
  });
  const [rays, off, raysAgain, offAgain] = shots as [typeof shots[0], typeof shots[0], typeof shots[0], typeof shots[0]];
  const failures: string[] = [];
  if (rays.light !== 'rays') failures.push(`the revision drawn with rays has a receipt naming ${rays.light}`);
  if (off.light !== 'without_history') failures.push(`the request with rays off has a receipt naming ${off.light}`);
  if (off.key === rays.key) failures.push(`the request with rays off has the snapshot key ${off.key} of the one drawn with rays`);
  if (off.cached || off.final === rays.final) failures.push(`the request with rays off was answered with the cached snapshot drawn with rays (${rays.key})`);
  if (!raysAgain.cached || raysAgain.key !== rays.key || raysAgain.final !== rays.final || raysAgain.light !== 'rays') failures.push(`asked again with rays, the render-back doesn't return its snapshot under ${rays.key} from the cache`);
  if (!offAgain.cached || offAgain.key !== off.key || offAgain.final !== off.final || offAgain.light !== 'without_history') failures.push(`asked again with rays off, the render-back doesn't return its snapshot under ${off.key} from the cache`);
  return failures;
}

describe(`${AC[4]} today's light as the fallback, and keys and receipts naming the light`, () => {
  it(`${AC[4]} on a software adapter without ray queries, and with rays: off, the document draws with today's light byte for byte as the merge base draws it`, async () => {
    requireMetal();
    const out = dir();
    const [software, off] = [
      runGpu(gpu(), out, [drawCall(writeJson(out, 'auto', fallbackDoc('auto')), { receipt: true })], { adapters: SOFTWARE })[0]!,
      runGpu(gpu(), out, [drawCall(writeJson(out, 'off', fallbackDoc('off')), { receipt: true })])[0]!,
    ];
    expectLight(software, 'without_history', 'on the software adapter');
    expectLight(off, 'without_history', 'with rays: off');
    const before = await mergeBaseGpu();
    const baseDoc = writeJson(out, 'base', fallbackDoc(null));
    const [baseSoftware] = runGpu(before.bin, out, [drawCall(baseDoc)], { adapters: SOFTWARE, verdicts: null });
    const [baseReal] = runGpu(before.bin, out, [drawCall(baseDoc)], { verdicts: null });
    const failures: string[] = [];
    const compare = (got: JsonObject, want: JsonObject, what: string): void => {
      const g = bytesOf(got, what); const w = bytesOf(want, `the merge base ${before.commit.slice(0, 10)}, ${what}`);
      if (g.final !== w.final || g.linear !== w.linear) failures.push(`${what}: final ${g.final} and linear ${g.linear}, the merge base's ${w.final} and ${w.linear}`);
    };
    compare(software, baseSoftware!, 'on the software adapter without ray queries');
    compare(off, baseReal!, 'with rays: off');
    none(failures, 'today\'s light byte for byte');
  }, TIMEOUT);

  it(`${AC[4]} one revision drawn with rays and with rays off gets two render-back snapshots under different keys, each receipt naming its light, and the cached snapshot with rays never answers a request with rays off`, () => {
    requireMetal();
    none(snapshotFailures(), 'the render-back snapshots');
  }, TIMEOUT);

  it(`${AC[4]} the planted render-back cache whose key leaves out the light answers the request with rays off with the snapshot drawn with rays, and fails`, () => {
    requireMetal();
    failsNaming(snapshotFailures('snapshot_key_omits_light'), ['cached snapshot drawn with rays'], 'snapshot_key_omits_light');
  }, TIMEOUT);
});
