import { describe, expect, it } from 'vitest';
import { centre, cellIndex, nodeAt, nodesIn, route, type Graph } from '../183/graph.ts';
import { AC, TIMEOUT, bakeClasses, bakeLogic, crossingsOf, logicPiece, passedWrong, physics, prebuild, reachCall, show } from '../183/helpers.ts';
import { CLASSES, EAST, LAKE_CENTRE, LAND, SHIP, WEST, classParams, landPlate, type ClassName, type V3 } from '../183/level.ts';
import { searchedPath } from '../183/paths.ts';
import { CROSSING } from './crossing.ts';

prebuild();

const NAMES = CLASSES.map((c) => c.name);
const RIDGE = { x: [LAND.ridgeX - 8, LAND.ridgeX + 8] as [number, number] };
const offPass = (g: Graph) => nodesIn(g, { x: RIDGE.x, z: [-64, LAND.passZ - LAND.passHalf - 1] }).concat(nodesIn(g, { x: RIDGE.x, z: [LAND.passZ + LAND.passHalf + 1, 64] })).filter((i) => g.nodes[i]!.floor > 0.5);
const deep = (g: Graph) => g.nodes.filter((n) => n.floor < -0.5).length;
const joins = (g: Graph, a: V3, b: V3, usable?: (i: number) => boolean): boolean => {
  const [s, t] = [nodeAt(g, a), nodeAt(g, b)];
  return s !== undefined && t !== undefined && route(g, s, t, usable) !== null;
};
const outsidePass = (g: Graph) => (i: number) => {
  const c = centre(g, i);
  return !(c[0] > RIDGE.x[0] && c[0] < RIDGE.x[1] && Math.abs(c[2] - LAND.passZ) <= LAND.passHalf + 1);
};
const onCrossingLine = (g: Graph) => (i: number) => Math.abs(centre(g, i)[0] - CROSSING.north[0]) < g.cell / 2;

function classFaults(gs: Record<ClassName, Graph>): string[] {
  const out: string[] = [];
  const { land, all_terrain: all, hover, ship } = gs;
  if (!joins(land, WEST, EAST)) out.push('land: the graph doesn\'t reach the far side');
  if (joins(land, WEST, EAST, outsidePass(land))) out.push('land: the graph reaches the far side without the pass');
  if (offPass(land).length) out.push(`land: ${offPass(land).length} nodes on the 40° ridge`);
  if (deep(land)) out.push(`land: ${deep(land)} nodes deeper than 0.5 m in the lake`);
  if (!joins(all, WEST, EAST, outsidePass(all)) || !offPass(all).length) out.push('all_terrain: the graph doesn\'t cross the 40° ridge');
  if (deep(all)) out.push(`all_terrain: ${deep(all)} nodes deeper than 0.5 m in the lake`);
  if (!joins(hover, WEST, LAKE_CENTRE) || !joins(hover, CROSSING.north, CROSSING.south, onCrossingLine(hover))) out.push('hover: the graph doesn\'t cross the lake');
  if (offPass(hover).length) out.push(`hover: ${offPass(hover).length} nodes on the 40° ridge`);
  const shallow = ship.nodes.filter((n) => n.floor > -2 + 1e-3);
  if (!ship.nodes.length || shallow.length) out.push(`ship: ${ship.nodes.length} nodes, ${shallow.length} of them under 2 m deep`);
  return out;
}

describe(`${AC[13]} move classes bake one graph each: land through the pass, all-terrain over the ridge, hover across the lake, ship in deep water`, () => {
  it(`${AC[13]} on the 128 × 128 m plate each class's graph keeps its own cells, the hover's straight from the lake's north shore to its south shore, and nav.reach passes for each class's goals`, async () => {
    const p = landPlate();
    const gs = (await bakeClasses(classParams(), p, NAMES)) as Record<ClassName, Graph>;
    expect(classFaults(gs), 'each class\'s graph keeps the cells its slope, climb and depth allow').toEqual([]);
    const asks: [ClassName, V3, V3][] = [['land', WEST, EAST], ['all_terrain', WEST, EAST], ['hover', WEST, LAKE_CENTRE], ['hover', CROSSING.north, CROSSING.south], ['ship', SHIP.from, SHIP.to]];
    const replies = physics(asks.map(([c, a, b]) => reachCall({ plate: p, graph: gs[c], starts: [a], goals: [b] })));
    expect(asks.flatMap(([c], i) => passedWrong(replies[i]!, c)), 'nav.reach passes each class\'s goals').toEqual([]);
  }, TIMEOUT);

  it(`${AC[13]} a planted bake that uses the land mask for every class (land_mask_all_classes) lets no hover cross the lake, and a hover's stored path straight across it fails nav.reach, naming the class and the segment`, async () => {
    const p = landPlate();
    const clean = (await bakeClasses(classParams(), p, NAMES)) as Record<ClassName, Graph>;
    const planted = (await bakeClasses(classParams(), p, NAMES, 'land_mask_all_classes')) as Record<ClassName, Graph>;
    const faults = classFaults(planted);
    expect(faults.some((f) => f.startsWith('hover:') && /lake/.test(f)), `the judge names the class hover: ${JSON.stringify(faults)}`).toBe(true);
    const path = searchedPath(clean.hover, CROSSING.north, CROSSING.south, onCrossingLine(clean.hover), false);
    const index = cellIndex(planted.hover);
    const segment = path.findIndex((_, k) => k + 1 < path.length && nodeAt(planted.hover, path[k + 1]!, index) === undefined);
    expect(segment, 'the hover\'s path leaves the planted graph somewhere').toBeGreaterThanOrEqual(0);
    const { bake: baked } = bakeLogic(logicPiece({ id: 'hovercraft', writes: { crossing: { type: 'vec3', count: path.length } }, init: { crossing: path }, assets: [] }), 2);
    const [r] = physics([reachCall({ plate: p, graph: planted.hover, starts: [CROSSING.north], goals: [CROSSING.north], paths: ['hovercraft.crossing'], bake: baked })]);
    const crossings = crossingsOf(r!);
    const named = crossings.length ? [`hover: nav.reach fails the hover's path across the lake at segment ${String(crossings[0]!['segment'])}`] : [];
    expect(r!['verdict'], `nav.reach fails the hover's path on the planted graph: ${show(r)}`).toBe('FAIL');
    expect(named, 'the failure names the class and the segment').toEqual([`hover: nav.reach fails the hover's path across the lake at segment ${segment}`]);
  }, TIMEOUT);
});
