import { describe, expect, it } from 'vitest';
import { TIMEOUT, logicBin, prebuild } from '../190/helpers.ts';
import { centre, writeGraph } from '../925/graphs.ts';
import { AC, INTERFACE, bakeOne, navlib } from '../925/helpers.ts';
import { foundAt, pairsItem, pairsPiece } from '../925/runs.ts';

prebuild(() => { logicBin(); });

const [A, B, C, X] = [0, 1, 2, 3];
const both = (a: number, b: number, cost: number) => [{ a, b, cost }, { a: b, b: a, cost }];
const abcx = () => writeGraph({
  cell: 1, radius: 0.3, nodes: [[1, 0], [2, 1], [3, 0], [0, 0]],
  links: [...both(A, B, 100), ...both(B, C, 100), ...both(A, C, 1000), ...both(X, A, 100)],
});

describe(`${AC[1]} an upstream engine's A* tests, ported: the search follows link costs to the least-cost route, not the fewest links`, () => {
  it(`${AC[1]} ABC path and ABCX path: with A→C costing 1000 against 100 for the others, path from A to C is A, B, C and from X to C is X, A, B, C`, () => {
    const g = abcx();
    const pairs = [{ from: centre(g, A), to: centre(g, C), a: A, b: C }, { from: centre(g, X), to: centre(g, C), a: X, b: C }];
    const p = pairsItem({ graph: g, pairs, module: INTERFACE, kinds: 1, budget: 0 });
    const n = navlib();
    const [abc, abcx1] = foundAt(bakeOne(pairsPiece(p, [n.ref], [], n.assets), 3, 'path over the ABCX graph'), 2);
    expect([abc!.nodes, abc!.cost], 'ABC path: A, B, C at a cost of 200').toEqual([[A, B, C], 200]);
    expect([abcx1!.nodes, abcx1!.cost], 'ABCX path: X, A, B, C at a cost of 300').toEqual([[X, A, B, C], 300]);
  }, TIMEOUT);
});
