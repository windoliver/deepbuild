import { expect } from 'vitest';
import { arr, isObject, obj, show, str, type JsonObject, type JsonValue, type Program } from '../190/helpers.ts';
import { itemParams, type Link } from '../3604/helpers.ts';
import type { Fix } from './circuits.ts';

export const PACK = 'deepbuild/circuit@2.1.0';
export const PACK_ENTRY: JsonObject = { id: 'deepbuild/circuit', dir: 'packs/circuit-2.1.0' };
export const KIND = 'circuit.diagram@1';
export const DIAGRAM = 'diagram';
export const FLICKS = 705_600_000;
export const timeOf = (f: Fix, k: number): number => (k * FLICKS) / f.rate;
export const DOC = (n: number): string => `01JB3607B${String(n).padStart(17, '0')}`;

export interface Shape { draws: Record<string, string>; values: Record<string, string> }
export interface Edge { id: string; a: string; b: string; a_port?: string | undefined; b_port?: string | undefined }

const LICENSE: JsonObject = { id: 'CC0-1.0', terms: 'Public domain dedication.', shareable: true, credit: 'Test fixture made by the #3607 acceptance tests.' };
const slider = (name: string): JsonObject =>
  ({ kind: 'slider', class: 'document', label: name, role: 'slider', range: [0, name === 'plug' ? 20_000 : 1], default: 0, increment: 1 });

export function diagramDoc(o: { id: string; fix: Fix; program: Program; ref: Link; shape: Shape }): JsonObject {
  const items: JsonObject[] = [
    { id: 'cam', kind: 'camera@1', name: 'Camera', order: 'a0', params: { projection: 'orthographic', target: [480, 270, 0], view_width: 960 } },
    { id: o.fix.item, kind: 'logic@1', name: 'The circuit', order: 'b0', params: { ...itemParams(o.program, o.fix), links: [o.ref as unknown as JsonObject] } },
    { id: DIAGRAM, kind: KIND, name: 'The diagram', order: 'c0', params: { circuit: o.fix.item, at: [40, 40], size: [880, 460], draws: o.shape.draws, values: o.shape.values } },
  ];
  return {
    format: 1, id: o.id, profile: 'film', title: 'A circuit and its diagram', description: 'A circuit solved by its logic item, and the diagram drawn from that circuit.',
    size: [960, 540], seed: 3607, camera: 'cam', transport: { span: '1s', frame_rate: [60, 1] },
    packs: [PACK], requires: { modules: { graph: '^1', input: '^1', logic: '^1' } },
    controls: Object.fromEntries(o.fix.inputs.map((c) => [c, slider(c)])),
    items: Object.fromEntries(items.map((i) => [String(i['id']), i])),
    assets: { circuit_program: { sha256: o.program.sha, license: LICENSE } },
  };
}

export function diagramExpansion(reply: JsonObject, what: string): Record<string, JsonObject> {
  const rows = arr(reply['expansions'] ?? null, `${what}: the reply's expansions`).map((r, i) => obj(r, `${what}: expansions[${i}]`)).filter((r) => r['instance'] === DIAGRAM);
  expect(rows.length, `${what}: one expansion of ${DIAGRAM}: ${show(reply['expansions'] ?? null)}`).toBe(1);
  const row = rows[0]!;
  expect([row['kind'], row['pack']], `${what}: ${DIAGRAM} expands as ${KIND} through ${PACK}`).toEqual([KIND, PACK]);
  const derived = obj(row['derived'], `${what}: ${DIAGRAM}'s derived items`);
  return Object.fromEntries(Object.entries(derived).map(([id, item]) => [id, obj(item, `${what}: derived ${id}`)]));
}

export function edgesOf(derived: Record<string, JsonObject>): Edge[] {
  const wiring = derived[`${DIAGRAM}.wiring`];
  expect(wiring, `the expansion derives ${DIAGRAM}.wiring: ${show(Object.keys(derived))}`).toBeDefined();
  const graph = obj(obj(wiring!['params'], 'diagram.wiring.params')['graph'], 'diagram.wiring.params.graph');
  return arr(graph['edges'], 'diagram.wiring.params.graph.edges').map((e, w) => {
    const o = obj(e, `edge ${w}`);
    return { id: str(o['id'], `edge ${w}.id`), a: str(o['a'], `edge ${w}.a`), b: str(o['b'], `edge ${w}.b`), a_port: o['a_port'] as string | undefined, b_port: o['b_port'] as string | undefined };
  });
}

export const endsOn = (e: Edge, part: string, port: string): 'a' | 'b' | null =>
  e.a === part && e.a_port === port ? 'a' : e.b === part && e.b_port === port ? 'b' : null;

export function edgeBetween(edges: Edge[], one: [string, string], other: [string, string]): number {
  const w = edges.findIndex((e) => endsOn(e, ...one) !== null && endsOn(e, ...other) !== null);
  expect(w, `a wire runs from ${one.join('.')} to ${other.join('.')}: ${JSON.stringify(edges)}`).toBeGreaterThanOrEqual(0);
  return w;
}

const copy = (v: JsonObject): JsonObject => JSON.parse(JSON.stringify(v)) as JsonObject;

export function asWritten(derived: JsonObject): JsonObject {
  const { layer: _layer, ...own } = copy(derived);
  return own;
}

function replacedIn(v: JsonValue, binding: string, by: string): JsonValue {
  if (typeof v === 'string') return v.split(binding).join(by);
  if (Array.isArray(v)) return v.map((x) => replacedIn(x, binding, by));
  if (isObject(v)) return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, replacedIn(x, binding, by)]));
  return v;
}

export function rebound(derived: JsonObject, binding: string, by: string): JsonObject {
  const before = JSON.stringify(derived);
  expect(before.includes(binding), `${String(derived['id'])} holds what it reads as the string ${binding}: ${before.slice(0, 1500)}`).toBe(true);
  return asWritten(replacedIn(derived, binding, by) as JsonObject);
}

export function withPortMoved(derived: JsonObject, w: number, end: 'a' | 'b', port: string): JsonObject {
  const own = asWritten(derived);
  obj(arr(obj(obj(own['params'], 'params')['graph'], 'graph')['edges'], 'edges')[w], `edge ${w}`)[`${end}_port`] = port;
  return own;
}

export function brokenOut(doc: JsonObject, items: Record<string, JsonObject>): JsonObject {
  const out = copy(doc);
  const all = obj(out['items'], 'items');
  const diagram = obj(all[DIAGRAM], DIAGRAM);
  diagram['broken_out'] = Object.keys(items).sort();
  for (const [id, item] of Object.entries(items)) all[id] = item;
  return out;
}
