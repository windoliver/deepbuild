import { describe, expect, it } from 'vitest';
import {
  AC, DENSITY, SIZE, TOOLS, UNWRAP_PARAMS, asks, bakeParams, brief, chained, chartIdOf, chestDocument, chestGlb, failure, keptNothing, lastPos, measure,
  namesChart, namesNumber, plant, plantWrites, proof, runJob, show, spawns, spawnsOf, toolFolder, withWorld, writeInput, type Input, type Line, type World,
} from './helpers.ts';

const BAKE = bakeParams(['normal']);
const ENCODE = { normal: 'uastc' };
const PLANTED = { id: 'test/flip-one', dir: 'tool' };

function chain(w: World, tool: string, params: Line): { unwrap: Input; bake: Input[] } {
  const unwrap = chained('mesh', 'unwrap', tool, params, [{ name: 'mesh', path: writeInput(w, 'chest', chestGlb(), 'glb') }], 'mesh');
  return { unwrap, bake: [{ name: 'document', path: writeInput(w, 'document', JSON.stringify(chestDocument()), 'json') }, unwrap] };
}

describe(`${AC[4]} In the chest's unwrap → bake → encode chain, a stub unwrap that flips one triangle leaves the bake and the encode BLOCKED on it with no bake or encode process, and a runner that feeds the bake the unwrap's last stored output fails naming its hash`, () => {
  it(`${AC[4]} with the flip-one unwrap, the bake and the encode are both BLOCKED with no ask, naming the unwrap job, its chart and the flipped triangle, and the spawn log holds 0 bake and 0 encode processes`, async () => {
    await withWorld(async (w) => {
      const tool = await plant(w, 'unwrap', 'flip-one');
      const wrote = plantWrites(w, tool, { ...UNWRAP_PARAMS, rotate_charts: true, by_material: false }, chestGlb());
      const m = measure(wrote.unwrapped, DENSITY, SIZE);
      expect(m.flipped.length, 'triangles the flip-one unwrap flips').toBe(1);
      const triangle = wrote.unwrapped.faces[m.flipped[0]!]!.local;
      const chart = chartIdOf(wrote.receipt, wrote.unwrapped, m.charts.find((c) => c.faces.includes(m.flipped[0]!))!);

      const before = await lastPos(w);
      const { bake: bakeInputs } = chain(w, tool, UNWRAP_PARAMS);
      const bake = await runJob(w, 'bake', TOOLS.bake, BAKE, bakeInputs);
      const encode = await runJob(w, 'texture.encode', TOOLS['texture.encode'], ENCODE, [chained('normal', 'bake', TOOLS.bake, BAKE, bakeInputs, 'normal')]);
      const started = await spawns(w, before);
      const raised = await asks(w, before);
      const counts = { unwrap: spawnsOf(started, PLANTED).length, bake: spawnsOf(started, await toolFolder('bake')).length, encode: spawnsOf(started, await toolFolder('texture.encode')).length };
      proof('ac4-blocked.json', { chart, triangle, bake: bake.outcome.value, encode: encode.outcome.value, spawns: counts, asks: raised.map((a) => a.text) });

      for (const r of [bake, encode]) {
        const v = r.outcome.value;
        expect({ status: r.status, ask: v.ask }, brief(r)).toEqual({ status: 'BLOCKED', ask: undefined });
        expect({ kind: v.on?.kind, tool: v.on?.tool, status: v.on?.status, check: v.on?.check }, brief(r)).toEqual({ kind: 'unwrap', tool, status: 'failed', check: 'unwrap.charts' });
        const cause = String(v.cause ?? '');
        expect(cause, brief(r)).toContain('unwrap');
        expect(cause, brief(r)).toContain(tool);
        expect(namesChart(cause, chart), `chart ${show(chart)}; cause ${cause}`).toBe(true);
        expect(namesNumber(cause, triangle), `triangle ${triangle}; cause ${cause}`).toBe(true);
      }
      expect(encode.outcome.value.on, 'the encode names the same first failed job as the bake').toEqual(bake.outcome.value.on);
      expect(raised.map((a) => a.text), 'asks raised by the chain').toEqual([]);
      expect(counts.unwrap, 'the flip-one unwrap processes').toBeGreaterThan(0);
      expect({ bake: counts.bake, encode: counts.encode }).toEqual({ bake: 0, encode: 0 });
    });
  }, 1_800_000);

  it(`${AC[4]} a hub planted with job-chain-last-output feeds the bake the flip-one unwrap's earlier stored mesh, runs the bake, and the bake fails job.chain naming the mesh input and that output's hash, keeping nothing`, async () => {
    await withWorld(async (w) => {
      const tool = await plant(w, 'unwrap', 'flip-one');
      const earlier = await runJob(w, 'unwrap', tool, { ...UNWRAP_PARAMS, rotate_charts: false }, [{ name: 'mesh', path: writeInput(w, 'chest', chestGlb(), 'glb') }]);
      expect(earlier.status, brief(earlier)).toBe('done');
      const kept = earlier.outputs.mesh!;

      const before = await lastPos(w);
      const bake = await runJob(w, 'bake', TOOLS.bake, BAKE, chain(w, tool, UNWRAP_PARAMS).bake);
      const bakes = spawnsOf(await spawns(w, before), await toolFolder('bake')).length;
      proof('ac4-planted-last-output.json', { earlier: earlier.outputs, bake: bake.outcome.value, bakes });
      const { check, reason } = failure(bake);
      expect(check, brief(bake)).toBe('job.chain');
      expect(reason).toContain('mesh');
      expect(reason).toContain(kept);
      expect(bakes, 'bake processes the planted runner started').toBeGreaterThan(0);
      expect(await keptNothing(w, bake)).toEqual([]);
    }, 'job-chain-last-output');
  }, 1_800_000);
});
