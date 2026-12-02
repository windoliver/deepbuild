import { describe, expect, it } from 'vitest';
import { AC, DOC, SLOW, admitted, arr, buildsOf, declaredOf, failsNaming, fixture, geometryCall, isObject, meshRow, none, partsOf, refusalProblems, runShow, scenario, sceneDoc, show, shown, uv0Of, useDir, useShow, v3, type JsonObject, type ShowPlanted } from './helpers.ts';
import { fmt, seededPoints, slabBounds, topology, volumeOf, weld, weldedTriangles, weldKey, type V3 } from './reference.ts';

const bin = useShow();
const dir = useDir();

const CRATE: V3 = [1, 0.5, 2];
const REL = 1e-12;
const CAP = 4096;
const CRYSTAL = fixture('crystal-120.json');
const CRYSTAL_POINTS = arr(CRYSTAL['points'], 'crystal points').map((p, i) => v3(p, `crystal point ${i}`));
const MANY = seededPoints(CAP + 1, 1778);

const crateCorners = (): Set<string> => {
  const box = slabBounds(CRATE);
  const out = new Set<string>();
  for (const x of [box.lo[0], box.hi[0]]) for (const y of [box.lo[1], box.hi[1]]) for (const z of [box.lo[2], box.hi[2]]) out.add(weldKey([x, y, z]));
  return out;
};
const sameSet = (a: Set<string>, b: Set<string>): boolean => a.size === b.size && [...a].every((k) => b.has(k));
const crate = (): JsonObject => ({ kind: 'slab@1', params: { size: CRATE } });

function partProblems(planted?: ShowPlanted): string[] {
  const sideDoc = sceneDoc('A hull of a crate\'s sides', {
    crate: crate(),
    hull_nat: { kind: 'hull@1', params: { of: 'crate#side', uv0: 'natural' } },
    hull_box: { kind: 'hull@1', params: { of: 'crate#side', uv0: 'box' } },
  });
  const topDoc = sceneDoc('A hull of a crate\'s top', { crate: crate(), top_hull: { kind: 'hull@1', params: { of: 'crate#top' } } });
  const [sideShown, built, topShown] = runShow(bin(), scenario(dir(), [DOC.a, DOC.b], [
    show(DOC.a, sideDoc), geometryCall(DOC.a, ['hull_nat', 'hull_box']), show(DOC.b, topDoc),
  ], planted));
  admitted(sideShown!, 'the hull of the crate\'s sides');
  const out: string[] = [];
  const g = meshRow(built!, 'hull_nat', 'the hull of crate#side');
  const w = weld(g.positions);
  const corners = crateCorners();
  if (!sameSet(new Set(w.points.map(weldKey)), corners)) out.push(`hull_nat: its ${w.points.length} welded corners are not the crate's 8`);
  if (g.indices.length / 3 !== 12) out.push(`hull_nat: ${g.indices.length / 3} triangles, not 12`);
  const tris = weldedTriangles(g.indices, w.ids);
  const t = topology(tris);
  if (t.open || t.nonManifold || t.misoriented || t.V - t.E + t.F !== 2) out.push(`hull_nat: not one closed mesh: ${t.open} open edges, ${t.nonManifold} non-manifold, ${t.misoriented} misoriented, V − E + F = ${t.V - t.E + t.F}`);
  const volume = volumeOf(w.points, tris);
  const want = CRATE[0] * CRATE[1] * CRATE[2];
  if (!(Math.abs(volume - want) <= REL * want)) out.push(`hull_nat: volume ${fmt(volume)} m³, not ${want} m³ within ${REL} relative`);
  const parts = partsOf(g, 'the hull of crate#side');
  const all = [...Array(g.indices.length / 3).keys()];
  if ([...parts.keys()].join(',') !== 'hull' || [...(parts.get('hull') ?? [])].sort((a, b) => a - b).join(',') !== all.join(',')) out.push(`hull_nat: its parts are ${shown(g.raw['parts'])}, not one part hull holding every triangle`);
  const shape = g.raw['true_shape'];
  const pieces = Array.isArray(shape) ? shape : [];
  const piece = pieces.length === 1 && isObject(pieces[0]) && Array.isArray(pieces[0]['convex']) ? pieces[0]['convex'] : null;
  if (!piece) out.push(`hull_nat: its true_shape is ${shown(shape)}, not one convex piece`);
  else if (!sameSet(new Set(piece.map((p, i) => weldKey(v3(p, `hull_nat.true_shape[0].convex[${i}]`)))), corners)) out.push(`hull_nat: its true shape's convex piece lies on ${shown(piece)}, not on the crate's 8 corners`);
  const box = meshRow(built!, 'hull_box', 'the hull of crate#side with uv0 box');
  if (JSON.stringify(box.positions) !== JSON.stringify(g.positions)) out.push('hull_box: its positions differ from hull_nat\'s, so their uv0 cannot be compared value for value');
  else if (JSON.stringify(uv0Of(g, 'hull_nat')) !== JSON.stringify(uv0Of(box, 'hull_box'))) out.push('hull_nat: its natural uv0 differs from its uv0: box');
  out.push(...refusalProblems(dir(), topShown!, 'top_hull', 'a hull of crate#top', { code: 'hull.flat', label: 'hull.flat' }));
  return out;
}

function capProblems(planted?: ShowPlanted): string[] {
  const fits = sceneDoc('Hulls at the point cap', {
    big4096: { kind: 'hull@1', params: { points: MANY.slice(0, CAP) } },
    crystal_smooth: { kind: 'hull@1', params: { points: CRYSTAL_POINTS } },
    crystal_flat: { kind: 'hull@1', params: { points: CRYSTAL_POINTS, shade: 'flat' } },
  });
  const over = sceneDoc('A hull past the point cap', { big4097: { kind: 'hull@1', params: { points: MANY } } });
  const [fitsShown, estimate, built, overShown] = runShow(bin(), scenario(dir(), [DOC.a, DOC.b], [
    show(DOC.a, fits), geometryCall(DOC.a, ['crystal_smooth', 'crystal_flat'], { estimate_only: true }), geometryCall(DOC.a, ['big4096']), show(DOC.b, over),
  ], planted));
  admitted(fitsShown!, 'the hulls at the cap');
  const out: string[] = [];
  expect(buildsOf(estimate!, 'the crystals\' estimate'), 'estimate_only builds nothing').toBe(0);
  const n = CRYSTAL_POINTS.length;
  const smooth = declaredOf(estimate!, 'crystal_smooth', 'the crystals\' estimate').vertices;
  const flat = declaredOf(estimate!, 'crystal_flat', 'the crystals\' estimate').vertices;
  if (smooth !== n) out.push(`crystal_smooth: declares ${smooth} vertices before it builds, not ${n}`);
  if (flat !== 6 * n - 12) out.push(`crystal_flat: declares ${flat} vertices before it builds, not 6n − 12 = ${6 * n - 12}`);
  const big = meshRow(built!, 'big4096', 'the hull of 4,096 points');
  const bw = weld(big.positions);
  const bt = topology(weldedTriangles(big.indices, bw.ids));
  if (bt.F === 0 || bt.open || bt.nonManifold || bt.V - bt.E + bt.F !== 2) out.push(`big4096: the hull of 4,096 points isn't one closed mesh (${bt.F} triangles, ${bt.open} open edges, V − E + F = ${bt.V - bt.E + bt.F})`);
  out.push(...refusalProblems(dir(), overShown!, 'big4097', '4,097 points', { text: /4,?097/, label: 'the count 4097' }));
  return out;
}

describe(`${AC[8]} hull inputs: a part, the point cap and declared counts`, () => {
  it(`${AC[8]} a hull of crate#side has 8 corners, 12 triangles, 1 m³, one part hull, one convex piece on those corners and a natural uv0 equal to box, and a hull of crate#top is refused with hull.flat`, () => {
    expect(CRATE[0] * CRATE[1] * CRATE[2], 'the crate\'s volume').toBe(1);
    none(partProblems(), 'the hulls of the crate\'s parts');
  }, SLOW);

  it(`${AC[8]} 4,096 points build, 4,097 are refused naming the item and the count, and the 120-point crystal declares 120 vertices smooth and 708 flat before it builds`, () => {
    expect([CRYSTAL_POINTS.length, 6 * CRYSTAL_POINTS.length - 12], 'the crystal\'s n and 6n − 12').toEqual([120, 708]);
    expect(new Set(MANY.map(weldKey)).size, 'the 4,097 seeded points are distinct').toBe(CAP + 1);
    none(capProblems(), 'the hulls at the cap');
  }, SLOW);

  it(`${AC[8]} the planted hull_part_reads_whole_item (a hull that reads the whole item for a part) builds a box from #top and fails, naming the item`, () => {
    failsNaming(partProblems('hull_part_reads_whole_item'), ['top_hull: '], 'the planted hull_part_reads_whole_item');
  }, SLOW);

  it(`${AC[8]} the planted hull_no_cap (a hull with no point cap) builds 4,097 points and fails, naming the item`, () => {
    failsNaming(capProblems('hull_no_cap'), ['big4097: '], 'the planted hull_no_cap');
  }, SLOW);
});
