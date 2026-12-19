import { describe, expect, it } from 'vitest';
import { failsNaming, frameAt, framesOf, none, requireMetal, skinnedOf, useBin, useDir, valueOf, type JsonObject } from '../526/gpu/helpers.ts';
import { placeOn, SCALP, turningHead } from './head.ts';
import { AC2, determinismOf, FPS, flicksAt, ITEM, runGpu, SAMPLED, strandRootsOf, TIMEOUT, view3d, type Planted } from './helpers.ts';

const gpu = useBin('deep-gpu');
const dir = useDir();
const head = turningHead({ hair: true });
const bare = turningHead({ hair: false });
const ON_TRIANGLE_M = 1e-4;

const rootsCall = (out: string): JsonObject =>
  view3d(out, head.glb, true, { from: SAMPLED[0]!, frames: SAMPLED.length, capture: [], strands: [ITEM], evaluate: [`items/${ITEM}/skinned`] });
const hashCall = (out: string, strands: boolean): JsonObject =>
  view3d(out, strands ? head.glb : bare.glb, strands, { frames: 1, capture: [], determinism: { at_times: SAMPLED.map(flicksAt) } });

function rootsOffTheirTriangles(reply: JsonObject, what: string): string[] {
  const frames = framesOf(reply, what);
  const failures: string[] = [];
  for (const n of SAMPLED) {
    const f = frameAt(frames, n, what);
    const scalp = skinnedOf(valueOf(f, `items/${ITEM}/skinned`, what), `${what}: frame ${n}: skinned`).find((s) => s.node === SCALP);
    expect(scalp, `${what}: frame ${n}: the CPU evaluation skins the ${SCALP} part`).toBeDefined();
    const roots = strandRootsOf(f, what);
    expect(roots.length, `${what}: frame ${n} reads back every strand of the asset`).toBe(head.roots.length);
    const offs = head.roots.map((r, k) => Math.hypot(...placeOn(r.corners.map((v) => scalp!.positions[v]!), r.weights).map((x, c) => roots[k]![c]! - x)));
    const off = offs.flatMap((d, k) => (d <= ON_TRIANGLE_M ? [] : [k]));
    if (off.length === 0) continue;
    const worst = off.reduce((a, k) => (offs[k]! > offs[a]! || Number.isNaN(offs[k]!) ? k : a), off[0]!);
    failures.push(`frame ${n} (t = ${n / FPS} s): ${off.length} of ${roots.length} strand roots are more than 0.1 mm off their place on their ${SCALP} triangle, the farthest strand ${worst} (on triangle ${head.roots[worst]!.triangle}) by ${(offs[worst]! * 1000).toFixed(3)} mm`);
  }
  return failures;
}

function seekAgainstPlay(withStrands: JsonObject, without: JsonObject | null, what: string): string[] {
  const hashed = determinismOf(withStrands, what);
  const bareHashed = without === null ? null : determinismOf(without, `${what}, with no hair`);
  const failures = hashed.result === 'PASS' ? [] : [`${what}: the determinism check reads ${hashed.result}`];
  hashed.frames.forEach((h, k) => {
    const n = SAMPLED[k]!;
    if (h.play === '' || h.play !== h.seek) failures.push(`frame ${n} (t = ${n / FPS} s): played to, its pixel hash is ${h.play}; sought, ${h.seek}`);
    if (bareHashed !== null && bareHashed.frames[k]!.play === h.play) failures.push(`frame ${n} (t = ${n / FPS} s): the strands leave the pixel hash as the head with no hair draws it, ${h.play}`);
  });
  return failures;
}

describe(`${AC2} strands rooted on a skinned head turning 90° in 0.5 s`, () => {
  it(`${AC2} every strand root the strand pass draws stays on its scalp triangle within 0.1 mm at 50 sampled times while the head turns 90° in 0.5 s`, () => {
    requireMetal();
    const out = dir();
    const [played] = runGpu(gpu(), out, [rootsCall(out)]);
    none(rootsOffTheirTriangles(played!, 'the turn played'), 'the strand roots against their scalp triangles as skinned');
  }, TIMEOUT);

  it(`${AC2} the strands on the turning head have the same pixel hash seeked or played at each of the 50 sampled times, and they change the pixels the head with no hair draws`, () => {
    requireMetal();
    const out = dir();
    const [withStrands, without] = runGpu(gpu(), out, [hashCall(out, true), hashCall(out, false)]);
    none(seekAgainstPlay(withStrands!, without!, 'the strands, seeked against played'), 'the strands seeked against the strands played');
  }, TIMEOUT);

  it(`${AC2} the planted strand pass that roots the strands on the previous evaluated time's pre-skin leaves roots off their triangles, naming the frames and strands, and fails seek against play`, () => {
    requireMetal();
    const out = dir();
    const planted: Planted = 'strands_previous_preskin';
    const [played, withStrands] = runGpu(gpu(), out, [rootsCall(out), hashCall(out, true)], planted);
    failsNaming(rootsOffTheirTriangles(played!, `the turn played under ${planted}`), ['frame 50 (t = 0.5 s)', '(on triangle '], planted);
    failsNaming(seekAgainstPlay(withStrands!, null, `the strands under ${planted}`), ['the determinism check reads FAIL', 'sought'], planted);
  }, TIMEOUT);
});
