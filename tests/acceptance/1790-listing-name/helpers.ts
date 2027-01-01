import { mkdirSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { expect } from 'vitest';
import { arr, isObject, obj, run, show, str, type JsonObject, type JsonValue } from '../138/helpers.ts';
import { DOC, MATERIAL, OTHER_EMISSION_SEED, closureScene, imageOfOneMib, put, sha256Of, type ClosureScene } from '../1790/fixture.ts';

export { useEvidence } from '../138/helpers.ts';
export { TIMEOUT, useShows } from '../579/helpers.ts';

export const CLEAN = ['full'];
export const LISTS_EVERY_REVISION = ['full', 'test-closure-listing-every-revision'];

const SESSION = 'sess-alpha';
const SESSIONS: JsonObject = { [SESSION]: { thread: 'thread-alpha', name: 'alpha: the listing name', process: { pid: 4100, start: 1_000 } } };
const PROCESSES: JsonObject[] = [
  { pid: 1, ppid: 0, start: 0 }, { pid: 3000, ppid: 1, start: 100 }, { pid: 3001, ppid: 3000, start: 110 }, { pid: 4100, ppid: 3001, start: 1_000 },
];

export const setOp = (id: string, field: string, value: JsonValue): JsonObject => ({ op: 'set', id, path: `items/${id}/${field}`, value });
export const MOVE_IMAGE = setOp('img_a', 'params/box', [9, 8, 64, 64]);
export const TINT_MATERIAL = setOp(MATERIAL, 'params/base_color', [0.5, 1, 1, 1]);
export const swapEmissionMap = (sha: string): JsonObject => setOp(MATERIAL, 'params/maps/emission', sha);

export interface PatchedEvent { rev: number; body: JsonValue }
export interface History { store: string; scene: ClosureScene; otherMap: string; shown: string; events: PatchedEvent[] }

function jsonAt(store: string, sha: string): JsonValue {
  const bytes = readFileSync(join(store, sha.slice(0, 2), sha.slice(2)));
  return bytes[0] === 0x7b && sha256Of(bytes) === sha ? JSON.parse(bytes.toString('utf8')) as JsonValue : null;
}

function listingIn(store: string, sha: string): JsonObject | undefined {
  try {
    const value = jsonAt(store, sha);
    return isObject(value) && Array.isArray(value['entries']) && typeof value['count'] === 'number' ? value : undefined;
  } catch {
    return undefined;
  }
}

export function listingsHeld(store: string): string[] {
  return readdirSync(store).filter((d) => /^[0-9a-f]{2}$/.test(d))
    .flatMap((d) => readdirSync(join(store, d)).filter((f) => /^[0-9a-f]{62}$/.test(f)).map((f) => d + f))
    .filter((sha) => listingIn(store, sha) !== undefined).sort();
}

const stringsIn = (value: JsonValue): string[] => {
  if (typeof value === 'string') return [value];
  if (Array.isArray(value)) return value.flatMap(stringsIn);
  return isObject(value) ? Object.values(value).flatMap(stringsIn) : [];
};

export function listingNamedBy(store: string, event: PatchedEvent): string {
  const named = [...new Set(stringsIn(event.body))].filter((s) => /^[0-9a-f]{64}$/.test(s) && listingIn(store, s) !== undefined);
  expect(named.length, `revision ${event.rev}'s doc.patched event names one closure listing by the hash of a blob in the evidence store: ${show(event.body, 2000)}`).toBe(1);
  return named[0]!;
}

export const hashesListed = (store: string, sha: string): string[] =>
  arr(listingIn(store, sha)!['entries'], 'the listing: entries').map((e, i) => str(obj(e, `entries[${i}]`)['sha256'], `entries[${i}].sha256`));

export function patchClosureScene(bin: string, root: string, opsOf: (otherMap: string) => JsonObject[]): History {
  const [store, state] = [join(root, 'evidence'), join(root, 'state')];
  for (const dir of [store, state]) mkdirSync(dir, { recursive: true });
  const scene = closureScene(store, join(root, 'packs'));
  const otherMap = put(store, imageOfOneMib(OTHER_EMISSION_SEED));
  const ops = opsOf(otherMap);
  const [shown, ...patched] = run(bin, {
    evidence: store, state, sessions: SESSIONS, processes: PROCESSES, panels: { main: { rect: [0, 0, 1280, 720] } }, docs: { [DOC]: { panel: 'main' } },
    packs: scene.packs, jobs: scene.jobs,
    calls: [
      { call: 'deep_show', session: SESSION, doc: DOC, document: scene.document, include: ['issues'] },
      ...ops.map((op, k) => ({
        call: 'deep_show', session: SESSION, doc: DOC,
        patch: { patch: `01JB1790P${String(k + 1).padStart(17, '0')}`, doc: DOC, base: k + 1, reason: 'a patch of closure.scene', ops: [op] },
      })),
    ],
  });
  expect([shown!['outcome'], shown!['rev']], `closure.scene is presented at revision 1: ${show(shown, 3000)}`).toEqual(['presented', 1]);
  patched.forEach((reply, k) => expect([reply['outcome'], reply['rev']], `patch ${k + 1} is applied as revision ${k + 2}: ${show(reply, 3000)}`).toEqual(['applied', k + 2]));
  const events = readFileSync(join(state, 'record.jsonl'), 'utf8').split('\n').filter((l) => l !== '')
    .map((l) => obj(obj(JSON.parse(l) as JsonValue, 'a record line')['event'], 'its event')).filter((e) => e['kind'] === 'doc.patched')
    .map((body) => ({ rev: Number(obj(body['data'], 'its data')['rev']), body }));
  expect(events.map((e) => e.rev), 'the record holds one doc.patched event per patch').toEqual(ops.map((_, k) => k + 2));
  return { store, scene, otherMap, shown: str(shown!['closure'], 'the show reply: closure'), events };
}

export interface Naming { renamedAt: number[]; listingsHeld: number }
export function namingOf(h: History): Naming {
  const named = [h.shown, ...h.events.map((e) => listingNamedBy(h.store, e))];
  return { renamedAt: h.events.filter((_, k) => named[k + 1] !== named[k]).map((e) => e.rev), listingsHeld: listingsHeld(h.store).length };
}
