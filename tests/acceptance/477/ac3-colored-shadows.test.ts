import { describe, it } from 'vitest';
import { COLORED, type V3 } from '../448/helpers.ts';
import { TIMEOUT, expectLight, failsNaming, look, none, requireMetal, useDir, useGpu, view3d } from '../476/helpers.ts';
import { PANES, panesDoc } from './fixtures.ts';
import { AC, linearAt, luxAt, luxWithin, runRays, type Planted } from './helpers.ts';

const gpu = useGpu();
const dir = useDir();
const under = (...tints: V3[]): V3 => [0, 1, 2].map((c) => tints.reduce((e, t) => e * t[c]!, COLORED.sunLux)) as V3;

function paneFailures(planted?: Planted): string[] {
  const out = dir(); const orders = ['a_first', 'b_first'] as const;
  const replies = runRays(gpu(), out, orders.map((o) =>
    view3d(out, o, panesDoc(o), COLORED.size, { look: look(), class: 'render_back', frames: 1, capture: [0], targets: ['linear'] })), planted);
  return orders.flatMap((order, k) => {
    expectLight(replies[k]!, 'rays', `the panes, ${order}`);
    const img = linearAt(out, replies[k]!, COLORED.size, `the panes, ${order}`);
    const at = (p: V3): V3 => luxAt(img, COLORED.low, p, 1);
    return [
      ...luxWithin(at(PANES.underA), under(PANES.a), 0.01, `${order}: the floor under one pane at (${PANES.underA.join(', ')})`),
      ...luxWithin(at(PANES.underBoth), under(PANES.a, PANES.b), 0.01, `${order}: the floor under both panes at (${PANES.underBoth.join(', ')})`),
    ];
  });
}

describe(`${AC[3]} colored shadows traced through one pane and two`, () => {
  it(`${AC[3]} the floor under one pane reads (8,000, 4,000, 6,000) lx and under both (4,800, 3,200, 2,400) lx within 1% in either hit order`, () => {
    requireMetal();
    none(paneFailures(), 'the traced colored shadows');
  }, TIMEOUT);

  it(`${AC[3]} the planted candidate test that commits a colored hit as opaque leaves the floor dark and fails, naming the point`, () => {
    requireMetal();
    const failures = paneFailures('candidate_commits_colored');
    failsNaming(failures, [`under one pane at (${PANES.underA.join(', ')}) reads (0, 0, 0) lx`, `under both panes at (${PANES.underBoth.join(', ')}) reads (0, 0, 0) lx`], 'candidate_commits_colored');
  }, TIMEOUT);

  it(`${AC[3]} the planted candidate test that keeps only the first colored hit gives the floor under both panes one pane's tint and fails, naming the point`, () => {
    requireMetal();
    failsNaming(paneFailures('candidate_keeps_first_colored'), [`under both panes at (${PANES.underBoth.join(', ')})`], 'candidate_keeps_first_colored');
  }, TIMEOUT);
});
