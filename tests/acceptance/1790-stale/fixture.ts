import { isObject, obj, type JsonObject } from '../138/helpers.ts';
import { meshOfOneMib, put, sha256Of } from '../1790/fixture.ts';

export const CHAIN_DOC = '01JB1790D00000000000000002';
export const OTHER_SOURCE_SEED = 17;
export const CHAIN_IDS = { source: 'chain_source', outputs: ['first_mesh', 'second_mesh', 'third_mesh'] } as const;

const CHAIN_SEEDS = { before: { source: 18, outputs: [19, 20, 21] }, after: { source: 22, outputs: [23, 24, 25] } } as const;
const CHAIN_TOOLS = ['stub-first', 'stub-second', 'stub-third'] as const;
const TOOL_VERSION = '1.0.0';
const LICENSE: JsonObject = {
  id: 'CC0-1.0', terms: 'https://creativecommons.org/publicdomain/zero/1.0/legalcode', shareable: true, credit: 'Made by the acceptance suite of issue 1790',
};

interface Meshes { source: string; outputs: string[] }
export interface ClosureChain { document: JsonObject; jobs: JsonObject[]; before: Meshes; after: Meshes }

export function withHashReplaced(document: JsonObject, was: string, now: string): JsonObject {
  const next = structuredClone(document);
  const holders = [
    ...Object.values(obj(next['assets'], 'the document: assets')),
    ...Object.values(obj(next['items'], 'the document: items')).map((item) => obj(item, 'an item')['params'] ?? null),
  ];
  for (const holder of holders) if (isObject(holder) && holder['sha256'] === was) holder['sha256'] = now;
  return next;
}

const storedMeshes = (store: string, seeds: { source: number; outputs: readonly number[] }): Meshes =>
  ({ source: put(store, meshOfOneMib(seeds.source)), outputs: seeds.outputs.map((seed) => put(store, meshOfOneMib(seed))) });

const inputIdOf = (k: number): string => (k === 0 ? CHAIN_IDS.source : CHAIN_IDS.outputs[k - 1]!);

function stubReplies(meshes: Meshes, pass: string): JsonObject[] {
  return CHAIN_TOOLS.map((tool, k) => {
    const input = k === 0 ? meshes.source : meshes.outputs[k - 1]!;
    return {
      job: `job-${tool}-${pass}`, status: 'done',
      receipt: { key: sha256Of(Buffer.from(JSON.stringify({ tool, version: TOOL_VERSION, input }))), tool, version: TOOL_VERSION, inputs: { [inputIdOf(k)]: input } },
      outputs: { mesh: { sha256: meshes.outputs[k]! } },
    };
  });
}

export function closureChain(store: string): ClosureChain {
  const before = storedMeshes(store, CHAIN_SEEDS.before);
  const after = storedMeshes(store, CHAIN_SEEDS.after);
  const assets: JsonObject = { [CHAIN_IDS.source]: { sha256: before.source, kind: 'mesh', license: LICENSE } };
  CHAIN_IDS.outputs.forEach((id, k) => {
    assets[id] = { sha256: before.outputs[k]!, kind: 'mesh', license: LICENSE, made_by: { tool: CHAIN_TOOLS[k]!, version: TOOL_VERSION, input: inputIdOf(k) } };
  });
  const items: JsonObject = {};
  [CHAIN_IDS.source, ...CHAIN_IDS.outputs].forEach((id, k) => {
    const sha256 = k === 0 ? before.source : before.outputs[k - 1]!;
    items[id] = { id, name: id, order: `a${String(k).padStart(3, '0')}`, kind: 'mesh.asset@1', params: { sha256, node: { scene: 0 } }, at: { pos: [k * 3, 0, 0] } };
  });
  return {
    before, after, jobs: [...stubReplies(before, 'before'), ...stubReplies(after, 'after')],
    document: {
      format: 1, profile: 'scene', title: 'closure.chain', description: 'closure.chain: three stub jobs in a row, each reading the output of the one before.',
      size: [480, 360], transport: { span: '1s' }, requires: { modules: { scene3d: '^1' } }, assets, items,
    },
  };
}
