import { describe, expect, it } from 'vitest';
import { FRACTURE_PARAMS, REMESH_CUBE, castleWall, chartedCube, slitCutter } from './castle.ts';
import { glb } from './fixtures/planted/mesh.mjs';
import { AC, TIMEOUT, brief, hubOf, mustBeDone, outputsOf, proof, receiptOf, runJob, sha256, statusOf, stored, writeInput, type Hub, type Input, type Line } from './helpers.ts';

interface Case { kind: string; params: Line; inputs: (hub: Hub) => Input[]; outputs: string[] }
const CASES: Case[] = [
  {
    kind: 'boolean', outputs: ['mesh'],
    params: { base: sha256(glb([castleWall()])), ops: [{ op: 'difference', with: sha256(glb([slitCutter()])) }] },
    inputs: (hub) => [{ name: 'base', path: writeInput(hub, 'wall.glb', glb([castleWall()])).path }, { name: 'with', path: writeInput(hub, 'slits.glb', glb([slitCutter()])).path }],
  },
  { kind: 'remesh', outputs: ['mesh'], params: REMESH_CUBE, inputs: (hub) => [{ name: 'mesh', path: writeInput(hub, 'cube.glb', glb([chartedCube('cube')])).path }] },
  { kind: 'fracture', outputs: ['pieces', 'fracture', 'source'], params: FRACTURE_PARAMS, inputs: (hub) => [{ name: 'mesh', path: writeInput(hub, 'wall.glb', glb([castleWall()])).path }] },
];

describe(`${AC[2]} a rerun with the same tool, params and input hashes is a cache hit with byte-identical outputs`, () => {
  it(`${AC[2]} a boolean, a remesh and a fracture each run twice: the second is a hit that starts no process and names the same outputs, whose stored bytes hash to them`, async () => {
    const hub = await hubOf(CASES.map((c) => c.kind));
    const seen: Line[] = [];
    for (const c of CASES) {
      const inputs = c.inputs(hub);
      const once = await runJob(hub, c.kind, c.params, inputs);
      const d = await mustBeDone(hub, once, `the first ${c.kind} run`, c.outputs);
      expect(receiptOf(once.outcome).cache, `the first ${c.kind} run computes: ${brief(once)}`).toBe('miss');
      const again = await runJob(hub, c.kind, c.params, inputs);
      seen.push({ kind: c.kind, first: once.outcome.value, rerun: again.outcome.value, rerun_started: again.started });
      expect({ status: statusOf(again.outcome), cache: receiptOf(again.outcome).cache, outputs: outputsOf(again.outcome), started: again.started }, `the identical ${c.kind} rerun: ${brief(again)}`)
        .toEqual({ status: 'done', cache: 'hit', outputs: d.outputs, started: 0 });
      for (const [name, sha] of Object.entries(outputsOf(again.outcome))) {
        const bytes = stored(hub, sha);
        expect(bytes !== null && sha256(bytes) === sha, `the ${c.kind} rerun's output ${name} is held under ${sha} with bytes that hash to it`).toBe(true);
      }
    }
    proof('ac2-reruns.json', seen);
  }, TIMEOUT);
});
