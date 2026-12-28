import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect } from 'vitest';
import { REPO, arr, isObject, obj, show, str, type JsonObject, type JsonValue, type Program } from '../190/helpers.ts';
import { itemParams, type Link } from '../3604/helpers.ts';
import type { Fix } from './circuits.ts';

export const AC = { 4: 'AC4 #3607.b437c845', 5: 'AC5 #3607.811d1cd9' } as const;

export const PACK = { id: 'deepbuild/circuit', version: '2.1.0', dir: join(REPO, 'packs', 'circuit-2.1.0') } as const;
export const PACK_AT = `${PACK.id}@${PACK.version}`;
export const PACK_ENTRY: JsonObject = { id: PACK.id, dir: PACK.dir };
export const KIND = 'circuit.diagram@1';
export const LOGIC = 'power';
export const DIAGRAM = 'diagram';
export const WIRING = `${DIAGRAM}.wiring`;
export const openOf = (i: number): string => `${DIAGRAM}.open.${i}`;
export const closedOf = (i: number): string => `${DIAGRAM}.closed.${i}`;
export const arrowOf = (w: number): string => `${DIAGRAM}.arrow.${w}`;
export const valueOf = (i: number): string => `${DIAGRAM}.value.${i}`;
export const onOf = (i: number): string => `${LOGIC}.on[${i}]`;
export const currentOf = (i: number): string => `${LOGIC}.i_rms[${i}]`;
export const controlOf = (name: string): string => `controls/${name}/value`;

export const FLICKS = 705_600_000;
export const atStep = (k: number, rate: number): number => (k * FLICKS) / rate;
export const DOC = (n: number): string => `01JB3607D${String(n).padStart(17, '0')}`;
export const clone = <T extends JsonValue>(v: T): T => JSON.parse(JSON.stringify(v)) as T;
export const plain = (t: string): string => t.replace(/\s+/g, ' ').trim();

export function packManifest(): JsonObject {
  const path = join(PACK.dir, 'pack.json');
  return existsSync(path) ? obj(JSON.parse(readFileSync(path, 'utf8')) as JsonValue, 'packs/circuit-2.1.0/pack.json') : {};
}
export function expectPackOnDisk(): void {
  const m = packManifest();
  const kinds = m['kinds'];
  expect([m['name'], m['version'], isObject(kinds) && KIND in kinds], `packs/circuit-2.1.0 holds the pack circuit 2.1.0 declaring ${KIND}`).toEqual(['circuit', PACK.version, true]);
}

const LICENSE: JsonObject = { id: 'CC0-1.0', terms: 'Public domain dedication.', shareable: true, credit: 'Test fixture made by the #3607 acceptance tests.' };
const slider = (name: string): JsonObject =>
  ({ kind: 'slider', class: 'document', label: name, role: 'slider', range: [0, name === 'plug' ? 20_000 : 1], default: 0, increment: 1 });

export interface Shown { draws: Record<string, string>; values?: Record<string, string> }
export function diagramDoc(id: string, f: Fix, program: Program, ref: Link, shown: Shown): JsonObject {
  const items: JsonObject[] = [
    { id: 'cam', kind: 'camera@1', name: 'Camera', order: 'a0', params: { projection: 'orthographic', target: [480, 270, 0], view_width: 960 } },
    { id: DIAGRAM, kind: KIND, name: 'The circuit diagram', order: 'b0', params: { circuit: LOGIC, at: [40, 40], size: [880, 460], draws: shown.draws, values: shown.values ?? {} } },
    { id: LOGIC, kind: 'logic@1', name: 'The circuit', order: 'c0', params: { ...itemParams(program, f), links: [ref as unknown as JsonObject] } },
  ];
  return {
    format: 1, id, profile: 'film', title: 'A circuit and its diagram',
    description: 'A circuit solved by its logic item, and the diagram drawn from that circuit beside it.',
    size: [960, 540], seed: 3607, camera: 'cam', transport: { span: '1s', frame_rate: [60, 1] },
    packs: [PACK_AT], requires: { modules: { graph: '^1', input: '^1', logic: '^1' } },
    controls: Object.fromEntries(f.inputs.map((c) => [c, slider(c)])),
    items: Object.fromEntries(items.map((i) => [String(i['id']), i])),
    assets: { circuit_program: { sha256: program.sha, license: LICENSE } },
  };
}

export type Derived = Record<string, JsonObject>;
export function derivedOf(reply: JsonObject, what: string): Derived {
  const rows = arr(reply['expansions'], `${what}: the deep_show reply's expansions`).filter(isObject).filter((e) => e['instance'] === DIAGRAM);
  expect(rows.map((r) => [r['kind'], r['pack']]), `${what}: ${DIAGRAM} expands once, as ${KIND} through ${PACK_AT}`).toEqual([[KIND, PACK_AT]]);
  return Object.fromEntries(Object.entries(obj(rows[0]!['derived'], `${what}: ${DIAGRAM}'s derived items`)).map(([id, item]) => [id, obj(item, `${what}: derived ${id}`)]));
}

export function brokenOut(doc: JsonObject, derived: Derived, edits: Record<string, (item: JsonObject) => JsonObject>): JsonObject {
  const out = clone(doc);
  const items = obj(out['items'], 'the document\'s items');
  for (const [id, edit] of Object.entries(edits)) {
    expect(derived[id], `the expansion derives ${id}: ${Object.keys(derived).join(', ')}`).toBeDefined();
    const { layer: _stampedByTheConnection, parent, ...held } = clone(derived[id]!);
    items[id] = edit(parent === DIAGRAM ? held : { ...held, ...(parent === undefined ? {} : { parent }) });
  }
  obj(items[DIAGRAM], DIAGRAM)['broken_out'] = Object.keys(edits);
  return out;
}

export function rebound(from: string, to: string): (item: JsonObject) => JsonObject {
  return (item) => {
    const text = JSON.stringify(item);
    expect(text.split(from).length - 1, `${String(item['id'])} holds what it reads, ${from}, in its own JSON: ${show(item)}`).toBeGreaterThan(0);
    return JSON.parse(text.split(from).join(to)) as JsonObject;
  };
}
export const typedText = (words: string) => (item: JsonObject): JsonObject => ({ ...item, params: { ...obj(item['params'], `${String(item['id'])}.params`), text: words } });

export interface Wire { row: number; id: string; a: string; b: string; a_port: JsonValue; b_port: JsonValue }
const edgesOf = (wiring: JsonObject): JsonValue[] => arr(obj(obj(wiring['params'], `${WIRING}.params`)['graph'], `${WIRING}.params.graph`)['edges'], `${WIRING}.params.graph.edges`);
export function wireBetween(derived: Derived, one: string, other: string): Wire {
  expect(derived[WIRING]?.['kind'], `${DIAGRAM} expands into the graph@1 item ${WIRING}`).toBe('graph@1');
  const wires = edgesOf(derived[WIRING]!).map((e, row) => {
    const o = obj(e, `${WIRING} edge ${row}`);
    return { row, id: str(o['id'], `edge ${row}.id`), a: str(o['a'], `edge ${row}.a`), b: str(o['b'], `edge ${row}.b`), a_port: o['a_port'] ?? null, b_port: o['b_port'] ?? null };
  });
  const found = wires.filter((w) => [w.a, w.b].sort().join(' ') === [one, other].sort().join(' '));
  expect(found.length, `one wire of ${WIRING} joins ${one} and ${other}: ${show(wires as unknown as JsonValue)}`).toBe(1);
  return found[0]!;
}
export const withPort = (row: number, end: 'a_port' | 'b_port', port: string) => (wiring: JsonObject): JsonObject => {
  const out = clone(wiring);
  obj(edgesOf(out)[row], `${WIRING} edge ${row}`)[end] = port;
  return out;
};
