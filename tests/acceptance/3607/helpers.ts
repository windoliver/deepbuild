import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { expect } from 'vitest';
import { entry, index, type Part } from '../1181/circuits.ts';
import { onHost, type Program } from '../190/helpers.ts';
import type { Fix } from '../3604/circuits.ts';
import { INTERFACE, circuitLib, layout, nums, playbackCall, played, refPiece, type Arrays, type Link } from '../3604/helpers.ts';
import { circuitProgram, writesOf } from '../3604/programs.ts';
import { REPO, SESSION, arr, binOf, isObject, num, obj, putEvidence, runShow, scenario, show, str, type JsonObject, type JsonValue } from '../535/helpers.ts';

export { entry, index, type Fix, type Part };

export const AC = {
  1: 'AC1 #3607.512ca432', 2: 'AC2 #3607.cefb0d2c', 3: 'AC3 #3607.ac62a1f8', 4: 'AC4 #3607.b437c845', 5: 'AC5 #3607.811d1cd9',
  6: 'AC6 #3607.98d37d51', 7: 'AC7 #3607.e5bf416e', 8: 'AC8 #3607.726c5f11', 9: 'AC9 #3607.de63295b',
} as const;
export const PACK = { id: 'deepbuild/circuit', version: '2.1.0', dir: join(REPO, 'packs', 'circuit-2.1.0') } as const;
export const PACK_AT = `${PACK.id}@${PACK.version}`;
export const KIND = 'circuit.diagram@1';
export const LADDER = 'ladder';
export const LOGIC = 'power';
export const DIAGRAM = 'diagram';
export const WIRING = `${DIAGRAM}.wiring`;
export const RATE = 100;
export const FLICKS = 705_600_000;
export const at = (k: number, rate = RATE): number => (k * FLICKS) / rate;
export const docId = (n: number): string => `01JB3607D${String(n).padStart(17, '0')}`;
export const derivedId = (step: string, i: number): string => `${DIAGRAM}.${step}.${i}`;

const V = 230;
const mains: Part = { id: 'mains', kind: 'source_ac', from: 'live', to: 'neutral', v_rms: V, f: 50 };
const load = (id: string, from: string, to: string, p: JsonValue): Part => ({ id, kind: 'load', from, to, p_rated: p, v_rated: V });
const breaker = (id: string, from: string, to: string, rating: number, curve: string): Part => ({ id, kind: 'breaker', from, to, rating, curve, reset_by: 'reset' });
const changeover = (id: string, common: string, a: string, b: string, by: string): Part => ({ id, kind: 'changeover', common, a, b, at_b_by: by });

export const LAMP_ON = 20;
export const LAMP: Fix = {
  item: LOGIC, rate: RATE, inputs: ['sw'], steps: 60, track: [entry('sw', LAMP_ON, RATE, 1, 1)],
  circuit: { nodes: ['neutral', 'live', 'lamp_in'], parts: [mains, { id: 'sw', kind: 'switch', from: 'live', to: 'lamp_in', closed_by: 'sw' }, load('lamp', 'lamp_in', 'neutral', 60)] },
};
export const LAMP_PARAMS: JsonObject = { draws: { lamp: 'lamp' }, values: { lamp: 'i_rms' } };

export const PLUG_AT = 20;
export const BOARD: Fix = {
  item: LOGIC, rate: RATE, inputs: ['main_sw', 'plug', 'reset'], steps: 100,
  track: [entry('main_sw', 0, RATE, 1, 1), entry('plug', 0, RATE, 100, 2), entry('reset', 0, RATE, 1, 3), entry('plug', PLUG_AT, RATE, 18_400, 4)],
  circuit: {
    nodes: ['neutral', 'live', 'main_out', 'l_bus', 'n_bus', 'w_lights', 'w_sockets', 'w_heater', 'w_bell'],
    parts: [
      mains,
      { id: 'main', kind: 'switch', from: 'live', to: 'main_out', closed_by: 'main_sw' },
      { id: 'rcd', kind: 'rcd', live: ['main_out', 'l_bus'], neutral: ['neutral', 'n_bus'], rating: 0.03 },
      breaker('cb_lights', 'l_bus', 'w_lights', 16, 'B'), load('lights', 'w_lights', 'n_bus', 100),
      breaker('cb_sockets', 'l_bus', 'w_sockets', 16, 'B'), load('sockets', 'w_sockets', 'n_bus', { set_by: 'plug', range: [1, 20_000] }),
      breaker('cb_heater', 'l_bus', 'w_heater', 1, 'D'), load('heater', 'w_heater', 'n_bus', 3220),
      breaker('cb_bell', 'l_bus', 'w_bell', 16, 'B'), load('bell', 'w_bell', 'n_bus', 100),
    ],
  },
};
export const BOARD_PARAMS: JsonObject = { draws: { lights: 'lamp', sockets: 'socket', heater: 'heater', bell: 'bell' } };
export const RUNGS = [['cb_lights', 'lights'], ['cb_sockets', 'sockets'], ['cb_heater', 'heater'], ['cb_bell', 'bell']] as const;

export const STAIR: Fix = {
  item: LOGIC, rate: RATE, inputs: ['x1', 'x2'], steps: 100,
  track: [entry('x2', 25, RATE, 1, 1), entry('x1', 50, RATE, 1, 2), entry('x2', 75, RATE, 0, 3)],
  circuit: {
    nodes: ['neutral', 'live', 'strap_a', 'strap_b', 'lamp_in'],
    parts: [mains, changeover('top', 'live', 'strap_a', 'strap_b', 'x1'), changeover('bottom', 'lamp_in', 'strap_a', 'strap_b', 'x2'), load('lamp', 'lamp_in', 'neutral', 60)],
  },
};
export const STAIR_PARAMS: JsonObject = { draws: { lamp: 'lamp' } };
export const STAIR_STATES = [{ k: 10, x: [0, 0] }, { k: 35, x: [0, 1] }, { k: 60, x: [1, 1] }, { k: 85, x: [1, 0] }] as const;

const LICENSE: JsonObject = { id: 'CC0-1.0', terms: 'Public domain dedication.', shareable: true, credit: 'Test fixture made by the #3607 acceptance tests.' };
const SIZE = [960, 540];
const control = (name: string, top: number): JsonObject => ({ kind: 'slider', class: 'document', label: name, role: 'slider', range: [0, top], default: 0, increment: 1 });

export function diagramDoc(fix: Fix, program: Program, ref: Link, params: JsonObject = {}): JsonObject {
  const items: JsonObject[] = [
    { id: 'cam', kind: 'camera@1', name: 'Camera', order: 'a0', params: { projection: 'orthographic', target: [SIZE[0]! / 2, SIZE[1]! / 2, 0], view_width: SIZE[0]! } },
    { id: DIAGRAM, kind: KIND, name: 'The diagram', order: 'b0', params: { circuit: LOGIC, at: [40, 40], size: [SIZE[0]! - 80, SIZE[1]! - 80], ...params } },
    {
      id: LOGIC, kind: 'logic@1', name: 'The circuit', order: 'c0',
      params: {
        program: program.sha, step_rate: fix.rate, reads: fix.inputs, writes: writesOf(fix) as unknown as JsonObject, circuit: fix.circuit as unknown as JsonObject,
        budget: { fuel: 10_000_000 }, links: [ref as unknown as JsonObject],
      },
    },
  ];
  return {
    format: 1, profile: 'film', title: 'A circuit and its diagram', description: 'A circuit the logic item solves, and the diagram drawn from it.', size: SIZE, seed: 3607, camera: 'cam',
    transport: { span: `${Math.ceil(fix.steps / fix.rate)}s`, frame_rate: [60, 1] },
    requires: { modules: { graph: '^1', input: '^1', logic: '^1' } }, packs: [PACK_AT],
    controls: Object.fromEntries(fix.inputs.map((c) => [c, control(c, c === 'plug' ? 20_000 : 1)])),
    items: Object.fromEntries(items.map((i) => [String(i['id']), i])),
    assets: { circuit_program: { sha256: program.sha, license: LICENSE } },
  };
}

export function prepared(fix: Fix, evidence: string): { program: Program; ref: Link } {
  const L = circuitLib();
  layout(writesOf(fix));
  const program = circuitProgram(fix, INTERFACE);
  putEvidence(evidence, program.bytes);
  putEvidence(evidence, Buffer.from(L.assets[L.ref.asset]!, 'base64'));
  return { program, ref: L.ref };
}
export function documentOf(fix: Fix, evidence: string, params: JsonObject): JsonObject {
  const { program, ref } = prepared(fix, evidence);
  return diagramDoc(fix, program, ref, params);
}

export function showRun(evidence: string, docs: string[], calls: JsonObject[], what: string): JsonObject[] {
  expect(existsSync(join(PACK.dir, 'pack.json')), `${PACK_AT} is in the checkout at packs/circuit-2.1.0/pack.json`).toBe(true);
  const [packs, ...replies] = runShow(binOf(), { ...scenario(evidence, docs, [{ call: 'packs' }, ...calls]), packs: [{ id: PACK.id, dir: PACK.dir }] }, what);
  const row = arr(packs!['packs'], 'packs: packs').filter(isObject).find((r) => r['pack'] === PACK.id && String(r['version']) === PACK.version);
  expect(row?.['state'], `${PACK_AT} installs from packs/circuit-2.1.0: ${show(row ?? packs, 2500)}`).toBe('installed');
  return replies;
}
export const showOf = (doc: string, document: JsonObject, include: string[] = ['issues']): JsonObject =>
  ({ call: 'deep_show', session: SESSION, doc, document, include });
export const evalAt = (doc: string, fix: Fix, k: number, paths: string[], o: { texts?: boolean; pixels?: boolean } = {}): JsonObject =>
  ({ call: 'eval', doc, t: at(k, fix.rate), track: fix.track as unknown as JsonValue, paths, ...(o.texts ? { texts: true } : {}), ...(o.pixels ? { pixels: true } : {}) });
export function valuesAt(reply: JsonObject, what: string): JsonObject {
  expect(reply['outcome'], `${what} is evaluated: ${show(reply, 1500)}`).toBe('evaluated');
  return obj(reply['values'], `${what}: values`);
}
export const opacityPath = (id: string): string => `items/${id}/adjust/opacity`;
export const posPath = (id: string): string => `items/${id}/at/pos`;
export function drawn(values: JsonObject, id: string, what: string): boolean {
  const v = values[opacityPath(id)];
  expect(typeof v === 'number' && Number.isFinite(v), `${what}: ${opacityPath(id)} reads a finite number, not ${show(v ?? null)}`).toBe(true);
  return (v as number) > 0.5;
}
export function posOf(values: JsonObject, id: string, what: string): [number, number] {
  const v = arr(values[posPath(id)], `${what}: ${posPath(id)}`);
  return [num(v[0], `${what}: ${posPath(id)}[0]`), num(v[1], `${what}: ${posPath(id)}[1]`)];
}

export interface Wire { row: number; id: string; a: string; b: string; aPort: string | null; bPort: string | null }
export interface GraphNode { id: string; kind: string | null; item: string | null; w: number | null; h: number | null }
export interface Diagram { row: JsonObject; derived: Record<string, JsonObject>; params: JsonObject; nodes: GraphNode[]; wires: Wire[]; symbols: string[] }
const optional = (v: JsonValue | undefined): string | null => (typeof v === 'string' ? v : null);
const finite = (v: JsonValue | undefined): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);
export function diagramOf(shown: JsonObject, what: string): Diagram {
  const rows = arr(shown['expansions'], `${what}: expansions`).filter(isObject).filter((e) => e['instance'] === DIAGRAM);
  expect(rows.length, `${what}: the instance ${DIAGRAM} of ${KIND} expands once: ${show(shown['issues'] ?? shown, 2000)}`).toBe(1);
  const row = rows[0]!;
  expect([row['kind'], row['pack']], `${what}: ${DIAGRAM} expands as ${KIND} from ${PACK_AT}`).toEqual([KIND, PACK_AT]);
  const derived = Object.fromEntries(Object.entries(obj(row['derived'], `${what}: derived`)).map(([id, v]) => [id, obj(v, `${what}: derived ${id}`)]));
  const g = derived[WIRING];
  expect(g?.['kind'], `${what}: ${DIAGRAM} expands into the graph@1 item ${WIRING}: ${show(Object.keys(derived), 1500)}`).toBe('graph@1');
  const graph = obj(obj(g!['params'], `${what}: ${WIRING}.params`)['graph'], `${what}: ${WIRING}.params.graph`);
  const nodes = arr(graph['nodes'], `${what}: graph nodes`).map((v, i): GraphNode => {
    const n = obj(v, `${what}: node ${i}`);
    return { id: str(n['id'], `${what}: node ${i}.id`), kind: optional(n['kind']), item: optional(n['item']), w: finite(n['w']), h: finite(n['h']) };
  });
  const wires = arr(graph['edges'], `${what}: graph edges`).map((v, i): Wire => {
    const e = obj(v, `${what}: edge ${i}`);
    return { row: i, id: str(e['id'], `${what}: edge ${i}.id`), a: str(e['a'], `${what}: edge ${i}.a`), b: str(e['b'], `${what}: edge ${i}.b`), aPort: optional(e['a_port']), bPort: optional(e['b_port']) };
  });
  const symbols = Object.keys(derived).filter((id) => new RegExp(`^${DIAGRAM}\\.symbol\\.\\d+$`).test(id)).sort((x, y) => Number(x.split('.').pop()) - Number(y.split('.').pop()));
  return { row, derived, params: obj(g!['params'], `${what}: ${WIRING}.params`), nodes, wires, symbols };
}
export const junctions = (d: Diagram): GraphNode[] => d.nodes.filter((n) => n.kind === 'junction');
export const symbolOf = (fix: Fix, part: string): string => derivedId('symbol', index(fix.circuit, part));

export function terminals(p: Part): [string, string][] {
  const pair = (name: string): [string, string] => [String((p[name] as JsonValue[])[0]), String((p[name] as JsonValue[])[1])];
  switch (p.kind) {
    case 'meter': case 'wire': return [];
    case 'changeover': return [['common', String(p['common'])], ['a', String(p['a'])], ['b', String(p['b'])]];
    case 'rcd': case 'transformer': {
      const [x, y] = p.kind === 'rcd' ? ['live', 'neutral'] : ['primary', 'secondary'];
      const [x0, x1] = pair(x!), [y0, y1] = pair(y!);
      return [[`${x}.0`, x0], [`${x}.1`, x1], [`${y}.0`, y0], [`${y}.1`, y1]];
    }
    default: return [['from', String(p['from'])], ['to', String(p['to'])]];
  }
}
export function wiringProblems(fix: Fix, d: Diagram, what: string): string[] {
  const out: string[] = [];
  const parts = fix.circuit.parts;
  const atNode = new Map<string, string[]>();
  for (const p of parts) for (const [port, node] of terminals(p)) atNode.set(node, [...(atNode.get(node) ?? []), `${p.id}:${port}`]);
  const wantDirect = [...atNode.values()].filter((ts) => ts.length === 2).map((ts) => [...ts].sort().join(' ~ ')).sort();
  const wantJoined = [...atNode.values()].filter((ts) => ts.length >= 3).map((ts) => [...ts].sort().join(' ~ ')).sort();
  const shown = parts.map((p) => p.id);
  const byId = new Map(d.nodes.map((n) => [n.id, n]));
  const partNodes = d.nodes.filter((n) => n.kind !== 'junction');
  if (JSON.stringify(partNodes.map((n) => n.id).sort()) !== JSON.stringify([...shown].sort())) out.push(`${what}: the graph's part nodes are ${show(partNodes.map((n) => n.id))}, not one each for ${show(shown)}`);
  for (const p of parts) {
    const n = byId.get(p.id);
    if (n && n.item !== symbolOf(fix, p.id)) out.push(`${what}: ${p.id}'s node is drawn by ${String(n.item)}, not ${symbolOf(fix, p.id)}`);
  }
  if (JSON.stringify(d.symbols) !== JSON.stringify(parts.map((p) => symbolOf(fix, p.id)))) out.push(`${what}: the symbols are ${show(d.symbols)}, not one a part`);
  const end = (node: string, port: string | null): string => (byId.get(node)?.kind === 'junction' ? `junction ${node}` : `${node}:${String(port)}`);
  const direct: string[] = [];
  const joined = new Map<string, string[]>();
  for (const w of d.wires) {
    const [x, y] = [end(w.a, w.aPort), end(w.b, w.bPort)];
    if (x.startsWith('junction ') && y.startsWith('junction ')) out.push(`${what}: the wire ${w.id} runs from junction to junction`);
    else if (x.startsWith('junction ')) joined.set(x, [...(joined.get(x) ?? []), y]);
    else if (y.startsWith('junction ')) joined.set(y, [...(joined.get(y) ?? []), x]);
    else direct.push([x, y].sort().join(' ~ '));
  }
  const gotJoined = [...joined.values()].map((ts) => [...ts].sort().join(' ~ ')).sort();
  if (JSON.stringify(direct.sort()) !== JSON.stringify(wantDirect)) out.push(`${what}: the direct wires join ${show(direct)}, not the circuit's two-terminal nodes ${show(wantDirect)}`);
  if (JSON.stringify(gotJoined) !== JSON.stringify(wantJoined)) out.push(`${what}: the junctions join ${show(gotJoined)}, not the circuit's nodes of three or more terminals ${show(wantJoined)}`);
  if (junctions(d).length !== wantJoined.length) out.push(`${what}: ${junctions(d).length} junctions, not ${wantJoined.length}`);
  return out;
}
export const wiresOf = (d: Diagram, part: string): Wire[] => d.wires.filter((w) => w.a === part || w.b === part);
export const arrowOf = (w: Wire): string => derivedId('arrow', w.row);

export function solved(fix: Fix): Map<number, Arrays> {
  const L = circuitLib();
  const steps = Array.from({ length: fix.steps }, (_, k) => k);
  const [reply] = onHost([playbackCall(refPiece(L, [fix]), fix, steps)]);
  return played(reply!, LOGIC);
}
export const onOf = (s: Map<number, Arrays>, k: number): number[] => nums(s.get(k), 'on');
export function firstOff(s: Map<number, Arrays>, fix: Fix, part: string, from = 0): number | null {
  const i = index(fix.circuit, part);
  for (let k = from; k < fix.steps; k++) if (onOf(s, k)[i] === 0) return k;
  return null;
}
export function changesOf(s: Map<number, Arrays>, fix: Fix): number[] {
  const out = [0];
  for (let k = 1; k < fix.steps; k++) if (JSON.stringify(onOf(s, k)) !== JSON.stringify(onOf(s, k - 1))) out.push(k);
  return out;
}

export function holding(item: JsonObject, binding: string, what: string): void {
  expect(JSON.stringify(item).includes(binding), `${what}: the derived item holds its binding ${binding}: ${show(item, 1500)}`).toBe(true);
}
export function rebound(item: JsonObject, from: string, to: string): JsonObject {
  return JSON.parse(JSON.stringify(item).split(from).join(to)) as JsonObject;
}
export function brokenOut(document: JsonObject, own: Record<string, JsonObject>): JsonObject {
  const items = obj(document['items'], 'items');
  const instance = obj(items[DIAGRAM], DIAGRAM);
  return { ...document, items: { ...items, [DIAGRAM]: { ...instance, broken_out: Object.keys(own) }, ...Object.fromEntries(Object.entries(own).map(([id, it]) => [id, { ...it, id }])) } };
}
