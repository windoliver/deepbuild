import { describe, expect, it } from 'vitest';
import {
  AC, DARK_SKY, HEAD, PREPASS_LOOK, TIMEOUT, arr, failsNaming, frameAt, framesOf, headDoc, none, num, obj, offTriangles, plainSun, requireMetal, rootsOf, runGpu,
  skinnedOf, str, useBin, useDir, writeAsset, writeJson, type JsonObject, type Planted,
} from './helpers.ts';
import { head } from './head.ts';
import type { Vec3 } from '../../1988/glb.ts';

const gpu = useBin('deep-gpu');
const dir = useDir();
const VERTICES = 20_000;
const STRANDS = 50_000;
const FPS = 98;
const FRAME = 25;
const SIZE: [number, number] = [480, 360];
const character = head({ columns: 198, scalpRows: 40, faceRows: 61, strands: { count: STRANDS, points: 8 } });

function frameCall(out: string): JsonObject {
  const asset = writeAsset(out, character.glb);
  const sun = plainSun([-50, 30, 0], { shadow: true, cascades: 1 });
  const doc = writeJson(out, 'palette', headDoc({ sha: asset.sha, size: SIZE, strands: true, items: { sky: DARK_SKY, sun } }));
  return {
    call: 'view3d', doc, look: PREPASS_LOOK, size: SIZE, fps: FPS, from: FRAME, frames: 1, capture: 'every', targets: ['final'],
    counts: true, preskin: [HEAD], strands: [HEAD], assets: { [asset.sha]: asset.path },
  };
}

interface Drawn { rows: { pass: string; item: string; vertices: number }[]; roots: Vec3[]; scalp: Vec3[] }
function drawn(bin: string, out: string, planted?: Planted): Drawn {
  const what = `one frame of the head${planted ? ` under ${planted}` : ''}`;
  const [reply] = runGpu(bin, out, [frameCall(out)], planted);
  const frame = frameAt(framesOf(reply!, what), FRAME, what);
  const counts = obj(frame['counts'], `${what}: counts`);
  const rows = arr(counts['skinning'], `${what}: counts.skinning`).map((r, i) => {
    const o = obj(r, `${what}: counts.skinning[${i}]`);
    return { pass: str(o['pass'], `${what}: skinning[${i}].pass`), item: str(o['item'], `${what}: skinning[${i}].item`), vertices: num(o['vertices'], `${what}: skinning[${i}].vertices`) };
  });
  const preskin = skinnedOf(obj(frame['preskin'], `${what}: preskin`)[HEAD], `${what}: preskin.${HEAD}`);
  const scalp = preskin.filter((s) => s.node === 'scalp');
  expect(scalp.length, `${what}: the pre-skin read back holds the scalp node's one primitive`).toBe(1);
  return { rows, roots: rootsOf(frame, HEAD, what), scalp: scalp[0]!.positions };
}

function countFailures(rows: Drawn['rows'], what: string): string[] {
  const total = rows.reduce((s, r) => s + r.vertices, 0);
  const failures = rows.filter((r) => r.pass !== 'preskin').map((r) => `${what}: the ${r.pass} pass puts ${r.vertices} vertices of ${r.item} through the palette`);
  if (total !== VERTICES) failures.push(`${what}: ${total} vertices go through the palette in the frame, ${VERTICES} wanted, in the passes ${[...new Set(rows.map((r) => r.pass))].join(', ')}`);
  return failures;
}

describe(`${AC[5]} the head's strands read the pre-skin`, () => {
  it(`${AC[5]} a skinned head of 20,000 vertices with 50,000 strands, drawn in the prepass, color and one shadow map, puts 20,000 vertices through the palette in the frame, all in the pre-skin, with every strand rooted on the pre-skinned scalp`, () => {
    requireMetal();
    const out = dir();
    expect(character.vertices, 'the fixture head has 20,000 vertices').toBe(VERTICES);
    expect(character.bindings.length, 'the fixture head has 50,000 strands').toBe(STRANDS);
    const d = drawn(gpu(), out);
    none([...countFailures(d.rows, 'one frame'), ...offTriangles(character, d.roots, d.scalp, 1e-5, 'on the pre-skinned scalp')], 'the palette count and the strand roots');
  }, TIMEOUT);

  it(`${AC[5]} the planted strand pass that skins its root triangle in its own vertex stage draws the same strands and fails the count, naming the pass`, () => {
    requireMetal();
    const out = dir();
    const shipped = drawn(gpu(), out);
    const twin = drawn(gpu(), out, 'strands_skin_roots_in_vertex_stage');
    expect(twin.roots.length, 'the twin draws every strand').toBe(STRANDS);
    const moved = twin.roots.flatMap((r, k) => { const d = Math.hypot(...r.map((x, c) => x - shipped.roots[k]![c]!)); return d <= 1e-5 ? [] : [`strand ${k}: ${d} m`]; });
    expect(moved, `the twin draws the same strands: its roots within 1e-5 m of the shipped program's, but ${moved.length} differ: ${moved.slice(0, 5).join('; ')}`).toEqual([]);
    const passes = [...new Set(twin.rows.filter((r) => r.pass !== 'preskin').map((r) => r.pass))];
    expect(passes.length, `the twin reports the palette its strand pass blends, in a pass other than the pre-skin: ${JSON.stringify(twin.rows)}`).toBeGreaterThan(0);
    failsNaming(countFailures(twin.rows, 'one frame under the twin'), passes, 'strands_skin_roots_in_vertex_stage');
  }, TIMEOUT);
});
