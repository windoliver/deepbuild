import { describe, expect, it } from 'vitest';
import { IDENTITY, boneBoxes, boundsFrom, channelsOf, palettes, readGlb, skinOf, skinned, worldsAt, type V3 } from '../../526/evaluation/rig.ts';
import { SPAN_S, walker } from '../../526/gpu/walker.ts';
import {
  AC, ITEM, TIMEOUT, characterCall, failsNaming, fmt, framesOf, largestGap, materialWith, none, preskinOf, pushOperator, requireMetal, runGpu, useBin, useDir,
  valueOf, walkDoc, withOperators, type JsonObject, type Planted,
} from './helpers.ts';

const gpu = useBin('deep-gpu');
const dir = useDir();
const PUSH = 0.04;
const FPS = 25;
const TIMES = 100;
const OP = 'bind_push';
const character = walker({ vertices: 2_000 });
const glb = readGlb(character.glb);
const skin = skinOf(glb);
const clip = channelsOf(glb, 'walk');
const pushedSkin = { ...skin, positions: skin.positions.map((p, v) => p.map((x, c) => x + PUSH * skin.normals[v]![c]!)) };

const tOf = (n: number): number => n / FPS;
function referenceAt(n: number): { drawn: V3[]; ungrown: [V3, V3] } {
  const pal = palettes(skin, worldsAt(glb, clip, tOf(n) % SPAN_S), IDENTITY);
  return { drawn: skinned(pushedSkin, pal), ungrown: boundsFrom(boneBoxes(skin), pal) };
}
const reference = Array.from({ length: TIMES }, (_, n) => referenceAt(n));
const outsideBy = (p: readonly number[], [lo, hi]: readonly [readonly number[], readonly number[]]): number =>
  Math.max(...[0, 1, 2].map((i) => Math.max(lo[i]! - p[i]!, p[i]! - hi[i]!)));
const escapingUngrown = (n: number): Set<number> =>
  new Set(reference[n]!.drawn.flatMap((p, v) => (outsideBy(p, reference[n]!.ungrown) > 1e-6 ? [v] : [])));

const pushDoc = (sha: string): JsonObject =>
  withOperators(walkDoc({ sha, size: [480, 360], animation: 'walk' }), { [OP]: pushOperator(PUSH), push_mat: materialWith(OP) }, { [ITEM]: 'push_mat' });

function boxOf(v: unknown, what: string): [number[], number[]] {
  const ok = (r: unknown): r is number[] => Array.isArray(r) && r.length === 3 && r.every((x) => typeof x === 'number');
  expect(Array.isArray(v) && v.length === 2 && ok(v[0]) && ok(v[1]), `${what} is [[x, y, z], [x, y, z]], got ${JSON.stringify(v)?.slice(0, 200)}`).toBe(true);
  return v as [number[], number[]];
}

function sampled(planted?: Planted): { escapes: string[]; gaps: string[] } {
  const out = dir();
  const call = characterCall(out, character.glb, 'pushed', pushDoc, { fps: FPS, from: 0, frames: TIMES, capture: [], preskin: [ITEM], evaluate: [`items/${ITEM}/bounds`] });
  const [reply] = runGpu(gpu(), out, [call], planted);
  const what = `the pushed walker${planted ? ` under ${planted}` : ''}`;
  const frames = framesOf(reply!, what);
  expect(frames.map((f) => f['frame']), `${what}: one frame for each of the ${TIMES} sampled times`).toEqual(Array.from({ length: TIMES }, (_, n) => n));
  const escapes: string[] = []; const gaps: string[] = [];
  frames.forEach((frame, n) => {
    const at = `frame ${n} (t = ${tOf(n).toFixed(2)} s)`;
    const bounds = boxOf(valueOf(frame, `items/${ITEM}/bounds`, what), `${at}: items/${ITEM}/bounds`);
    const drawn = preskinOf(frame, ITEM, what).positions;
    const want = reference[n]!.drawn;
    if (drawn.length !== want.length) { gaps.push(`${at}: ${drawn.length} vertices drawn, the mesh has ${want.length}`); return; }
    const off = drawn.map((p, v) => ({ v, p, d: largestGap(p, want[v]!) })).filter((o) => !(o.d <= 1e-4));
    if (off.length) gaps.push(`${at}: ${ITEM} vertex ${off[0]!.v} drawn at ${fmt(off[0]!.p)}, ${off[0]!.d.toExponential(2)} m from the f64 pushed-then-skinned reference ${fmt(want[off[0]!.v]!)}; ${off.length} vertices are off`);
    const outside = drawn.map((p, v) => ({ v, p, by: outsideBy(p, bounds) })).filter((o) => !(o.by <= 1e-5)).sort((a, b) => b.by - a.by);
    if (outside.length) escapes.push(`${at}: ${ITEM} vertex ${outside[0]!.v} drawn at ${fmt(outside[0]!.p)} lies ${outside[0]!.by.toFixed(5)} m outside the bounds ${fmt(bounds[0])} to ${fmt(bounds[1])}; ${outside.length} vertices lie outside`);
  });
  return { escapes, gaps };
}

describe(`${AC[5]} bone boxes grow by offset_max, so the bounds hold every drawn vertex`, () => {
  it(`${AC[5]} with offset_max 0.04 m and an operator pushing every vertex 0.04 m along its bind normal, every vertex the pre-skin draws for a walking character is the pushed vertex skinned and lies inside the item's bounds at 100 sampled t`, () => {
    requireMetal();
    const { escapes, gaps } = sampled();
    none([...gaps, ...escapes], 'the pushed walker over 100 sampled times');
  }, TIMEOUT);

  it(`${AC[5]} the planted bound that leaves the bone boxes ungrown, bone_boxes_ungrown, lets a pushed vertex escape and fails, naming the vertex`, () => {
    expect(escapingUngrown(0).size, 'the fixture: at t = 0 the f64 reference puts pushed vertices outside the ungrown bone boxes').toBeGreaterThan(0);
    requireMetal();
    const { escapes } = sampled('bone_boxes_ungrown');
    failsNaming(escapes, [`${ITEM} vertex`], 'bone_boxes_ungrown');
    const named = escapes.map((f) => f.match(/^frame (\d+) .*? vertex (\d+) drawn at/)).flatMap((m) => (m ? [{ n: Number(m[1]), v: Number(m[2]) }] : []));
    expect(named.filter(({ n, v }) => !escapingUngrown(n).has(v)), 'every vertex named outside the planted bound is one the f64 reference pushes past the ungrown bone boxes at that time').toEqual([]);
  }, TIMEOUT);
});
