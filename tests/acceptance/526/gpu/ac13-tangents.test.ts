import { describe, expect, it } from 'vitest';
import { look as plainLook } from '../../419/helpers.ts';
import {
  AC, ITEM, TIMEOUT, failsNaming, frameAt, framesOf, none, obj, requireMetal, runGpu, skinnedOf, useBin, useDir, walkDoc, writeAsset, writeJson,
  type JsonObject, type Planted,
} from './helpers.ts';
import { mirroredStrip, skinnedAt, sourceTangentW } from './walker.ts';

const gpu = useBin('deep-gpu');
const dir = useDir();
const FPS = 20;
const TIMES = 20;
const SIZE: [number, number] = [320, 240];
const strip = mirroredStrip();
const W = sourceTangentW(strip);

function tangentFailures(bin: string, out: string, planted?: Planted): string[] {
  const asset = writeAsset(out, strip.glb);
  const doc = writeJson(out, 'strip', walkDoc({ sha: asset.sha, size: SIZE, animation: 'bend' }));
  const call: JsonObject = { call: 'view3d', doc, look: plainLook(), size: SIZE, fps: FPS, frames: TIMES, capture: [], preskin: [ITEM], assets: { [asset.sha]: asset.path } };
  const what = `the strip${planted ? ` under ${planted}` : ''}`;
  const frames = framesOf(runGpu(bin, out, [call], planted)[0]!, what);
  const failures: string[] = [];
  for (let n = 0; n < TIMES; n++) {
    const read = skinnedOf(obj(frameAt(frames, n, what)['preskin'], `${what}: frame ${n}: preskin`)[ITEM], `${what}: frame ${n}: preskin.${ITEM}`);
    expect(read.length, `${what}: frame ${n}: the strip's one primitive is read back`).toBe(1);
    const { tangents, normals } = read[0]!;
    expect(tangents, `${what}: frame ${n}: the read-back carries tangents`).not.toBeNull();
    expect(tangents!.length, `${what}: frame ${n}: one tangent per vertex`).toBe(W.length);
    const want = skinnedAt(strip, 'bend', n / FPS).tangents;
    tangents!.forEach((t, v) => {
      if (failures.length > 40) return;
      const at = `frame ${n}, vertex ${v}`;
      const len = Math.hypot(t[0], t[1], t[2]); const nl = normals[v]!;
      const dot = (t[0] * nl[0] + t[1] * nl[1] + t[2] * nl[2]) / Math.hypot(...nl);
      const gap = Math.max(...[0, 1, 2].map((c) => Math.abs(t[c]! - want[v]![c]!)));
      if (t[3] !== W[v]) failures.push(`${at}: tangent w is ${t[3]}, the mesh's is ${W[v]}`);
      if (!(Math.abs(len - 1) <= 1e-5)) failures.push(`${at}: tangent length ${len}`);
      if (!(Math.abs(dot) <= 1e-5)) failures.push(`${at}: tangent · skinned normal is ${dot}`);
      if (!(gap <= 1e-5)) failures.push(`${at}: tangent ${JSON.stringify(t.slice(0, 3))}, the blended joints carry it to ${JSON.stringify(want[v]!.slice(0, 3).map((x) => +x.toFixed(7)))}`);
    });
  }
  return failures;
}

describe(`${AC[13]} skinned tangents keep their handedness through the pre-skin`, () => {
  it(`${AC[13]} a strip with mirrored UVs, half its tangents' w at +1 and half at -1, under a mirrored joint, keeps each vertex's w through the pre-skin at 20 times, its tangents unit and perpendicular to the skinned normals within 1e-5`, () => {
    requireMetal();
    expect(W.filter((w) => w === 1).length, 'half the strip\'s tangents have w = +1').toBe(W.length / 2);
    expect(W.filter((w) => w === -1).length, 'half the strip\'s tangents have w = -1').toBe(W.length / 2);
    none(tangentFailures(gpu(), dir()), 'the strip\'s pre-skinned tangents');
  }, TIMEOUT);

  it(`${AC[13]} the planted pre-skin that writes only the tangent's xyz fails, naming the vertex`, () => {
    requireMetal();
    failsNaming(tangentFailures(gpu(), dir(), 'preskin_tangent_xyz_only'), ['vertex 0: tangent w is 1'], 'preskin_tangent_xyz_only');
  }, TIMEOUT);
});
