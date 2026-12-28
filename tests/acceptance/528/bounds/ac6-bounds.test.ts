import { describe, expect, it } from 'vitest';
import { failsNaming } from '../../526/gpu/helpers.ts';
import { CHIN_DROP, LID_OPEN, boxAt, faceAt, faceGlb, faceRig, lidBoxGlb, morphed, morphsOf, movedBy } from './face.ts';
import { readGlb } from '../../1988/glb.ts';
import {
  AC6, TIMEOUT, boxOf, fmt, framesOf, meshItem, noFailures, outsideBy, plainLook, positionsOf, requireMetal, runGpu, sceneDoc, tilde, useBin, useDir, weightChannel, writeAsset, writeJson,
  type JsonObject, type V3,
} from './helpers.ts';

const gpu = useBin('deep-gpu');
const dir = useDir();
const FPS = 25;
const FRAMES = 100;
const WEIGHTS = [-0.5, 0, 1, 1.5];
const KEY_FRAMES = [0, 33, 66, 99];
const BOX_AT: V3 = [0.3, 1.5, 0];
const KEYS = KEY_FRAMES.map((n, k) => ({ t: n / FPS, value: WEIGHTS[k]! }));
const weightAt = (n: number): number => {
  const k = Math.max(0, KEY_FRAMES.findIndex((f) => f >= n) - 1);
  return WEIGHTS[k]! + ((WEIGHTS[k + 1]! - WEIGHTS[k]!) * (n - KEY_FRAMES[k]!)) / (KEY_FRAMES[k + 1]! - KEY_FRAMES[k]!);
};
const EVALUATE = ['items/face/bounds', 'items/face/skinned', 'items/lidbox/bounds', 'items/lidbox/skinned'];

const face = faceGlb();
const box = lidBoxGlb();
const rig = faceRig(face);
const lid = morphsOf(readGlb(box));
const want = Array.from({ length: FRAMES }, (_, n) => ({ face: faceAt(rig, n / FPS, weightAt(n)), box: boxAt(lid, weightAt(n), BOX_AT) }));

function play(planted?: string): Map<number, JsonObject> {
  const out = dir();
  const f = writeAsset(out, face);
  const b = writeAsset(out, box);
  const doc = writeJson(out, 'bounds', sceneDoc('bounds-528', {
    title: 'A talking face whose jaw drops and a box whose lid opens', span: '4s', fps: FPS,
    assets: { face: f.sha, lidbox: b.sha },
    items: {
      cam: { kind: 'camera@1', params: { projection: 'perspective', position: [0.9, 1.8, 1.2], target: [0.15, 1.6, 0], fov: 40, near: 0.05, far: 50 } },
      sky: { kind: 'sky@1', params: { top: [0.3, 0.4, 0.7, 1], low: [0.7, 0.7, 0.7, 1], ambient_top: [0.3, 0.3, 0.3], ambient_low: [0.1, 0.1, 0.1] } },
      face: meshItem(f.sha, [0, 0, 0]),
      lidbox: meshItem(b.sha, BOX_AT),
    },
    extra: {
      clips: { talk: { from_asset: { asset: 'face', animation: 'talk' } } },
      placements: { face_talk: { clip: 'talk', slots: { item: 'face' }, start: '0s' } },
      channels: { jaw: weightChannel('face', 'jaw', KEYS), lid: weightChannel('lidbox', 'lid', KEYS) },
    },
  }));
  const call = { call: 'view3d', doc, look: plainLook(), size: [320, 240], from: 0, frames: FRAMES, fps: FPS, assets: { [f.sha]: f.path, [b.sha]: b.path }, evaluate: EVALUATE };
  const [reply] = runGpu(gpu(), out, [call], planted);
  const frames = framesOf(reply!, planted ? `the face and the box under ${planted}` : 'the face and the box');
  expect([...frames.keys()].sort((a, c) => a - c), 'one row for each of the 100 sampled times').toEqual(Array.from({ length: FRAMES }, (_, n) => n));
  return frames;
}

const ITEMS = [{ item: 'face', node: 'face' }, { item: 'lidbox', node: 'lidbox' }] as const;
const at = (n: number): string => `t = ${(n / FPS).toFixed(2)} s (weight ${weightAt(n).toFixed(3)})`;

function escapes(frames: Map<number, JsonObject>): string[] {
  const failures: string[] = [];
  for (const [n, frame] of frames) {
    const values = (frame['values'] ?? {}) as JsonObject;
    for (const { item, node } of ITEMS) {
      const bounds = boxOf(values[`items/${item}/bounds`]);
      const verts = positionsOf(values[`items/${item}/skinned`], node);
      if (!bounds) { failures.push(`${at(n)}: items/${item}/bounds is no [[x, y, z], [x, y, z]]: ${tilde(JSON.stringify(values[`items/${item}/bounds`] ?? null)).slice(0, 200)}`); continue; }
      if (!verts) { failures.push(`${at(n)}: items/${item}/skinned lists no positions for node ${node}, primitive 0: ${tilde(JSON.stringify(values[`items/${item}/skinned`] ?? null)).slice(0, 200)}`); continue; }
      const out = verts.map((p, v) => ({ v, p, by: outsideBy(p, bounds) })).filter((o) => o.by > 1e-6).sort((a, c) => c.by - a.by);
      if (out.length) failures.push(`${at(n)}: ${item} vertex ${out[0]!.v} at ${fmt(out[0]!.p)} lies ${out[0]!.by.toFixed(5)} m outside the bounds ${fmt(bounds[0])} to ${fmt(bounds[1])}; ${out.length} ${item} vertices lie outside`);
    }
  }
  return failures;
}

function gaps(frames: Map<number, JsonObject>): string[] {
  const failures: string[] = [];
  for (const [n, frame] of frames) {
    const values = (frame['values'] ?? {}) as JsonObject;
    for (const { item, node } of ITEMS) {
      const verts = positionsOf(values[`items/${item}/skinned`], node);
      const ref = item === 'face' ? want[n]!.face.vertices : want[n]!.box;
      if (!verts) continue;
      if (verts.length !== ref.length) { failures.push(`${at(n)}: items/${item}/skinned lists ${verts.length} vertices, not the mesh's ${ref.length}`); continue; }
      const off = verts.map((p, v) => ({ v, p, d: Math.hypot(p[0]! - ref[v]![0], p[1]! - ref[v]![1], p[2]! - ref[v]![2]) })).filter((o) => !(o.d <= 1e-5));
      if (off.length) failures.push(`${at(n)}: ${item} vertex ${off[0]!.v} is evaluated at ${fmt(off[0]!.p)}, ${off[0]!.d.toExponential(2)} m from the f64 morph-then-skin reference ${fmt(ref[off[0]!.v]!)}; ${off.length} ${item} vertices are off`);
    }
  }
  return failures;
}

describe(`${AC6} morphed vertices stay inside the bounds`, () => {
  it(`${AC6} a skinned face whose jaw target drops the chin 3 cm below its bind box, keyed through weights -0.5, 0, 1 and 1.5, and a morph-only box whose lid target opens 10 cm keep every CPU-evaluated vertex inside their bounds at 100 sampled times`, () => {
    const bindLow = Math.min(...rig.morphs.base.map((p) => p[1]));
    const opened = Math.min(...morphed(rig.morphs, { jaw: 1 }).map((p) => p[1]));
    expect(bindLow - opened, 'the fixture: the jaw target at weight 1 drops the chin this far below the face\'s bind box, m').toBeCloseTo(CHIN_DROP, 6);
    const lidTop = Math.max(...morphed(lid, { lid: 1 }).map((p) => p[1])) - Math.max(...lid.base.map((p) => p[1]));
    expect(lidTop, 'the fixture: the lid target at weight 1 opens the box this far, m').toBeCloseTo(LID_OPEN, 6);
    expect(KEY_FRAMES.map(weightAt), 'the fixture: the sampled times hold the jaw at each of its four weights').toEqual(WEIGHTS);
    requireMetal();
    const frames = play();
    noFailures([...gaps(frames), ...escapes(frames)], 'the face and the box over 100 sampled times');
  }, TIMEOUT);

  it(`${AC6} the planted bound built from bind-pose boxes alone, morph_bounds_bind_pose, lets the dropped chin escape, and the check fails naming that vertex`, () => {
    const chin = movedBy(rig.morphs, 'jaw');
    const last = want[FRAMES - 1]!.face;
    const lowest = last.vertices.reduce((low, p, v) => (p[1] < last.vertices[low]![1] ? v : low), 0);
    expect(chin.has(lowest), 'the fixture: the lowest vertex at weight 1.5 is one the jaw target moves').toBe(true);
    expect(last.bindPoseBounds[0][1] - last.vertices[lowest]![1], 'the fixture: at weight 1.5 the chin lies this far below the bind-pose bone boxes through the palette, m').toBeGreaterThan(0.03);
    requireMetal();
    const failures = escapes(play('morph_bounds_bind_pose'));
    failsNaming(failures, [`face vertex ${lowest} at`], 'morph_bounds_bind_pose');
    const named = failures.flatMap((f) => [...f.matchAll(/face vertex (\d+) at/g)].map((m) => Number(m[1])));
    expect(named.filter((v) => !chin.has(v)), 'every face vertex named outside the planted bound is one the jaw target moves').toEqual([]);
  }, TIMEOUT);
});
