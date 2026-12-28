import { describe, expect, it } from 'vitest';
import { runShow, useTemp, validate, verdict, writeAsset } from '../415/helpers.ts';
import { baseNavEntry } from './base.ts';
import { readNav } from './graph.ts';
import { AC, TIMEOUT, bakeNav, graphBytes, runTool } from './helpers.ts';
import { gridParams, linkParams, stepLevel } from './level.ts';

const temp = useTemp();

const nodesOf = (bytes: Buffer) => readNav(bytes).nodes.map((n) => [n.floor, ...n.cell]);
const linksOf = (bytes: Buffer) => readNav(bytes).links.map((l) => [l.a, l.b, l.cost, l.rise]);

describe(`${AC[4]} the flat floor with one 0.3 m step: nav.graph@1 unchanged without links, nav.graph@2 of the same nodes and walk links with them, and both validators refuse the wrong bytes`, () => {
  it(`${AC[4]} without links the job writes the merge base's nav.graph@1 bytes in both forms, and with links it writes nav.graph@2 whose nodes and links equal nav.graph@1's, every link a walk and every tag 0`, async () => {
    const w = stepLevel();
    const { form: _grid, ...mesh } = gridParams();
    const base = baseNavEntry();
    for (const params of [gridParams(), mesh]) {
      const theirs = await runTool(params, w, undefined, base);
      expect(theirs.refused, 'the merge base\'s navigate tool bakes the step level').toBeNull();
      const ours = await graphBytes(params, w);
      expect(ours.equals(theirs.outputs['graph']!), `the ${params['form'] ?? 'mesh'} form without links is the merge base's bytes`).toBe(true);
    }
    const one = await graphBytes(gridParams(), w);
    const two = await bakeNav(linkParams(), w, 2);
    expect(two.nodes.map((n) => [n.floor, ...n.cell]), 'nav.graph@2\'s nodes are nav.graph@1\'s').toEqual(nodesOf(one));
    expect(two.links.map((l) => [l.a, l.b, l.cost, l.rise]), 'nav.graph@2\'s links are nav.graph@1\'s').toEqual(linksOf(one));
    expect([...new Set(two.links.map((l) => l.kind))], 'every link is a walk').toEqual(['walk']);
    expect([...new Set(two.nodes.map((n) => n.tags))], 'every node\'s tags are 0').toEqual([0]);
  }, TIMEOUT);

  it(`${AC[4]} nav.graph@2's validator refuses its malformed twin, a link kind past gap, naming the offset; and a planted job that writes the link kinds under nav.graph@1's name (links_under_nav1) is refused by nav.graph@1's validator, naming the offset`, async () => {
    const w = stepLevel();
    const two = await bakeNav(linkParams(), w, 2);
    const twin = Buffer.from(two.bytes);
    const kindAt = two.links[0]!.at + 16;
    twin.writeUInt8(9, kindAt);
    const planted = await graphBytes(linkParams(), w, 'links_under_nav1');
    expect(planted.readUInt32LE(4), 'the planted job names its graph nav.graph@1').toBe(1);
    expect(planted.length, 'the planted job writes nav.graph@2\'s bytes').toBe(two.bytes.length);
    const good = writeAsset(temp(), 'step.nav2', two.bytes);
    const bad = writeAsset(temp(), 'step-twin.nav2', twin);
    const under = writeAsset(temp(), 'step-planted.nav1', planted);
    const [ok, refused, plantedRefused] = runShow(temp(), [validate('nav.graph@2', good.path), validate('nav.graph@2', bad.path), validate('nav.graph@1', under.path)]).map(verdict);
    expect([ok!.outcome, ok!.layout], `nav.graph@2's validator admits the job's graph: ${JSON.stringify(ok)}`).toEqual(['admitted', 'nav.graph@2']);
    expect([refused!.outcome, refused!.code, refused!.asset, refused!.offset, refused!.field], 'nav.graph@2 refuses the twin at link 0\'s kind').toEqual(['refused', 'layout_refused', bad.sha, kindAt, 'links[0].kind']);
    expect([plantedRefused!.outcome, plantedRefused!.code, plantedRefused!.asset, plantedRefused!.layout], 'nav.graph@1 refuses the planted job\'s graph').toEqual(['refused', 'layout_refused', under.sha, 'nav.graph@1']);
    const offset = plantedRefused!.offset;
    expect(typeof offset === 'number' && offset >= 0 && offset < planted.length, `the refusal names an offset inside the asset: ${JSON.stringify(plantedRefused)}`).toBe(true);
  }, TIMEOUT);
});
