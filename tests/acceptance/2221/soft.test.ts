import { expect, it } from 'vitest';
import {
  DIAL_KIND, DOC, PACKS, board, installed, issues, item, naming, outcome, packAt, present, run, scenario, show, tempDir, useSuite, writeDial,
} from './helpers.ts';

const suite = useSuite();

it('#2221.170a6ca2 dial.knob@1\'s turn (hard 0..100, soft 10..80) raises one soft_range warning naming the param at 90 and at 5, nothing at 50, and out_of_range alone at 120', () => {
  const root = suite.dir();
  const dial = writeDial(tempDir(root, 'packs'));
  const [packs, inside, outside] = run(suite.bin(), scenario(tempDir(root, 'evidence'), [
    PACKS,
    present(DOC.a, board('Three knobs', [packAt(dial)], [
      item('k1', DIAL_KIND, { turn: 50 }, 'a0', [20, 20]),
      item('k2', DIAL_KIND, { turn: 90 }, 'a1', [20, 80]),
      item('k3', DIAL_KIND, { turn: 5 }, 'a2', [20, 140]),
    ])),
    present(DOC.b, board('A knob past its hard range', [packAt(dial)], [
      item('k4', DIAL_KIND, { turn: 120 }, 'a0', [20, 20]),
    ])),
  ], { packs: [dial] }));
  installed(packs!, dial);

  const all = issues(inside!);
  const listed = show(all.map((i) => i.raw), 4000);
  expect(naming(all, 'k1').map((i) => i.raw), `k1 at 50, inside its soft range, raises nothing: ${listed}`).toEqual([]);
  for (const [id, value] of [['k2', 90], ['k3', 5]] as const) {
    const mine = naming(all, id);
    expect(mine.map((i) => i.code), `${id} at ${value}, inside its hard range and outside its soft one, raises one soft_range and nothing more: ${listed}`).toEqual(['soft_range']);
    expect(mine[0]!.severity, 'soft_range is a warning').toBe('warning');
    expect(mine[0]!.path, 'soft_range names the param').toBe(`items/${id}/params/turn`);
    expect(mine[0]!.actual, 'its actual is the value').toBe(value);
  }
  expect(outcome(inside!), `the document with soft_range warnings still checks: ${listed}`).toBe('presented');

  const past = naming(issues(outside!), 'k4');
  const pastListed = show(past.map((i) => i.raw), 4000);
  expect(past.some((i) => i.code === 'out_of_range' && i.path === 'items/k4/params/turn'), `k4 at 120 is out_of_range at its param: ${pastListed}`).toBe(true);
  expect(past.filter((i) => i.code === 'soft_range').map((i) => i.raw), `k4 past its hard range raises no soft_range beside out_of_range: ${pastListed}`).toEqual([]);
}, 7_200_000);
