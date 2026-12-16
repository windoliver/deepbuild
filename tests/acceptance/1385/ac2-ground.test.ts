import { describe, expect, it } from 'vitest';
import { AC, TIMEOUT, fork, groundAt, hydro, params, twoBasins, type Hydro } from './helpers.ts';

const FREEBOARD = 2;

function vertexBelowGround(h: Hydro): string[] {
  const out: string[] = [];
  const p = h.surface.positions;
  for (let v = 0; v < p.length / 3; v++) {
    const [x, y, z] = [p[v * 3]!, p[v * 3 + 1]!, p[v * 3 + 2]!];
    const g = groundAt(h, x, z);
    if (y < g - 0.001) out.push(`surface vertex ${v} at (${x.toFixed(2)}, ${y.toFixed(3)}, ${z.toFixed(2)}) is ${(g - y).toFixed(4)} m below the ground ${g.toFixed(3)}`);
  }
  return out.slice(0, 10);
}

function riverPointsOffGround(h: Hydro): string[] {
  const out: string[] = [];
  for (const c of h.curves) c.points.forEach((pt, i) => {
    const g = groundAt(h, pt.x, pt.z);
    if (pt.surface < g - 0.001) out.push(`curve ${c.id} point ${i} at (${pt.x}, ${pt.z}): surface ${pt.surface} is below the ground ${g.toFixed(4)}`);
    if (pt.surface > g + FREEBOARD + 0.001) out.push(`curve ${c.id} point ${i} at (${pt.x}, ${pt.z}): surface ${pt.surface} stands ${(pt.surface - g).toFixed(3)} m above the ground, more than freeboard ${FREEBOARD} m`);
  });
  return out.slice(0, 10);
}

describe(`${AC[2]} water sits on the ground, never under it nor more than freeboard over it`, () => {
  it.each([
    ['the fork', fork, 0.001],
    ['the two basins', twoBasins, 0.002],
  ] as const)(`${AC[2]} on %s no vertex of the swept water surface is below the carved ground read from the plate's two triangles a cell, and every river point stands within freeboard 2 m above it`, async (_name, heights, threshold) => {
    const h = await hydro(params(threshold, FREEBOARD), heights());
    expect(h.curves.length, 'the job lays at least one river curve').toBeGreaterThan(0);
    expect(vertexBelowGround(h), 'no surface vertex is below the ground').toEqual([]);
    expect(riverPointsOffGround(h), 'every river point is on the ground and within freeboard of it').toEqual([]);
  }, TIMEOUT);
});
