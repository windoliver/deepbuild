import { describe, it } from 'vitest';
import {
  AC, AGENT, DARK_SKY, DOWN, type JsonObject, type Pinhole, type V3, arr, area, box, cameraOf, frameAt, framesOf, hashOf, isObject, linearOf, luxAt, matte,
  none, only, penumbraWidth, requireMetal, runGpu, sessionDoc, set, useDir, useGpu, view3dCall, writeJson,
} from './helpers.ts';

const ID = AC[8];
const bin = useGpu();
const dir = useDir();
const CAM: Pinhole = { position: [1.2, 1.0, 2.6], target: [1.2, 0, 0], fov: 45, size: [800, 500] };
const POST_AT: V3 = [0.5, 0.5, 0];
const MOVED: V3 = [0.6, 0.5, 0];

function postDoc(id: string, side: number, post: V3 | null): JsonObject {
  return sessionDoc(id, CAM.size, {
    cam: cameraOf(CAM), sky: DARK_SKY, white: matte(1),
    floor: box([6, 0.2, 6], [0, -0.1, 0], { material: 'white' }),
    ...(post ? { post: box([0.1, 1, 0.2], post, { material: 'white' }) } : {}),
    lamp: area(800, [0, 2, 0], DOWN, { size: [side, side], shadow: true }),
  }, { light_policy: { shadowed: { spots: 2, points: 2 } } });
}

function penumbraFailures(): string[] {
  const out = dir();
  const cases = [[0.25, POST_AT], [0.25, null], [0.5, POST_AT], [0.5, null]] as const;
  const img = runGpu(bin(), out, cases.map(([s, p], i) => view3dCall({ doc: writeJson(out, `post-${i}`, postDoc(`post-${s}-${p ? 'on' : 'off'}`, s, p)), size: CAM.size, targets: ['linear'] })))
    .map((r, i) => linearOf(out, only(r, `post call ${i}`), CAM.size, `post call ${i}`));
  const xs: number[] = []; for (let x = 0.6; x <= 1.7; x += 0.002) xs.push(x);
  const width = (k: number): number => {
    const v = xs.map((x) => luxAt(img[k]!, CAM, [x, 0, 0], 1)[1] / luxAt(img[k + 1]!, CAM, [x, 0, 0], 1)[1]);
    return penumbraWidth(xs, v).width;
  };
  const small = width(0); const large = width(2);
  const ratio = large / small;
  return Math.abs(ratio - 2) <= 0.2 ? [] : [`the penumbra's 10%-to-90% width is ${(small * 1000).toFixed(1)} mm under the 0.25 m light and ${(large * 1000).toFixed(1)} mm under the 0.5 m light: ${ratio.toFixed(3)} times, not 2 within 10%`];
}

function areaMapHash(frame: JsonObject, what: string): string | null {
  const maps = arr((frame['shadows'] as JsonObject | undefined)?.['maps'], `${what}: shadows.maps`);
  const row = maps.find((m) => isObject(m) && m['light'] === 'lamp' && m['kind'] === 'area');
  return isObject(row) && typeof row['pixel_hash'] === 'string' ? row['pixel_hash'] : null;
}
function cacheFailures(): string[] {
  const out = dir();
  const moved = [{ frame: 1, writer: AGENT, ops: [set('post', 'at/pos', MOVED)] }];
  const [cached, clean] = runGpu(bin(), out, [
    view3dCall({ doc: writeJson(out, 'cached', postDoc('post-cached', 0.5, POST_AT)), size: CAM.size, frames: 2, capture: [1], shadows: true, patches: moved }),
    view3dCall({ doc: writeJson(out, 'clean', postDoc('post-clean', 0.5, MOVED)), size: CAM.size, shadows: true }),
  ]);
  const c = frameAt(framesOf(cached!, 'the cached area map'), 1, 'the cached area map');
  const f = only(clean!, 'the clean area map');
  const failures: string[] = [];
  const ch = areaMapHash(c.raw, 'cached'); const fh = areaMapHash(f.raw, 'clean');
  if (ch === null || ch !== fh) failures.push(`the area map after the post moves (${ch}) differs from a clean render's (${fh})`);
  if (hashOf(c, 'cached') !== hashOf(f, 'clean')) failures.push(`the frame after the post moves (${c.pixel_hash}) differs from a clean render (${f.pixel_hash})`);
  return failures;
}

describe(`${ID} an area light's soft shadow scales with its size and its cached map equals a clean render`, () => {
  it(`${ID} a 1 m post under the rect light 2 m up casts a penumbra whose 10%-to-90% width doubles within 10% as the light grows from 0.25 m to 0.5 m`, () => {
    requireMetal();
    none(penumbraFailures(), 'the post\'s penumbra');
  }, 3_600_000);

  it(`${ID} after the post moves, the cached area map and the frame equal a clean render by pixel hash`, () => {
    requireMetal();
    none(cacheFailures(), 'the cached area map');
  }, 3_600_000);
});
