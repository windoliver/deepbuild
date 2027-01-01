import { existsSync, mkdirSync, readFileSync, renameSync } from 'node:fs';
import { join } from 'node:path';
import { expect } from 'vitest';
import { arr, isObject, num, obj, run, show, str, type JsonObject, type JsonValue } from '../138/helpers.ts';
import { DOC, MIB, PACK_NAMES, closureScene, put, sha256Of, type ClosureScene, type Swap } from './fixture.ts';

export { useEvidence } from '../138/helpers.ts';
export { TIMEOUT, useShows } from '../579/helpers.ts';

export const CRITERIA = { listing: '#1790.061bedb8', droppedEntry: '#1790.22c83b3c' } as const;
export const CLEAN = ['full'];
export const LISTER_FOLLOWS_NOTHING = ['full', 'test-closure-lister-follows-nothing'];
export const KIND = 'document.closure';
export const ROLES = ['asset', 'pack', 'library', 'program', 'table', 'job_output', 'document'] as const;
export const ENTRIES = 16;
export const ASSETS = 12;
export const ASSET_BYTES = 12_582_912;
export const LISTER_LISTS = 11;
export const LISTER_MISSES = 5;

const SHA256 = /^[0-9a-f]{64}$/;
const SESSION = 'sess-alpha';
const SESSIONS: JsonObject = { [SESSION]: { thread: 'thread-alpha', name: 'alpha: the closure', process: { pid: 4100, start: 1_000 } } };
const PROCESSES: JsonObject[] = [
  { pid: 1, ppid: 0, start: 0 }, { pid: 3000, ppid: 1, start: 100 }, { pid: 3001, ppid: 3000, start: 110 }, { pid: 4100, ppid: 3001, start: 1_000 },
];
const CLAIM = 'claim:01JB1790C00000000000000001';
export const OWN_LISTING = 'req:01JB1790Q00000000000000000';
export const plantedReq = (k: number): string => `req:01JB1790Q${String(k + 1).padStart(17, '0')}`;

export interface Entry { role: string; name: string; sha256: string; bytes: number; raw: JsonObject }
export interface Listing { sha256: string; rev: number; count: number; entries: Entry[]; raw: JsonObject }
export interface Row { result: string; issues: JsonObject[]; raw: JsonObject }
export interface Requirement { id: string; check: JsonObject }
export interface World { store: string; scene: ClosureScene }
export interface Read { listing: Listing; rows: Map<string, Row> }

export const closureCheck = (listing?: string): JsonObject => (listing === undefined ? { kind: KIND } : { kind: KIND, listing });

export function worldIn(root: string, swap: Swap = {}): World {
  const store = join(root, 'evidence');
  mkdirSync(store, { recursive: true });
  return { store, scene: closureScene(store, join(root, 'packs'), swap) };
}

export function storeMovedTo(world: World, folder: string): World {
  renameSync(world.store, folder);
  return { store: folder, scene: world.scene };
}

function listingAt(store: string, sha: string): Listing {
  const path = join(store, sha.slice(0, 2), sha.slice(2));
  expect(existsSync(path), `the listing ${sha} is a blob in the evidence store at <2 hex>/<62 hex>`).toBe(true);
  const bytes = readFileSync(path);
  expect(sha256Of(bytes), 'the listing blob hashes to its name').toBe(sha);
  const raw = obj(JSON.parse(bytes.toString('utf8')) as JsonValue, 'the listing');
  const entries = arr(raw['entries'], 'the listing: entries').map((v, i) => {
    const e = obj(v, `entries[${i}]`);
    return { role: str(e['role'], `entries[${i}].role`), name: str(e['name'], `entries[${i}].name`), sha256: str(e['sha256'], `entries[${i}].sha256`), bytes: num(e['bytes'], `entries[${i}].bytes`), raw: e };
  });
  return { sha256: sha, rev: num(raw['rev'], 'the listing: rev'), count: num(raw['count'], 'the listing: count'), entries, raw };
}

export function readClosure(bin: string, world: World, extra: readonly Requirement[] = []): Read {
  const requirements = [{ id: OWN_LISTING, check: closureCheck() }, ...extra];
  const [shown, judged] = run(bin, {
    evidence: world.store, sessions: SESSIONS, processes: PROCESSES, panels: { main: { rect: [0, 0, 1280, 720] } }, docs: { [DOC]: { panel: 'main' } },
    packs: world.scene.packs, jobs: world.scene.jobs,
    claims: { [CLAIM]: { session: SESSION, deliverables: [DOC], requirements: requirements.map((r) => ({ id: r.id, check: r.check })) } },
    calls: [
      { call: 'deep_show', session: SESSION, doc: DOC, document: world.scene.document, include: ['issues'] },
      { call: 'verdict', claim: CLAIM },
    ],
  });
  const errors = arr(shown!['issues'] ?? [], 'the show reply: issues').filter((i) => isObject(i) && i['severity'] === 'error');
  expect(errors.map((i) => show(i, 600)), 'closure.scene is checked with no error issue').toEqual([]);
  expect(shown!['outcome'], `closure.scene is presented: ${show(shown, 3000)}`).toBe('presented');
  expect(shown!['rev'], 'closure.scene is shown at revision 1').toBe(1);
  expect(String(shown!['closure']), `the show reply for the revision carries closure, the listing's sha256: ${show(shown, 1500)}`).toMatch(SHA256);
  const rows = new Map<string, Row>();
  for (const v of arr(judged!['requirements'], 'the verdict: requirements')) {
    const raw = obj(v, 'a requirement row');
    const issues = Array.isArray(raw['issues']) ? raw['issues'].filter(isObject) : [];
    rows.set(String(raw['id']), { result: String(raw['result']), issues, raw });
  }
  return { listing: listingAt(world.store, String(shown!['closure'])), rows };
}

const keyOf = (e: Entry): string => JSON.stringify([e.role, e.name, e.sha256, e.bytes]);
const some = (list: readonly string[]): string => list.map((s) => s.slice(0, 12)).join(', ');
const sameSet = (a: readonly string[], b: readonly string[]): boolean => a.length === b.length && [...a].sort().join() === [...b].sort().join();

export const assetsNamed = (scene: ClosureScene): string[] => [...scene.named.byItems, scene.named.byMaps.baseColor, scene.named.byMaps.emission, ...scene.named.byPacks];

export function listingFailures(l: Listing, scene: ClosureScene): string[] {
  const out: string[] = [];
  const of = (role: string): Entry[] => l.entries.filter((e) => e.role === role);
  const [assets, packs, outputs] = [of('asset'), of('pack'), of('job_output')];
  if (l.rev !== 1) out.push(`the listing is of revision ${l.rev}, not 1`);
  if (l.entries.length !== ENTRIES) out.push(`the listing holds ${l.entries.length} entries, not ${ENTRIES}`);
  if (l.count !== l.entries.length) out.push(`the listing's count is ${l.count} beside ${l.entries.length} entries`);
  for (const e of l.entries) if (!(ROLES as readonly string[]).includes(e.role)) out.push(`an entry's role is ${e.role}, none of ${ROLES.join(', ')}`);
  if (assets.length !== ASSETS) out.push(`the listing holds ${assets.length} assets, not ${ASSETS}`);
  const want = assetsNamed(scene);
  if (!sameSet(assets.map((e) => e.sha256), want)) {
    out.push(`the assets listed are not the 8 that items name, the 2 that only the material's maps name and the 2 that only a pack names: it lacks ${some(want.filter((s) => !assets.some((e) => e.sha256 === s)))}; beyond them it holds ${some(assets.filter((e) => !want.includes(e.sha256)).map((e) => e.sha256))}`);
  }
  for (const e of assets) if (e.bytes !== MIB) out.push(`the asset ${e.sha256.slice(0, 12)} lists ${e.bytes} bytes, not ${MIB}`);
  const sum = assets.reduce((n, e) => n + e.bytes, 0);
  if (sum !== ASSET_BYTES) out.push(`the assets' bytes sum to ${sum}, not ${ASSET_BYTES}`);
  if (!sameSet(packs.map((e) => e.name), Object.values(PACK_NAMES))) out.push(`the pack versions listed are ${packs.map((e) => e.name).join(', ')}, not ${Object.values(PACK_NAMES).join(', ')}`);
  for (const e of packs) if (!SHA256.test(e.sha256)) out.push(`the pack ${e.name} is listed by ${e.sha256}, not by a sha256 of its files`);
  if (outputs.length !== 1 || outputs[0]!.sha256 !== scene.jobOutput) out.push(`the job outputs listed are ${some(outputs.map((e) => e.sha256))}, not the one mesh the stub job made, ${scene.jobOutput.slice(0, 12)}`);
  for (const sha of scene.unnamed) if (l.entries.some((e) => e.sha256 === sha)) out.push(`the listing holds ${sha.slice(0, 12)}, a blob in the store that nothing names`);
  return out;
}

export function resultFailures(row: Row | undefined, want: string, what: string): string[] {
  if (!row) return [`${what}: the verdict has no row for its requirement`];
  return row.result === want ? [] : [`${what} is ${row.result}, not ${want}: ${show(row.raw, 1500)}`];
}

export const names = (row: Row, e: Entry): boolean => row.issues.some((i) => {
  const text = JSON.stringify(i);
  return text.includes(e.sha256) && text.includes(`"${e.role}"`);
});

export function unnamedBy(row: Row | undefined, entries: readonly Entry[], what: string): string[] {
  if (!row) return [`${what}: the verdict has no row for its requirement`];
  return entries.filter((e) => !names(row, e)).map((e) => `${what}: no issue names the ${e.role} ${e.name} by its role and its hash ${e.sha256.slice(0, 12)}: ${show(row.issues, 1200)}`);
}

export function missedByLister(clean: Listing, scene: ClosureScene): Entry[] {
  const reached = [scene.named.byMaps.baseColor, scene.named.byMaps.emission, ...scene.named.byPacks];
  return clean.entries.filter((e) => (e.role === 'asset' && reached.includes(e.sha256)) || (e.role === 'pack' && e.name === PACK_NAMES.shelf));
}

export function listingWithout(store: string, l: Listing, k: number): string {
  const dropped = l.entries[k]!;
  const kept = l.entries.filter((_, i) => i !== k).map((e) => e.raw);
  const planted: JsonObject = { ...l.raw, entries: kept, count: kept.length };
  const total = l.raw['bytes'];
  if (typeof total === 'number') planted['bytes'] = total - dropped.bytes;
  return put(store, Buffer.from(JSON.stringify(planted)));
}

export function droppedFailures(row: Row | undefined, l: Listing, k: number): string[] {
  const dropped = l.entries[k]!;
  const what = `document.closure on the listing without the ${dropped.role} ${dropped.name}`;
  if (!row) return [`${what}: the verdict has no row for its requirement`];
  const others = l.entries.filter((e, i) => i !== k && row.issues.some((issue) => JSON.stringify(issue).includes(e.sha256)));
  return [
    ...resultFailures(row, 'FAIL', what),
    ...unnamedBy(row, [dropped], what),
    ...others.map((e) => `${what}: an issue names the ${e.role} ${e.name}, which is still listed and reads back whole`),
  ];
}

export function entriesChanged(before: Listing, after: Listing): { gone: Entry[]; come: Entry[] } {
  const [was, now] = [new Set(before.entries.map(keyOf)), new Set(after.entries.map(keyOf))];
  return { gone: before.entries.filter((e) => !now.has(keyOf(e))), come: after.entries.filter((e) => !was.has(keyOf(e))) };
}
