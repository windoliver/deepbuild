import { describe, expect, it } from 'vitest';
import { readNav } from '../271/graph.ts';
import { baseNavEntry } from './base.ts';
import { AC, TIMEOUT, bakeNav, outputsOf, runTool } from './helpers.ts';
import { THIRTY_THIRD, gridParams, patchLevel, patchParams, tooManyTags } from './level.ts';

describe(`${AC[3]} tags are capped at 32, tags alone write nav.graph@2 of walk links, and a job with neither keeps nav.graph@1's bytes`, () => {
  it(`${AC[3]} a job declaring 33 tags is refused, naming the 33rd`, async () => {
    const a = await runTool(patchParams({ tags: tooManyTags() }), patchLevel());
    expect(a.refused, 'the job refuses 33 tags').not.toBeNull();
    expect(a.refused, 'the refusal names the 33rd tag').toContain(THIRTY_THIRD);
  }, TIMEOUT);

  it(`${AC[3]} with tags and no links the job writes nav.graph@2 of nav.graph@1's nodes and links, every link a walk; with neither it writes the merge base's nav.graph@1 bytes in both forms`, async () => {
    const w = patchLevel();
    const { form: _grid, ...mesh } = gridParams();
    const base = baseNavEntry();
    for (const params of [gridParams(), mesh]) {
      const theirs = await runTool(params, w, undefined, base);
      expect(theirs.refused, 'the merge base\'s navigate tool bakes the patch level').toBeNull();
      const ours = (await outputsOf(params, w))['graph']!;
      expect(ours.equals(theirs.outputs['graph']!), `the ${String(params['form'] ?? 'mesh')} form with neither tags nor links is the merge base's bytes`).toBe(true);
    }
    const one = readNav((await outputsOf(gridParams(), w))['graph']!);
    const two = await bakeNav(patchParams(), w, 2);
    expect(two.nodes.map((n) => [n.floor, ...n.cell]), 'nav.graph@2\'s nodes are nav.graph@1\'s').toEqual(one.nodes.map((n) => [n.floor, ...n.cell]));
    expect(two.links.map((l) => [l.a, l.b, l.cost, l.rise]), 'nav.graph@2\'s links are nav.graph@1\'s').toEqual(one.links.map((l) => [l.a, l.b, l.cost, l.rise]));
    expect([...new Set(two.links.map((l) => l.kind))], 'every link is a walk').toEqual(['walk']);
  }, TIMEOUT);
});
