import { describe, expect, it } from 'vitest';
import { AC, TIMEOUT, hydro, params, show, unevenFork } from './helpers.ts';

describe(`${AC[6]} a higher threshold removes only tributaries, by curve ID`, () => {
  it(`${AC[6]} raising the threshold on the uneven fork from 0.001 to 0.005 km² removes the side valley's tributary and keeps every other curve under its ID with its last point`, async () => {
    const low = await hydro(params(0.001), unevenFork());
    const high = await hydro(params(0.005), unevenFork());
    const before = new Map(low.curves.map((c) => [c.id, c]));
    const kept = high.curves.map((c) => c.id);
    expect(kept.filter((id) => !before.has(id)), `every curve at 0.005 km² has an ID it had at 0.001 km²: ${show(kept)} against ${show([...before.keys()])}`).toEqual([]);
    const removed = [...before.values()].filter((c) => !kept.includes(c.id));
    expect(removed.length, 'the rise removes at least one curve').toBeGreaterThan(0);
    expect(removed.filter((c) => c.to === null).map((c) => c.id), 'every curve removed flowed into another river').toEqual([]);
    const moved = high.curves.filter((c) => {
      const [a, b] = [c.points[c.points.length - 1]!, before.get(c.id)!.points[before.get(c.id)!.points.length - 1]!];
      return Math.hypot(a.x - b.x, a.z - b.z) > 1e-6;
    }).map((c) => c.id);
    expect(moved, 'each curve kept ends where it ended under the same ID').toEqual([]);
  }, TIMEOUT);
});
