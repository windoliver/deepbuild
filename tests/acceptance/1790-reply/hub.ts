import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect } from 'vitest';
import { packageDigest } from '../../../packages/extension-host/src/index.ts';
import { obj, show, str, type JsonObject, type JsonValue } from '../138/helpers.ts';
import { events, t26, type World } from '../1721/helpers.ts';
import { ASSET_IDS, closureScene, meshOfOneMib, put } from '../1790/fixture.ts';
import { OTHER_SOURCE_SEED, withHashReplaced } from '../1790-stale/fixture.ts';
import { deepShow } from '../806/helpers.ts';

export { useWorld } from '../1721/helpers.ts';

const PACKAGE = fileURLToPath(new URL('./fixtures/stub-mesh/', import.meta.url));
const TOOL_FOLDER = 'stub-mesh-tool';
const KIND = 'test.stub_mesh';
const TOOL = 'stub-mesh@1.0.0';
const WAIT_MS = 300_000;
const SCENE_STRETCH = 2;
const SOURCE_SEEDS = { first: 30, other: 31 } as const;
const LICENSE: JsonObject = {
  id: 'CC0-1.0', terms: 'https://creativecommons.org/publicdomain/zero/1.0/legalcode', shareable: true, credit: 'Made by the acceptance suite of issue 1790',
};

const CHAIN_SOURCE = 'chain_source';
const CHAIN_IN_RECORD_ORDER = ['hull_mesh', 'trim_mesh', 'plate_mesh'] as const;
export const CHAIN_IN_RUN_ORDER = ['plate_mesh', 'hull_mesh', 'trim_mesh'] as const;
export type ChainOutput = typeof CHAIN_IN_RUN_ORDER[number];
const CHAIN_STRETCH: Record<ChainOutput, number> = { plate_mesh: 1.5, hull_mesh: 1.25, trim_mesh: 0.75 };

export interface Made { sha256: string; made_by: JsonObject }
export type ChainMade = Record<ChainOutput, Made>;

export const evidenceOf = (world: World): string => join(t26.rootOf(world.home), 'evidence');

export const chainSourcesIn = (store: string): { first: string; other: string } =>
  ({ first: put(store, meshOfOneMib(SOURCE_SEEDS.first)), other: put(store, meshOfOneMib(SOURCE_SEEDS.other)) });

export async function installStubMesh(world: World): Promise<void> {
  const folder = join(dirname(world.home), 'stub-mesh');
  mkdirSync(join(folder, TOOL_FOLDER), { recursive: true });
  for (const file of ['index.ts', join(TOOL_FOLDER, 'run.mjs')]) writeFileSync(join(folder, file), readFileSync(join(PACKAGE, `${file}.fixture`)));
  const manifest = obj(JSON.parse(readFileSync(join(PACKAGE, 'deepbuild.json'), 'utf8')) as JsonValue, 'the stub package\'s manifest');
  const write = (): void => writeFileSync(join(folder, 'deepbuild.json'), `${JSON.stringify(manifest, null, 2)}\n`);
  write();
  manifest['digest'] = packageDigest(folder);
  write();
  const ran = await t26.run(process.execPath, [t26.CLI, 'install', folder], { env: t26.childEnv(world.home), timeoutMs: WAIT_MS });
  expect(ran.code, `deep install loads the stub job's package: ${ran.stdout.slice(-1500)} ${ran.stderr.slice(-1500)}`).toBe(0);
}

async function runStub(world: World, input: string, stretch: number): Promise<Made> {
  const args = { op: 'run', kind: KIND, tool: TOOL, params: JSON.stringify({ stretch }), inputs: [{ name: 'mesh', sha256: input }] };
  const { value, reply } = await t26.callTool(world.sessions[0]!.stand, 'deep_job', args, WAIT_MS);
  expect(value?.status, `deep_job runs the stub job on ${input.slice(0, 12)}: ${show(reply, 2000)}`).toBe('done');
  const mesh = obj(value.outputs?.mesh as JsonValue | undefined, 'the stub job\'s mesh');
  return { sha256: str(mesh['sha256'], 'the mesh: sha256'), made_by: obj(mesh['made_by'], 'the mesh: made_by') };
}

export const runChainJob = (world: World, output: ChainOutput, input: string): Promise<Made> => runStub(world, input, CHAIN_STRETCH[output]);

export async function runChain(world: World, source: string): Promise<ChainMade> {
  const plate_mesh = await runChainJob(world, 'plate_mesh', source);
  const hull_mesh = await runChainJob(world, 'hull_mesh', plate_mesh.sha256);
  const trim_mesh = await runChainJob(world, 'trim_mesh', hull_mesh.sha256);
  return { plate_mesh, hull_mesh, trim_mesh };
}

export async function stubRunsStarted(world: World): Promise<number> {
  return (await events(world.hub)).filter((e) => e.kind === 'process.starting' && String(e.data['cwd']).endsWith(`/${TOOL_FOLDER}`)).length;
}

export function chainDocument(source: string, made: ChainMade): JsonObject {
  const assets: JsonObject = {};
  for (const id of CHAIN_IN_RECORD_ORDER) assets[id] = { sha256: made[id].sha256, kind: 'mesh', license: LICENSE, made_by: made[id].made_by };
  assets[CHAIN_SOURCE] = { sha256: source, kind: 'mesh', license: LICENSE };
  const items: JsonObject = {};
  Object.entries(assets).forEach(([id, record], k) => {
    const params = { sha256: obj(record, `the asset record ${id}`)['sha256']!, node: { scene: 0 } };
    items[id] = { id, name: id, order: `a${String(k).padStart(3, '0')}`, kind: 'mesh.asset@1', params, at: { pos: [k * 3, 0, 0] } };
  });
  return {
    format: 1, profile: 'scene', title: 'closure.chain', description: 'closure.chain: three stub jobs in a row, each reading the output of the one before.',
    size: [480, 360], transport: { span: '1s' }, requires: { modules: { scene3d: '^1' } }, assets, items,
  };
}

export async function sceneAndItsSwap(world: World): Promise<{ document: JsonObject; swapped: JsonObject }> {
  const scene = closureScene(evidenceOf(world), join(dirname(world.home), 'packs'));
  const document = structuredClone(scene.document);
  delete document['packs'];
  const assets = obj(document['assets'], 'closure.scene: assets');
  const source = str(obj(assets[ASSET_IDS.source], 'the source asset')['sha256'], 'the source asset: sha256');
  const made = await runStub(world, source, SCENE_STRETCH);
  assets[ASSET_IDS.made] = { ...obj(assets[ASSET_IDS.made], 'the stub job\'s asset'), sha256: made.sha256, made_by: made.made_by };
  return { document, swapped: withHashReplaced(document, source, put(evidenceOf(world), meshOfOneMib(OTHER_SOURCE_SEED))) };
}

export async function staleShown(world: World, doc: string, document: JsonObject, what: string): Promise<JsonValue> {
  const { reply } = await deepShow(world.sessions[0]!.stand, { doc, document, include: ['issues'] }, what);
  expect(reply['outcome'], `${what} is presented: ${show(reply, 3000)}`).toBe('presented');
  return reply['stale'] ?? null;
}
