import { existsSync, mkdirSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { expect } from 'vitest';
import { ALPHA, PROCESSES, SESSIONS, arr, isObject, obj, run, show, type JsonObject, type JsonValue } from '../138/helpers.ts';
import { ASSET_IDS, DOC, meshOfOneMib, put } from '../1790/fixture.ts';
import { closureCheck, worldIn, type Row } from '../1790/helpers.ts';
import { CHAIN_DOC, CHAIN_IDS, OTHER_SOURCE_SEED, closureChain, withHashReplaced } from './fixture.ts';

export { resultFailures } from '../1790/helpers.ts';
export { useEvidence } from '../138/helpers.ts';
export { TIMEOUT, useShows } from '../579/helpers.ts';

export const CRITERIA = { staleOutput: '#1790.5f2b0cc7', chain: '#1790.ec3fc661', swappedBack: '#1790.5ba580a2' } as const;
export const CLEAN = ['full'];
export const READS_BACK_ONLY = ['full', 'test-closure-check-reads-back-only'];
export const DIRECT_INPUTS_ONLY = ['full', 'test-closure-check-direct-inputs-only'];
export const STORES_STALE_FLAG = ['full', 'test-closure-check-stores-stale-flag'];

const STALE = 'derived_stale';
const EXPORTED_FILE = 'scene.glb';
const SHA256 = /^[0-9a-f]{64}$/;
const CLAIM = 'claim:01JB1790C00000000000000002';
const OWN_LISTING = 'req:01JB1790Q00000000000000000';

export interface Output { name: string; hashes: string[] }
export interface Played { store: string; exports: string; doc: string; packs: JsonObject[]; jobs: JsonObject[]; outputs: Output[] }
export interface Stage { what: string; closure: string; row: Row; exported: JsonObject; files: string[] }
export interface SwappedScene { played: Played; before: string; after: string; first: JsonObject; swapped: JsonObject }
export interface SwappedChain { played: Played; revisions: [string, JsonObject][] }

export function sceneSwappedIn(root: string): SwappedScene {
  const { store, scene } = worldIn(root);
  const before = obj(obj(scene.document['assets'], 'closure.scene: assets')[ASSET_IDS.source], 'the source asset')['sha256'] as string;
  const after = put(store, meshOfOneMib(OTHER_SOURCE_SEED));
  return {
    before, after, first: scene.document, swapped: withHashReplaced(scene.document, before, after),
    played: { store, exports: join(root, 'exports'), doc: DOC, packs: scene.packs, jobs: scene.jobs, outputs: [{ name: ASSET_IDS.made, hashes: [scene.jobOutput] }] },
  };
}

export function chainSwappedIn(root: string): SwappedChain {
  const store = join(root, 'evidence');
  mkdirSync(store, { recursive: true });
  const chain = closureChain(store);
  const { before, after } = chain;
  const swapped = withHashReplaced(chain.document, before.source, after.source);
  const afterFirst = withHashReplaced(swapped, before.outputs[0]!, after.outputs[0]!);
  const afterSecond = withHashReplaced(afterFirst, before.outputs[1]!, after.outputs[1]!);
  const afterThird = withHashReplaced(afterSecond, before.outputs[2]!, after.outputs[2]!);
  return {
    revisions: [
      ['closure.chain as first shown', chain.document], ['closure.chain with its first source swapped', swapped],
      ['closure.chain after the first job\'s new output entered', afterFirst], ['closure.chain after the second job\'s new output entered', afterSecond],
      ['closure.chain after all three new outputs entered', afterThird],
    ],
    played: {
      store, exports: join(root, 'exports'), doc: CHAIN_DOC, packs: [], jobs: chain.jobs,
      outputs: CHAIN_IDS.outputs.map((name, k) => ({ name, hashes: [before.outputs[k]!, after.outputs[k]!] })),
    },
  };
}

const filesIn = (folder: string): string[] => (existsSync(folder) ? readdirSync(folder, { recursive: true }).map(String).sort() : []);

function rowOf(judged: JsonObject, what: string): Row {
  const rows = arr(judged['requirements'], `${what}: the verdict's requirements`).filter(isObject);
  const raw = obj(rows.find((r) => r['id'] === OWN_LISTING), `${what}: the verdict's row for document.closure`);
  return { result: String(raw['result']), issues: arr(raw['issues'] ?? [], `${what}: the row's issues`).filter(isObject), raw };
}

export function stagesOf(bin: string, played: Played, revisions: readonly (readonly [string, JsonObject])[]): Stage[] {
  const folderOf = (k: number): string => join(played.exports, `revision-${k + 1}`);
  const replies = run(bin, {
    evidence: played.store, sessions: SESSIONS, processes: PROCESSES, panels: { main: { rect: [0, 0, 1280, 720] } }, docs: { [played.doc]: { panel: 'main' } },
    packs: played.packs, jobs: played.jobs,
    claims: { [CLAIM]: { session: ALPHA.id, deliverables: [played.doc], requirements: [{ id: OWN_LISTING, check: closureCheck() }] } },
    calls: revisions.flatMap(([, document], k): JsonObject[] => [
      { call: 'deep_show', session: ALPHA.id, doc: played.doc, document, include: ['issues'] },
      { call: 'verdict', claim: CLAIM },
      { call: 'export', doc: played.doc, out: join(folderOf(k), EXPORTED_FILE), video: { codec: 'gltf' }, range: { still: { t: 0 } } },
    ]),
  });
  return revisions.map(([what], k) => {
    const [shown, judged, exported] = [replies[k * 3]!, replies[k * 3 + 1]!, replies[k * 3 + 2]!];
    const errors = arr(shown['issues'] ?? [], `${what}: issues`).filter((i) => isObject(i) && i['severity'] === 'error');
    expect(errors.map((i) => show(i, 600)), `${what} is checked with no error issue`).toEqual([]);
    expect(shown['outcome'], `${what} is presented: ${show(shown, 3000)}`).toBe('presented');
    expect(String(shown['closure']), `${what}: the show reply carries closure, the listing's sha256`).toMatch(SHA256);
    return { what, closure: String(shown['closure']), row: rowOf(judged, what), exported, files: filesIn(folderOf(k)) };
  });
}

export function madeFromFailures(stage: Stage, played: Played, input: { name: string; sha256: string }): string[] {
  const { closure } = stage;
  const listing = obj(JSON.parse(readFileSync(join(played.store, closure.slice(0, 2), closure.slice(2)), 'utf8')) as JsonValue, 'the listing');
  const made = arr(listing['entries'], 'the listing: entries').filter(isObject).filter((e) => e['role'] === 'job_output');
  if (made.length !== 1) return [`${stage.what}: the listing holds ${made.length} job outputs, not the stub job's one mesh`];
  const listed = made[0]!['made_from'];
  const only = Array.isArray(listed) && listed.length === 1 ? listed[0] : undefined;
  const right = isObject(only) && only['name'] === input.name && only['sha256'] === input.sha256;
  return right ? [] : [`${stage.what}: the stub job's mesh lists made_from ${show(listed, 600)}, not the one entry ${JSON.stringify(input)}`];
}

const staleIssues = (stage: Stage): JsonObject[] => stage.row.issues.filter((i) => i['code'] === STALE);

export function staleOutputs(stage: Stage, played: Played): string[] {
  return staleIssues(stage).map((issue) => {
    const entry = issue['entry'];
    const said = (isObject(entry) ? [entry['name'], entry['sha256']] : [entry]).map(String).join(' ');
    return played.outputs.find((o) => [o.name, ...o.hashes].some((named) => said.includes(named)))?.name ?? `no output of the fixture (${show(entry, 300)})`;
  }).sort();
}

export const outputsMissed = (stage: Stage, played: Played, want: readonly string[]): string[] => want.filter((name) => !staleOutputs(stage, played).includes(name));

export function staleFailures(stage: Stage, played: Played, want: readonly string[]): string[] {
  const found = staleOutputs(stage, played);
  return found.join() === [...want].sort().join() ? [] : [`${stage.what}: document.closure raises ${STALE} for ${found.join(', ') || 'nothing'}, not for ${want.join(', ') || 'nothing'}: ${show(stage.row.raw, 1500)}`];
}

export function inputFailures(stage: Stage, input: { name: string; was: string; now: string }): string[] {
  return staleIssues(stage).flatMap((issue) => [
    ...(JSON.stringify(issue['input'] ?? null).includes(input.name) ? [] : [`${stage.what}: ${STALE} names the input ${show(issue['input'])}, not ${input.name}`]),
    ...(issue['was'] === input.was ? [] : [`${stage.what}: ${STALE} says the input was ${show(issue['was'])}, not ${input.was}`]),
    ...(issue['now'] === input.now ? [] : [`${stage.what}: ${STALE} says the input is now ${show(issue['now'])}, not ${input.now}`]),
  ]);
}

export function completedFailures(stage: Stage): string[] {
  const whole = stage.exported['outcome'] === 'exported' && stage.files.join() === EXPORTED_FILE;
  return whole ? [] : [`${stage.what}: the export doesn't complete; its files are ${stage.files.join(', ') || 'none'}: ${show(stage.exported, 1500)}`];
}

export function noFileFailures(stage: Stage): string[] {
  const none = stage.exported['outcome'] !== 'exported' && stage.files.length === 0;
  return none ? [] : [`${stage.what}: the export writes ${stage.files.length} files and answers ${String(stage.exported['outcome'])}, where it was to write 0`];
}
