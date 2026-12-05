import { describe, expect, it } from 'vitest';
import { centre, nodesIn, type Graph } from './graph.ts';
import { AC, TIMEOUT, bake } from './helpers.ts';
import { RAMP, SOLIDS, START, gridParams, level, rampTop } from './level.ts';

const UPSTREAM = 'the upstream filter and rasterization tests, pinned at 9f4ce64458';

const footprint = (id: string, inX = 0, inZ = inX) => {
  const s = SOLIDS[id]!;
  return { x: [s.pos[0] - s.half[0] + inX, s.pos[0] + s.half[0] - inX] as [number, number], z: [s.pos[2] - s.half[2] + inZ, s.pos[2] + s.half[2] - inZ] as [number, number] };
};
const floorsOn = (g: Graph, id: string, inX: number, inZ: number): number[] => nodesIn(g, footprint(id, inX, inZ)).map((i) => g.nodes[i]!.floor);

function upstreamCases(g: Graph): string[] {
  const out: string[] = [];
  const half = g.cell / 2 + 1e-3;
  const stepTop = floorsOn(g, 'stair_low', 0.1, 0.35).filter((f) => Math.abs(f - 0.3) <= half);
  const linkedUp = g.links.some((l) => Math.abs(g.nodes[l.a]!.floor) <= half && Math.abs(g.nodes[l.b]!.floor - 0.3) <= half);
  if (!stepTop.length || !linkedUp) out.push('low obstacles under the climb are walkable: the 0.3 m step under the 0.35 m climb is walkable and joined to the floor');
  if (g.links.some((l) => Math.abs(l.rise) > g.climb + 1e-3)) out.push('a low obstacle over the climb stays unwalkable: no link rises past the climb');
  const rim = nodesIn(g, { x: [0.3, 1.9], z: [4.0, 4.0 + g.cell] }, [0.8, 1.0]);
  if (rim.length) out.push(`ledge edges are unwalkable: the platform's cells on its 0.9 m drop are walkable, such as ${JSON.stringify(centre(g, rim[0]!))}`);
  const under = nodesIn(g, footprint('table', 0.3), [-half, half]);
  if (under.length) out.push(`a floor under a low-hanging obstacle is unwalkable: the floor under the table 1.2 m up holds ${under.length} walkable cells`);
  const open = nodesIn(g, { x: [START[0] - 0.3, START[0] + 0.3], z: [START[2] - 0.3, START[2] + 0.3] }, [-half, half]);
  if (!open.length) out.push('a floor with room above stays walkable: the open floor by the start holds no walkable cell');
  const ramp = nodesIn(g, { x: [RAMP.ramp_30.x - 0.3, RAMP.ramp_30.x + 0.3], z: [RAMP.ramp_30.z - 0.3, RAMP.ramp_30.z + 0.3] });
  if (!ramp.some((i) => Math.abs(g.nodes[i]!.floor - rampTop('ramp_30', centre(g, i)[0])) <= 0.15)) out.push('slope marking: a surface under the slope limit is walkable');
  if (nodesIn(g, { x: [RAMP.ramp_50.x - 0.3, RAMP.ramp_50.x + 0.3], z: [RAMP.ramp_50.z - 0.3, RAMP.ramp_50.z + 0.3] }).length) out.push('slope marking: a surface over the slope limit is unwalkable');
  for (const [id, top, inX] of [['stair_low', 0.3, 0.1], ['stair_mid', 0.6, 0.1], ['platform', 0.9, 0.35]] as const) {
    const on = floorsOn(g, id, inX, 0.35);
    const off = on.filter((f) => Math.abs(f - top) > half);
    if (off.length || !on.length) out.push(`rasterization: ${id}'s cells take its top, ${top} m, within half a cell up: ${JSON.stringify(off.slice(0, 4))}`);
  }
  return out;
}

describe(`${AC[2]} ${AC[10]} ported upstream cases run against our graph of the level`, () => {
  it(`${AC[2]} ${AC[10]} ${UPSTREAM}: the low-obstacle, ledge, low-height and slope marks and the spans of rasterized boxes, read from the graph the navigate job bakes`, async () => {
    expect(upstreamCases(await bake(gridParams(), level())), `${UPSTREAM}: each ported case holds`).toEqual([]);
  }, TIMEOUT);
});
