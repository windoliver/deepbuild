import { expect, it } from 'vitest';
import {
  DOC, PACKS, RACK_KIND, REACH, ROUND, board, field, installed, issues, item, naming, packAt, present, run, scenario, show, tempDir, useSuite, writeRack,
} from './helpers.ts';

const suite = useSuite();

it('#2221.d49b2a04 a pack kind\'s rules read a derived item\'s evaluated field (posts.radius) and the recipe\'s output (span): a clean instance raises nothing, one whose expansion breaks posts.radius names the derived item, one whose output breaks names the instance', () => {
  const bin = suite.bin();
  const root = suite.dir();
  const rack = writeRack(tempDir(root, 'packs'));
  const [packs, shown] = run(bin, scenario(tempDir(root, 'evidence'), [
    PACKS,
    present(DOC.a, board('Three rows of posts', [packAt(rack)], [
      item('r1', RACK_KIND, {}, 'a0', [20, 20]),
      item('r2', RACK_KIND, { count: 4 }, 'a1', [20, 120]),
      item('r3', RACK_KIND, { count: 3, gap: 100 }, 'a2', [20, 220]),
    ])),
  ], { packs: [rack] }));
  installed(packs!, rack);
  const all = issues(shown!);
  const listed = show(all.map((i) => i.raw), 4000);

  expect(all.filter((i) => i.code === 'not_run').map((i) => i.raw), `no rule is left unread: ${listed}`).toEqual([]);
  expect(naming(all, 'r1').filter((i) => i.code === ROUND || i.code === REACH).map((i) => i.raw), `r1 at its defaults (radii 2, 4, 6; span 150) breaks no rule: ${listed}`).toEqual([]);

  const round = all.filter((i) => i.code === ROUND);
  expect(round.map((i) => i.ids), `rack.round fails once, on r2's fourth post (radius 8), naming the derived item first and then the instance: ${listed}`).toEqual([['r2.posts.3', 'r2']]);
  expect(round[0]!.path, 'the issue\'s path is the derived item\'s field the rule reads').toBe('items/r2.posts.3/params/radius');
  expect(field(round[0]!, 'item'), 'actual.item is the derived item').toBe('r2.posts.3');
  expect(field(round[0]!, 'rule'), 'actual.rule is the rule\'s code').toBe(ROUND);

  const reach = all.filter((i) => i.code === REACH);
  expect(reach.map((i) => i.ids), `rack.reach fails once, on r3, whose output span is 3 x 140 = 420: ${listed}`).toEqual([['r3']]);
  expect(reach[0]!.path, 'a rule broken with no derived item names the instance\'s params').toBe('items/r3/params');
}, 7_200_000);
