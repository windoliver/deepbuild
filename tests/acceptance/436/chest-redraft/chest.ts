import { chestDocument, chestGlb } from '../../1914/fixtures.ts';
import * as hub from '../../1916/helpers.ts';
import { putEvidence } from '../../1938/helpers.ts';
import { CAMERA, exportReplies, receiptOf, sceneOf } from '../../434/export/helpers.ts';
import { expect } from 'vitest';
import { LICENSE, outputsFor, tempDir, type JsonObject, type Profile } from './helpers.ts';

export const LODS = [1600, 500];

export interface Job { kind: string; tool: string; params: JsonObject; outputs: Record<string, string> }
export interface Chain { jobs: Job[]; files: Record<string, Buffer> }

async function done(w: hub.World, kind: string, tool: string, params: JsonObject, inputs: hub.Input[], chain: Chain): Promise<hub.JobRun> {
  const run = await hub.runJob(w, kind, tool, params, inputs);
  expect(run.status, `the chest's ${kind} job is done: ${hub.brief(run)}`).toBe('done');
  chain.jobs.push({ kind, tool, params, outputs: run.outputs });
  for (const name of Object.keys(run.outputs)) chain.files[run.outputs[name]!] = hub.stored(w, run, name);
  return run;
}

export async function chestChain(): Promise<Chain> {
  const chain: Chain = { jobs: [], files: {} };
  const w = await hub.worldWith('chest-436', [hub.UNWRAP, hub.BAKE, hub.ENGINE, hub.ASSET_TOOLS]);
  const glb = hub.writeInput(w, 'chest.glb', chestGlb());
  const doc = hub.writeInput(w, 'chest-document.json', Buffer.from(JSON.stringify(chestDocument())));
  const byHash = (name: string, sha: string | undefined): hub.Input => ({ name, sha256: sha ?? '' });
  const unwrap = await done(w, 'unwrap', 'xatlas@1.1.0', { uv: 'uv1', texel_density: 256, resolution: 1024, padding: 32 }, [{ name: 'mesh', path: glb.path }], chain);
  const bake = await done(w, 'bake', 'deep-bake@1.0.0', { from: 'document', mode: 'atlas', maps: ['base_color', 'normal', 'metallic', 'roughness', 'emission'], size: 1024, uv: 'uv1', padding: 16 },
    [{ name: 'document', path: doc.path }, byHash('mesh', unwrap.outputs['mesh'])], chain);
  const pack = await done(w, 'pack', 'deep-pack@1.0.0', { orm: { r: 1, g: 'roughness', b: 'metallic' } }, [byHash('roughness', bake.outputs['roughness']), byHash('metallic', bake.outputs['metallic'])], chain);
  await done(w, 'texture.encode', 'ktx@4.4.2', {}, [byHash('base_color', bake.outputs['base_color']), byHash('emission', bake.outputs['emission']), byHash('normal', bake.outputs['normal']), byHash('orm', pack.outputs['orm'])], chain);
  const tangents = await done(w, 'tangents', 'mikktspace@1.0.1', { uv: 'uv1' }, [byHash('mesh', unwrap.outputs['mesh'])], chain);
  await done(w, 'simplify', 'meshoptimizer@1.3.1', { levels: LODS.map((max_triangles) => ({ ratio: 1, max_triangles })) }, [byHash('mesh', tangents.outputs['mesh'])], chain);
  return chain;
}

export const jobNamed = (chain: Chain, kind: string): Job => {
  const job = chain.jobs.find((j) => j.kind === kind);
  expect(job, `the chain ran ${kind}`).toBeDefined();
  return job!;
};

const looksOf = (doc: JsonObject): Record<string, JsonObject> =>
  Object.fromEntries(Object.entries(doc['items'] as Record<string, JsonObject>).map(([key, { kind, params }]) => [key, { kind, params } as JsonObject]));

export function chestScene(meshSha: string): JsonObject {
  return sceneOf('chest-436', {
    cam: CAMERA,
    ...looksOf(chestDocument()),
    chest: { kind: 'mesh.asset@1', params: { sha256: meshSha, node: { scene: 0 } }, at: { pos: [0, 0, 0] }, material: 'wood' },
  }, {
    assets: { chest_mesh: { sha256: meshSha, kind: 'mesh', license: LICENSE } },
    transport: { span: '1s', frame_rate: [60, 1] },
    worlds: {
      chest_world: {
        kind: 'physics.world@1', dimensions: 3, step_rate: 120, substeps: 4, gravity: [0, -9.81, 0], seed: 436, mode: 'dynamic',
        capacity: { bodies: 2, shapes: 2, joints: 0, contacts: 8, particles: 0 }, backend: { name: 'rapier3d', version: '=0.36.1' }, checkpoint: { every: 60 },
        shapes: { chest_box: { kind: 'box', half: [0.55, 0.375, 0.3] } },
        bodies: { chest_body: { kind: 'static', shapes: [{ shape: 'chest_box' }], pose: { pos: [0.5, 0.375, 0.25] } } },
      },
    },
  });
}

export interface Exported { dir: string; evidence: string; receipt: JsonObject; chain: Chain }
export function exportChest(bin: string, chain: Chain, profiles: Profile[]): Exported {
  const dir = tempDir();
  const evidence = tempDir();
  for (const bytes of Object.values(chain.files)) putEvidence(evidence, bytes);
  const mesh = jobNamed(chain, 'tangents').outputs['mesh']!;
  const gltf: JsonObject = {
    keep: { ids: 'extras' },
    lods: { from: 'jobs', levels: LODS.map((triangles) => ({ triangles })) },
    textures: { maps: ['base_color', 'normal', 'metallic', 'roughness', 'emission'], uv: 'uv1', mode: 'atlas' },
    collision: { from: 'chest_world', body: 'chest_body' },
    jobs: Object.fromEntries(chain.jobs.map((j) => [j.kind, { kind: j.kind, tool: j.tool, params: j.params, outputs: j.outputs }])),
    outputs: outputsFor(dir, profiles),
  };
  const [reply] = exportReplies(bin, evidence, chestScene(mesh), [{ out: `${dir}/chest.glb`, gltf }]);
  return { dir, evidence, receipt: receiptOf(reply!, 'the chest exported for every shipped profile'), chain };
}
