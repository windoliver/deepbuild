import { describe, expect, it } from 'vitest';
import { cellIndex, firstCellDiff, type Graph } from './graph.ts';
import { AC, TIMEOUT, bake, type Plant } from './helpers.ts';
import { gridParams, level, splitFloor } from './level.ts';

function seamFaults(g: Graph): string[] {
  const index = cellIndex(g);
  const out: string[] = [];
  const voxel = g.cell / 2 + 1e-4;
  for (const n of g.nodes) {
    const [i, j] = n.cell!;
    if (!(i === 59 || i === 60 || j === 59 || j === 60)) continue;
    for (const [di, dj] of [[1, 0], [0, 1]] as const) {
      for (const m of index.get(`${i + di},${j + dj}`) ?? []) {
        const f = g.nodes[m]!.floor;
        if (Math.abs(f) < 0.2 && Math.abs(n.floor) < 0.2 && Math.abs(f - n.floor) > voxel) out.push(`cell [${i}, ${j}] at the floor boxes' shared edge has floor ${n.floor.toFixed(3)} m, its neighbour [${i + di}, ${j + dj}] ${f.toFixed(3)} m`);
      }
    }
  }
  return out;
}

async function orderFaults(plant?: Plant): Promise<string[]> {
  const authored = await bake(gridParams(), level(), plant);
  const out: string[] = [];
  for (const [name, w] of [['listed in reverse ID order', level({ order: 'reverse' })], ['with its floor split into four abutting boxes', splitFloor()]] as const) {
    const g = await bake(gridParams(), w, plant);
    if (g.sha === authored.sha) continue;
    out.push(`the level ${name} bakes another graph (${g.sha.slice(0, 12)} for ${authored.sha.slice(0, 12)}): ${firstCellDiff(authored, g) ?? 'its header differs'}`);
    out.push(...seamFaults(g).map((f) => `the level ${name}: ${f}`));
  }
  return out;
}

describe(`${AC[10]} the graph depends only on the static geometry: shape order and a split floor give the same graph`, () => {
  it(`${AC[10]} the level with its shapes in reverse ID order, and with its floor split into four abutting boxes of the same top, bakes the graph by hash of the level as authored, every shared-edge cell within the voxel height of its neighbours`, async () => {
    expect(await orderFaults(), 'the same graph by hash, no cell or link added or lost').toEqual([]);
    expect(seamFaults(await bake(gridParams(), splitFloor())), 'at the floor boxes\' shared edges every cell\'s floor is its neighbours\' within the voxel height').toEqual([]);
  }, TIMEOUT);

  it(`${AC[10]} a planted baker that rasterizes shapes in list order with a strict comparison at a voxel boundary (raster_list_order_strict) changes the graph and fails, naming the cell`, async () => {
    const found = await orderFaults('raster_list_order_strict');
    expect(found.length, 'the planted baker changes the graph').toBeGreaterThan(0);
    expect(found.join('\n'), `the failure names a cell: ${found.slice(0, 3).join(' | ')}`).toMatch(/cell \[-?\d+, -?\d+\]/);
  }, TIMEOUT);
});
