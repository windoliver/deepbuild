import { expect } from 'vitest';
import { cellIndex, interior, nodeAt, offGraphAlong, pointsOf, route, type Graph } from './graph.ts';
import type { V3 } from './level.ts';

export function searchedPath(g: Graph, from: V3, to: V3, usable: (i: number) => boolean = interior(g), simplify = true): V3[] {
  const [a, b] = [nodeAt(g, from), nodeAt(g, to)];
  expect([a, b].map((x) => x !== undefined), `this suite's own search places ${JSON.stringify(from)} and ${JSON.stringify(to)} on nodes`).toEqual([true, true]);
  const nodes = route(g, a!, b!, (i) => i === a || i === b || usable(i));
  expect(nodes, `this suite's own search finds a route from ${JSON.stringify(from)} to ${JSON.stringify(to)}`).not.toBeNull();
  return pointsOf(g, nodes!, simplify);
}

export interface Cut { points: V3[]; segment: number }
export function cutCorner(g: Graph, path: V3[], corner: [number, number]): Cut {
  const index = cellIndex(g);
  const d = (p: V3): number => Math.hypot(p[0] - corner[0], p[2] - corner[1]);
  const k = path.reduce((best, p, i) => (i > 0 && i < path.length - 1 && d(p) < d(path[best]!) ? i : best), 1);
  for (let w = 0; k - w >= 1 && k + w <= path.length - 2; w++) {
    const [before, after] = [path[k - w - 1]!, path[k + w + 1]!];
    if (offGraphAlong(g, before, after, index)) return { points: [...path.slice(0, k - w), ...path.slice(k + w + 1)], segment: k - w - 1 };
  }
  throw Error(`no chord around the corner ${JSON.stringify(corner)} leaves the graph: the fixture doesn't cut a corner`);
}
