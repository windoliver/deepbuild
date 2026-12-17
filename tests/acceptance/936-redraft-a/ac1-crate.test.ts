import { describe, expect, it } from 'vitest';
import { CRATE_TRIANGLES, denseCrate } from './fixtures.ts';
import {
  AC, TIMEOUT, TOOLS, assetOf, brief, finding, input, lodNode, namesNear, reading, runGame, setOf, show, trianglesUnder, withWorld, type Json, type Recipe,
} from './helpers.ts';

const BUDGET = [2000, 800, 200];
const GENERATION = ['mesh', 'texture', 'rig', 'animate', 'drawing'];
const CRATE: Recipe = { class: 'prop', prompt: 'a wooden shipping crate with plank sides', height: 1.04, budget: 'small_prop' };
const jobIn = (chain: Json[], kind: string, tool: string, under: string): Json | undefined =>
  chain.find((c) => c.kind === kind && c.tool === tool && String(c.input).split('/')[0] === under);

describe(`${AC[1]} a small_prop crate from a 48,000-triangle fixture mesh given by hash comes out within its class budget, its LOD errors rising strictly and physics.agree passing; a recipe that skips the remesh fails naming LOD 0 and its budget`, () => {
  it(`${AC[1]} the crate expands to remesh, unwrap and simplify jobs by hash and its set holds three LODs within 2,000, 800 and 200 triangles, a texture within 1,024 px, strictly rising errors and 20,480 agreeing rays`, async () => {
    const crate = denseCrate();
    expect(crate.triangles, 'the fixture crate').toBe(CRATE_TRIANGLES);
    await withWorld(async (w) => {
      const r = await runGame(w, CRATE, [input(w, 'mesh', crate.mesh)]);
      expect(r.status, brief(r)).toBe('done');
      const rc = r.receipt;
      const triangles = BUDGET.map((_, i) => reading(rc, `lod${i}_triangles`));
      const errors = BUDGET.map((_, i) => reading(rc, `lod${i}_error`));
      expect({ lods: reading(rc, 'lods'), agree_rays: reading(rc, 'agree_rays') }, show(rc)).toEqual({ lods: 3, agree_rays: 20_480 });
      expect(reading(rc, 'texture_px'), show(rc)).toBeLessThanOrEqual(1024);
      triangles.forEach((t, i) => {
        expect(t, `lod${i}_triangles: ${show(rc)}`).toBeGreaterThan(0);
        expect(t, `lod${i}_triangles: ${show(rc)}`).toBeLessThanOrEqual(BUDGET[i]!);
      });
      expect(errors[0]! < errors[1]! && errors[1]! < errors[2]!, `LOD errors ${show(errors)} rise strictly`).toBe(true);

      const g = assetOf(w, r);
      expect(g.json.nodes[0]?.mesh, 'node 0 of the asset holds no mesh').toBeUndefined();
      expect([trianglesUnder(g, 0), trianglesUnder(g, lodNode(g, 1)), trianglesUnder(g, lodNode(g, 2))], 'the delivered LODs\' triangles').toEqual(triangles);
      const set = setOf(w, r);
      expect({ budget: set.budget?.triangles, lods: (set.lods as Json[]).map((l) => l.triangles) }, show(set)).toEqual({ budget: BUDGET, lods: triangles });

      const chain = (rc.chain ?? []) as Json[];
      const jobs = [jobIn(chain, 'remesh', TOOLS.remesh, 'lod0'), jobIn(chain, 'unwrap', TOOLS.unwrap, 'lod0'), jobIn(chain, 'simplify', TOOLS.simplify, 'lods')];
      for (const j of jobs) {
        expect(j, `the receipt's chain: ${show(chain, 3000)}`).toBeDefined();
        expect(/^[0-9a-f]{64}$/.test(String(j!.sha256)) && String(j!.key ?? '') !== '', show(j)).toBe(true);
      }
      expect(chain.filter((c) => GENERATION.includes(String(c.kind))), 'generation jobs the recipe ran in place of the fixture given by hash').toEqual([]);
    });
  }, TIMEOUT);

  it(`${AC[1]} with the plan planted to skip the remesh, LOD 0 keeps 48,000 triangles and the recipe fails budget.triangles, naming LOD 0, 48,000 and its 2,000 budget`, async () => {
    await withWorld(async (w) => {
      const r = await runGame(w, CRATE, [input(w, 'mesh', denseCrate().mesh)]);
      expect({ status: r.status, check: r.value.check }, brief(r)).toEqual({ status: 'failed', check: 'asset.game' });
      expect(reading(r.receipt, 'lod0_triangles'), show(r.receipt)).toBe(CRATE_TRIANGLES);
      const f = finding(r.reason, 'budget.triangles');
      expect(f, `the reason has a budget.triangles finding: ${r.reason}`).not.toBe('');
      expect(/\blod\s*0(?!\d)/i.test(f), `it names LOD 0: ${f}`).toBe(true);
      expect(namesNear(f, CRATE_TRIANGLES, 0) && namesNear(f, 2000, 0), `it names 48,000 and the 2,000 budget: ${f}`).toBe(true);
    }, 'game-skips-remesh');
  }, TIMEOUT);
});
