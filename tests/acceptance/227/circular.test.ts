import { describe, expect, it } from 'vitest';
import { AC, NETWORK, NETWORK_AT, SEED, SIX, TIMEOUT, circleProblems, docId, evalAt, film, graphItem, none, placed, present, presented, run, scenario, stableIds, useFolders, useShow } from './helpers.ts';

const show = useShow();
const folder = useFolders();
const DOC = docId(1);
const SPACING_NODE = 40;

describe(`${AC[1]} the circular layout`, () => {
  it(`${AC[1]} a circular layout of 6 nodes puts node k, in stable-ID order, at 60k° about the layout's centre, turned from +x towards +y, every node at the same radius, within 1e-9`, () => {
    const ring = film('Six on a ring', [graphItem('g', SIX, { algo: 'circular', seed: SEED, spacing: { node: SPACING_NODE } })], { packs: [NETWORK_AT] });
    const [shown, frame] = run(show(), scenario(folder(), [present(DOC, ring), evalAt(DOC, 0, ['g'])], { packs: [NETWORK] }));
    presented(shown!, 'the six-node graph laid out circular');
    const places = placed(frame!, 'g', SIX, 'the six-node graph laid out circular');
    expect(stableIds(SIX), 'the fixture lists its nodes out of stable-ID order').not.toEqual(SIX.nodes.map((n) => n.id));
    none(circleProblems(places, SIX, SPACING_NODE), 'node k of 6 stands at 60k° on one circle about the layout\'s centre');
  }, TIMEOUT);
});
