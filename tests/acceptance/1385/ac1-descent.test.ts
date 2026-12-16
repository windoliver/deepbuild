import { describe, expect, it } from 'vitest';
import { AC, TIMEOUT, fork, hydro, params, twoBasins, unevenFork, type Hydro } from './helpers.ts';

function rises(h: Hydro): string[] {
  const out: string[] = [];
  for (const c of h.curves) for (let i = 1; i < c.points.length; i++) {
    const [a, b] = [c.points[i - 1]!, c.points[i]!];
    if (b.surface > a.surface + 0.001) out.push(`curve ${c.id} rises ${(b.surface - a.surface).toFixed(4)} m from point ${i - 1} (${a.x}, ${a.z}) to point ${i} (${b.x}, ${b.z})`);
  }
  return out.slice(0, 10);
}

describe(`${AC[1]} a river's surface never rises downstream`, () => {
  it.each([
    ['the fork', fork, 0.001],
    ['the uneven fork', unevenFork, 0.001],
    ['the two basins', twoBasins, 0.002],
  ] as const)(`${AC[1]} along every river curve on %s, surface height never rises from one point to the next downstream by more than 1 mm`, async (_name, heights, threshold) => {
    const h = await hydro(params(threshold), heights());
    expect(h.curves.length, 'the job lays at least one river curve').toBeGreaterThan(0);
    expect(rises(h), 'no surface rises downstream').toEqual([]);
  }, TIMEOUT);
});
