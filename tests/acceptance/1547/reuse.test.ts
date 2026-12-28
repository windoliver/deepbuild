import { describe, expect, it } from 'vitest';
import {
  AC, NOT_PASSING, SLOW, cleanRebuildOf, failureNaming, failuresIn, kit, moduleOf, reuseRuleBroken, reusedNodes, useFolder, useShow,
} from './helpers.ts';

const show = useShow();
const evidence = useFolder();
const MODULES = ['marks2d', 'scene3d'];
const CALL = { modules: MODULES, parts: ['clean_rebuild'], sequences: 8 };

describe(`${AC[3]} each sequence reports what it reused, and a run that reused nothing never reads PASS`, () => {
  it(`${AC[3]} unplanted, marks2d and scene3d pass with nodes reused in each sequence; a live session that reruns every node (runs_every_node) reads FAIL or INCONCLUSIVE for each, a nothing_reused failure naming it`, () => {
    const clean = kit(show(), evidence(), CALL);
    for (const name of MODULES) {
      const m = moduleOf(clean, name);
      const p = cleanRebuildOf(m);
      expect(p.verdict, `${name} passes unplanted: ${JSON.stringify(failuresIn(m)).slice(0, 1500)}`).toBe('PASS');
      expect(reusedNodes(p.stats['reused'], `${name}: clean_rebuild stats`), `${name}'s sequences reused nodes`).toBeGreaterThan(0);
      p.cases.forEach((c, i) => reusedNodes(c['reused'], `${name}: clean_rebuild cases[${i}]`));
      expect(reuseRuleBroken(m)).toEqual([]);
    }
    const planted = kit(show(), evidence(), CALL, 'runs_every_node');
    for (const name of MODULES) {
      const m = moduleOf(planted, name);
      const p = cleanRebuildOf(m);
      expect(NOT_PASSING, `${name}'s clean_rebuild under runs_every_node reads ${p.verdict}`).toContain(p.verdict);
      expect(NOT_PASSING, `${name} under runs_every_node reads ${m.verdict}`).toContain(m.verdict);
      expect(reusedNodes(p.stats['reused'], `${name}: clean_rebuild stats`), `${name} reused no node when every node reran`).toBe(0);
      failureNaming(failuresIn(m), 'nothing_reused', { module: name }, [], `${name} under runs_every_node`);
    }
  }, SLOW);

  it(`${AC[3]} over every module of the build, a module whose sequences reuse no node reads FAIL or INCONCLUSIVE with a nothing_reused failure naming itself, and none that reused one is named`, () => {
    const r = kit(show(), evidence(), { parts: ['clean_rebuild'], sequences: 2 });
    const ran = r.modules.filter((m) => m.parts.some((p) => p.part === 'clean_rebuild'));
    expect(ran.map((m) => m.module), 'the kit ran clean_rebuild over marks2d, scene3d and the build\'s other modules').toEqual(expect.arrayContaining(MODULES));
    const broken = ran.flatMap(reuseRuleBroken);
    expect(broken, broken.join('\n')).toEqual([]);
  }, SLOW);
});
