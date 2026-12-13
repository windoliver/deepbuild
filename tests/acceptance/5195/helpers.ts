import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect } from 'vitest';
import { chestGlb } from '../1914/fixtures.ts';
import * as h from '../1916/helpers.ts';
import { readGlb, type Glb } from './meshes.ts';

export * from './meshes.ts';
export { brief, runJob, stored, writeInput, type JobRun, type World } from '../1916/helpers.ts';

export const AC = { 1: 'AC1 #5195.256fc70d', 2: 'AC2 #5195.aafe6f16' } as const;
export const COMPRESS = 'gltfpack@1.3.0';
export const CHEST_ATTRIBUTES = ['NORMAL', 'TANGENT', 'TEXCOORD_0', 'TEXCOORD_1'];
const HERE = fileURLToPath(new URL('./', import.meta.url));

export async function done(w: h.World, kind: string, tool: string, params: h.Line, inputs: h.Input[]): Promise<h.JobRun> {
  const r = await h.runJob(w, kind, tool, params, inputs);
  expect(r.status, h.brief(r)).toBe('done');
  return r;
}

export interface Chest { w: h.World; sha: string; bytes: Buffer; glb: Glb }
export async function chestTangents(name: string): Promise<Chest> {
  const w = await h.worldWith(name, [h.UNWRAP, h.ENGINE]);
  const chest = h.writeInput(w, 'chest.glb', chestGlb());
  const unwrap = await done(w, 'unwrap', 'xatlas@1.0.0', { uv: 'uv1', texel_density: 256, resolution: 1024, padding: 32 }, [{ name: 'mesh', path: chest.path }]);
  const tangents = await done(w, 'tangents', 'mikktspace@1.0.0', { uv: 'uv1' }, [{ name: 'mesh', sha256: unwrap.outputs.mesh! }]);
  const bytes = h.stored(w, tangents, 'mesh');
  return { w, sha: tangents.outputs.mesh!, bytes, glb: readGlb(bytes) };
}

export async function compressed(c: Chest, params: h.Line, input: h.Input = { name: 'mesh', sha256: c.sha }): Promise<Glb> {
  const r = await done(c.w, 'compress', COMPRESS, params, [input]);
  return readGlb(h.stored(c.w, r, 'mesh'));
}

export function withFirstUv1OneUlpUp(glb: Buffer): Buffer {
  const { json } = readGlb(glb);
  const binAt = 20 + glb.readUInt32LE(12) + 8;
  const a = json.accessors[json.meshes[0].primitives[0].attributes.TEXCOORD_1];
  const at = binAt + (json.bufferViews[a.bufferView].byteOffset ?? 0) + (a.byteOffset ?? 0);
  const out = Buffer.from(glb);
  out.writeUInt32LE(out.readUInt32LE(at) + 1, at);
  return out;
}

export type Plant = 'drops-uv1' | 'keeps-all';
export async function plantCompress(w: h.World, plant: Plant): Promise<string> {
  const right = (await h.registeredTools(h.ENGINE)).find((t) => t.kind === 'compress' && t.descriptor.tool === COMPRESS);
  if (!right) return expect.fail(`packages/jobs/engine registers no ${COMPRESS} for compress`);
  const run = right.descriptor.run as { dir: string; entry: string };
  const tool = `${plant}@1.0.0`;
  const dir = join(w.tmp, `plant-${plant}`);
  await h.writePlugin(
    dir,
    { id: `test/${plant}`, version: '1.0.0', job_tools: [{ kind: 'compress', tool }] },
    [{ kind: 'compress', descriptor: { ...right.descriptor, tool, run: { ...run, entry: 'deep-5195-plant.mjs' } } }],
    { [join(run.dir, 'deep-5195-plant.mjs')]: readFileSync(join(HERE, 'plant', 'wrap.mjs.fixture')), [join(run.dir, 'deep-5195-plan.json')]: `${JSON.stringify({ entry: run.entry, plant })}\n` },
    { [run.dir]: join(h.ENGINE, run.dir) },
  );
  const ran = await h.install(w, dir);
  expect(ran.code, `deep install of the planted ${tool}: ${h.shown(ran)}`).toBe(0);
  expect(await h.toolsOf(w, 'compress'), `deep_job lists the planted ${tool} for compress`).toContain(tool);
  return tool;
}
