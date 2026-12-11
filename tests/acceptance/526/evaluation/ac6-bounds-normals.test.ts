import { describe, expect, it } from 'vitest';
import { MIRRORED, STRETCHED, TRAVEL, scaledGlb, walkerGlb } from './fixtures.ts';
import { AC, SESSION_LAYER, TIMEOUT, framesOf, isObject, none, requireMetal, runGpu, sceneOf, useBins, useDir, view3dCall, writeAsset, writeDoc, type JsonValue } from './helpers.ts';
import {
  applyPoint, boneBoxes, boundsFrom, channelsOf, cross, dot3, palettes, readGlb, skinOf, skinned, sub, translate, unit, worldsAt, IDENTITY, type Matrix, type V3,
} from './rig.ts';

const bins = useBins();
const dir = useDir();

function positionsOf(v: JsonValue | undefined, field: 'positions' | 'normals'): number[][] | null {
  if (!Array.isArray(v)) return null;
  const entry = v.find((e) => isObject(e) && e['node'] === 'body' && e['primitive'] === 0);
  if (!isObject(entry) || !Array.isArray(entry[field])) return null;
  const rows = entry[field] as JsonValue[];
  return rows.every((r) => Array.isArray(r) && r.length === 3 && r.every((x) => typeof x === 'number')) ? (rows as number[][]) : null;
}
function boundsOf(v: JsonValue | undefined): [number[], number[]] | null {
  if (!Array.isArray(v) || v.length !== 2) return null;
  const [lo, hi] = v as JsonValue[];
  const ok = (r: JsonValue | undefined): r is number[] => Array.isArray(r) && r.length === 3 && r.every((x) => typeof x === 'number');
  return ok(lo) && ok(hi) ? [lo, hi] : null;
}
const fmt = (p: readonly number[]): string => `(${p.map((x) => x.toFixed(5)).join(', ')})`;

describe(`${AC[6]} skinned vertices inside bounds from bone boxes, and skinned normals`, () => {
  it(`${AC[6]} every skinned vertex of a walking character at 20 sampled times lies inside the item's bounds, which are its bone boxes through the palette`, () => {
    requireMetal();
    const glb = walkerGlb();
    const g = readGlb(glb);
    const skin = skinOf(g);
    const boxes = boneBoxes(skin);
    const clip = channelsOf(g, 'walk');
    const fps = 8;
    const times = Array.from({ length: 20 }, (_, n) => n / fps);
    const want = times.map((t) => {
      const pal = palettes(skin, worldsAt(g, clip, t), translate([0, 0, TRAVEL * t]));
      return { verts: skinned(skin, pal), bounds: boundsFrom(boxes, pal) };
    });
    const moved = Math.max(...want.flatMap((w) => w.verts.map((p, v) => Math.hypot(...sub(p, skin.positions[v]!)))));
    expect(moved, 'the fixture: some vertex moves more than 0.3 m from its bind position over the sampled times').toBeGreaterThan(0.3);
    const out = dir();
    const asset = writeAsset(out, glb);
    const doc = writeDoc(out, 'walk', sceneOf('A walking character', asset.sha, [{ item: 'walker', clip: 'walk', animation: 'walk', travel: TRAVEL }], SESSION_LAYER));
    const [reply] = runGpu(bins.gpu(), out, [view3dCall(doc, asset, { size: [320, 240], frames: times.length, fps, evaluate: ['items/walker/bounds', 'items/walker/skinned'] })]);
    const frames = framesOf(reply!, 'the walk played');
    expect(frames.length, 'one row per sampled time').toBe(times.length);
    const failures: string[] = [];
    for (const f of frames) {
      const at = `t = ${times[f.frame]!.toFixed(3)} s`;
      const w = want[f.frame]!;
      const bounds = boundsOf(f.values['items/walker/bounds']);
      const verts = positionsOf(f.values['items/walker/skinned'], 'positions');
      if (!bounds) { failures.push(`${at}: items/walker/bounds is no [[x, y, z], [x, y, z]]: ${JSON.stringify(f.values['items/walker/bounds'] ?? null).slice(0, 200)}`); continue; }
      if (!verts) { failures.push(`${at}: items/walker/skinned holds no positions for node body, primitive 0`); continue; }
      const off = Math.max(...[0, 1, 2].flatMap((i) => [Math.abs(bounds[0][i]! - w.bounds[0][i]!), Math.abs(bounds[1][i]! - w.bounds[1][i]!)]));
      if (off > 1e-5) failures.push(`${at}: the bounds ${fmt(bounds[0])} to ${fmt(bounds[1])} are not the bone boxes through the palette, ${fmt(w.bounds[0])} to ${fmt(w.bounds[1])}`);
      if (verts.length !== skin.positions.length) { failures.push(`${at}: ${verts.length} skinned vertices, not the mesh's ${skin.positions.length}`); continue; }
      verts.forEach((p, v) => {
        const d = Math.hypot(...sub(p, w.verts[v]!));
        if (d > 1e-5) failures.push(`${at}: vertex ${v} is skinned to ${fmt(p)}, ${d.toExponential(2)} m from the f64 linear blend ${fmt(w.verts[v]!)}`);
        const outside = [0, 1, 2].some((i) => p[i]! < bounds[0][i]! - 1e-6 || p[i]! > bounds[1][i]! + 1e-6);
        if (outside) failures.push(`${at}: vertex ${v} at ${fmt(p)} lies outside the bounds ${fmt(bounds[0])} to ${fmt(bounds[1])}`);
      });
    }
    none(failures, 'skinned vertices and bounds at the 20 sampled times');
  }, TIMEOUT);

  it(`${AC[6]} skinned normals under a non-uniformly scaled and a mirrored joint are unit length and the outward normals of their skinned faces`, () => {
    requireMetal();
    const glb = scaledGlb();
    const g = readGlb(glb);
    const skin = skinOf(g);
    const pal = palettes(skin, worldsAt(g, [], 0), IDENTITY);
    const verts = skinned(skin, pal);
    const faces = verts.length / 3;
    const outward: V3[] = [];
    const naive: V3[] = [];
    for (let k = 0; k < faces; k++) {
      const [a, b, c] = [verts[3 * k]!, verts[3 * k + 1]!, verts[3 * k + 2]!];
      const j = skin.jointsOf[3 * k]![0]!;
      const centre = applyPoint(pal[j]!, j === 0 ? STRETCHED.t : MIRRORED.t);
      let n = unit(cross(sub(b, a), sub(c, a)));
      if (dot3(n, sub(a, centre)) < 0) n = n.map((x) => -x) as V3;
      outward.push(n);
      const m: Matrix = pal[j]!;
      naive.push(unit([0, 1, 2].map((r) => m[r]! * skin.normals[3 * k]![0]! + m[4 + r]! * skin.normals[3 * k]![1]! + m[8 + r]! * skin.normals[3 * k]![2]!) as V3));
    }
    const naiveGap = Math.max(...naive.map((n, k) => Math.hypot(...sub(n, outward[k]!))));
    expect(naiveGap, 'the fixture: normals carried by the joint matrix itself miss the outward face normals by more than 0.1').toBeGreaterThan(0.1);
    const out = dir();
    const asset = writeAsset(out, glb);
    const doc = writeDoc(out, 'scaled', sceneOf('Two octahedra on a stretched and a mirrored joint', asset.sha, [{ item: 'shapes' }], SESSION_LAYER));
    const [reply] = runGpu(bins.gpu(), out, [view3dCall(doc, asset, { size: [320, 240], frames: 1, fps: 30, evaluate: ['items/shapes/skinned'] })]);
    const [frame] = framesOf(reply!, 'the octahedra drawn');
    const normals = positionsOf(frame!.values['items/shapes/skinned'], 'normals');
    const failures: string[] = [];
    if (!normals || normals.length !== verts.length) failures.push(`items/shapes/skinned holds ${normals ? normals.length : 'no'} normals for node body, primitive 0, not ${verts.length}: ${JSON.stringify(frame!.values['items/shapes/skinned'] ?? null).slice(0, 300)}`);
    else normals.forEach((n, v) => {
      const joint = skin.jointsOf[v]![0] === 0 ? 'stretched' : 'mirrored';
      const len = Math.hypot(...n);
      if (Math.abs(len - 1) > 1e-5) failures.push(`vertex ${v} (joint ${joint}): its normal ${fmt(n)} has length ${len.toFixed(7)}`);
      const d = Math.hypot(...sub(n, outward[Math.floor(v / 3)]!));
      if (d > 1e-5) failures.push(`vertex ${v} (joint ${joint}): its normal ${fmt(n)} is not its skinned face's outward normal ${fmt(outward[Math.floor(v / 3)]!)} (${d.toExponential(2)} off)`);
    });
    none(failures, 'skinned normals under the stretched and the mirrored joint');
  }, TIMEOUT);
});
