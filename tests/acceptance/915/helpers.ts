import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect } from 'vitest';
import { REPO, arr, brief, field, isObject, obj, refusalsOf, run, scenarioOf, show, type JsonObject, type JsonValue, type Row } from '../405/helpers.ts';
import { names, numbersIn, ruleOf } from '../902/helpers.ts';

export {
  FULL, REPO, TIMEOUT, arr, brief, claimId, claimOf, field, inconclusive, isObject, judgeLimit, load, none, obj, presented, raised, refusalsOf, reqId, rowOf, show,
  useBuilds, useFolders, verdict, type JsonObject, type JsonValue, type Row,
} from '../405/helpers.ts';
export { names, numbersIn, ruleOf } from '../902/helpers.ts';
export { KIT_RULES, apng, kitProblems, layoutsListed } from '../227/helpers.ts';

export const AC = {
  1: '#915.19b56d69', 2: '#915.2eea8075', 3: '#915.19e06746', 4: '#915.3c1cd792',
  5: '#915.ce4ec90a', 6: '#915.726c5f11', 7: '#915.46c63c3a', 8: '#915.1b6d99d8',
} as const;
export const FLOW = { id: 'deepbuild/flow', version: '1.0.0', dir: join(REPO, 'packs', 'flow-1.0.0') } as const;
export const FLOW_AT = `${FLOW.id}@${FLOW.version}`;
export const KIND = 'flow.sankey@1';
export const BALANCE = 'flow.balance';
export const SANKEY = 'sankey';
export const INSTANCE = 'flows';
export const SCALE = 2;
export const NEAR = 0.5;
export const FLICKS = 705_600_000;
export const fl = (s: number): number => Math.round(s * FLICKS);
export const SPAN_S = 3;
export const KIND_RULES_CHECK: JsonObject = { kind: 'kind_rules' };
export const KIND_LIST: JsonObject = { call: 'deep_kinds', op: 'list', registry: 'kind@1' };
export const docId = (n: number): string => `01JB915D${String(n).padStart(18, '0')}`;

export function flowManifest(): JsonObject {
  const path = join(FLOW.dir, 'pack.json');
  expect(existsSync(path), 'the first-party flow pack is in the checkout at packs/flow-1.0.0/pack.json (README: The flow pack)').toBe(true);
  return obj(JSON.parse(readFileSync(path, 'utf8')) as JsonValue, 'packs/flow-1.0.0/pack.json');
}

export function flowRun(bin: string, evidence: string, docs: readonly string[], claims: JsonObject, calls: JsonObject[]): JsonObject[] {
  flowManifest();
  const scenario = { ...scenarioOf(evidence, docs, claims, [{ call: 'packs' }, ...calls]), packs: [{ id: FLOW.id, dir: FLOW.dir }] };
  const [packs, ...replies] = run(bin, scenario);
  const row = arr(packs!['packs'], 'packs: packs').filter(isObject).find((r) => r['pack'] === FLOW.id && String(r['version']) === FLOW.version);
  expect(row?.['state'], `${FLOW_AT} installs from packs/flow-1.0.0: ${brief(row ?? packs!, 2500)}`).toBe('installed');
  return replies;
}

export interface Values { lamp: number; light: number; thermal: number }
export const LAMP: Values = { lamp: 60, light: 6, thermal: 54 };
export const NODES = ['lamp', 'light', 'thermal'] as const;
export interface Edge { id: string; a: string; b: string }
export const EDGES: readonly Edge[] = [{ id: 'shine', a: 'lamp', b: 'light' }, { id: 'heat', a: 'lamp', b: 'thermal' }];
export const SOURCE = 'lamp';
export const LIGHT_EDGE = 'shine';
export const nodeValue = (row: number): string => `items/${INSTANCE}/params/graph/nodes/${row}/value`;
export const edgeValue = (row: number): string => `items/${INSTANCE}/params/graph/edges/${row}/value`;

export function lampGraph(v: Values, typedWidth?: number): JsonObject {
  return {
    nodes: [{ id: 'lamp', w: 12, h: 12, value: v.lamp }, { id: 'light', w: 12, h: 12 }, { id: 'thermal', w: 12, h: 12 }],
    edges: [
      { id: 'shine', a: 'lamp', b: 'light', value: v.light, ...(typedWidth === undefined ? {} : { width: typedWidth }) },
      { id: 'heat', a: 'lamp', b: 'thermal', value: v.thermal },
    ],
  };
}
export function flowsItem(graph: JsonObject, store?: Record<string, number>): JsonObject {
  return {
    id: INSTANCE, kind: KIND, name: 'Where the lamp\'s power goes', order: 'b0', at: { pos: [160, 60, 0] },
    params: { graph, flow: { unit: 'W', scale: SCALE, ...(store ? { store } : {}) }, layout: { algo: SANKEY, seed: 915 } },
  };
}
export interface Extra { controls?: JsonObject; drivers?: JsonObject; data?: JsonObject; items?: JsonObject[] }
export function film(title: string, flows: JsonObject, o: Extra = {}): JsonObject {
  const items: JsonObject[] = [
    { id: 'cam', kind: 'camera@1', name: 'Camera', order: 'a0', params: { projection: 'orthographic', target: [320, 180, 0], view_width: 640 } },
    flows, ...(o.items ?? []),
  ];
  return {
    format: 1, profile: 'film', seed: 915, title, description: `${title}: a document of the flow diagram acceptance suite.`, size: [640, 360], camera: 'cam',
    transport: { span: `${SPAN_S}s`, frame_rate: [30, 1] }, requires: { modules: { graph: '^1', ...(o.controls ? { input: '^1' } : {}) } }, packs: [FLOW_AT],
    items: Object.fromEntries(items.map((i) => [String(i['id']), i])),
    ...(o.controls ? { controls: o.controls } : {}), ...(o.drivers ? { drivers: o.drivers } : {}), ...(o.data ? { data: o.data } : {}),
  };
}
export const lampFilm = (title: string, v: Values = LAMP, o: { store?: Record<string, number>; typedWidth?: number } = {}): JsonObject =>
  film(title, flowsItem(lampGraph(v, o.typedWidth), o.store));

export const SLIDER = 'input';
export const SAMPLES = 61;
export const sampleAt = (k: number): number => fl((k + 0.5) / 30);
export const TRACK: JsonObject[] = Array.from({ length: SAMPLES }, (_, k) => ({ t: fl(k / 30), seq: 0, control: SLIDER, value: k, writer: 'you' }));
export function sliderFilm(title: string, labels: JsonObject[] = []): JsonObject {
  const read = { v: `controls/${SLIDER}/value` };
  return film(title, flowsItem(lampGraph({ lamp: 0, light: 0, thermal: 0 })), {
    items: labels,
    controls: { [SLIDER]: { kind: 'slider', class: 'document', label: 'Lamp input', role: 'slider', range: [0, 60], default: 0, increment: 1 } },
    drivers: {
      lamp_input: { target: nodeValue(0), expr: 'v', vars: read },
      light_share: { target: edgeValue(0), expr: '0.1 * v', vars: read },
      thermal_share: { target: edgeValue(1), expr: '0.9 * v', vars: read },
    },
  });
}

export const counter = (row: string): JsonObject => ({ counter: { source: `items/${INSTANCE}#${row}/value`, tabular: true, format: { unit: 'W', precision: 0, group: 'none' } } });
export const label = (id: string, text: JsonObject | string, pos: [number, number], order: string): JsonObject =>
  ({ id, kind: 'text@1', name: id, order, at: { pos: [...pos, 0] }, params: { text, size: 14, box: { w: 80, h: 20 }, widest: '88 W' } });
export function sourcedFilm(title: string, labels: JsonObject[]): JsonObject {
  const from = (name: string): JsonObject => ({ v: `data/${name}` });
  return film(title, flowsItem(lampGraph({ lamp: 0, light: 0, thermal: 0 })), {
    items: labels,
    data: {
      lamp_input: { value: LAMP.lamp, source: 'the rating plate on the lamp' },
      light_out: { value: LAMP.light, source: 'a light meter at the lamp' },
      thermal_out: { value: LAMP.thermal, source: 'the rating plate less the light measured' },
    },
    drivers: {
      lamp_input: { target: nodeValue(0), expr: 'v', vars: from('lamp_input') },
      light_out: { target: edgeValue(0), expr: 'v', vars: from('light_out') },
      thermal_out: { target: edgeValue(1), expr: 'v', vars: from('thermal_out') },
    },
  });
}

export function derivedGraph(shown: JsonObject, what: string): string {
  const rows = arr(shown['expansions'], `${what}: the reply's expansions`).filter(isObject).filter((e) => e['instance'] === INSTANCE);
  expect(rows.length, `${what}: the instance ${INSTANCE} of ${KIND} expands once: ${brief(shown, 2000)}`).toBe(1);
  const derived = obj(rows[0]!['derived'], `${what}: ${INSTANCE}'s derived items`);
  const graphs = Object.entries(derived).filter(([, item]) => isObject(item) && item['kind'] === 'graph@1').map(([id]) => id);
  expect(graphs.length, `${what}: ${INSTANCE} expands into one graph@1 item, which draws it: ${brief(derived, 1500)}`).toBe(1);
  return graphs[0]!;
}
let learned: string | undefined;
export function graphItemOf(bin: string, evidence: string): string {
  if (learned !== undefined) return learned;
  const doc = docId(999);
  const [shown] = flowRun(bin, evidence, [doc], {}, [show(doc, lampFilm('The lamp'))]);
  learned = derivedGraph(shown!, 'the lamp graph');
  return learned;
}
export const pathOf = (graph: string): string => `items/${graph}/path`;
export const evalCall = (doc: string, t: number, paths: string[], o: { track?: JsonObject[]; hash?: boolean; texts?: boolean } = {}): JsonObject =>
  ({ call: 'eval', doc, t, paths, ...(o.track ? { track: o.track } : {}), ...(o.hash ? { data_hash: true } : {}), ...(o.texts ? { texts: true } : {}) });
export function valuesOf(reply: JsonObject, what: string): JsonObject {
  expect(reply['outcome'], `${what} is evaluated: ${brief(reply, 1500)}`).toBe('evaluated');
  return obj(reply['values'], `${what}: values`);
}
export function dataHashOf(reply: JsonObject, what: string): string {
  expect(reply['outcome'], `${what} is evaluated: ${brief(reply, 1500)}`).toBe('evaluated');
  const h = reply['data_hash'];
  expect(typeof h === 'string' && /^[0-9a-f]{32,}$/.test(h), `${what}: data_hash is a hex digest, got ${brief(h)}`).toBe(true);
  return h as string;
}

export type Box = [number, number, number, number];
export interface End { x: number; y0: number; y1: number }
export interface Band { from: End; to: End; text: string }
export interface Drawing { boxes: Box[]; bands: Band[]; d: string }
const TOKEN = /[A-Za-z]|[-+]?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?/g;
export function drawingOf(value: JsonValue | undefined, what: string): Drawing {
  expect(typeof value, `${what}: the path the graph draws in the frame is a string: ${brief(value)}`).toBe('string');
  const d = value as string;
  expect(/nan|inf/i.test(d), `${what}: the path holds no NaN or infinite number: ${d.slice(0, 600)}`).toBe(false);
  const boxes: Box[] = [];
  const bands: Band[] = [];
  for (const sub of d.split(/(?=M)/).map((s) => s.trim()).filter((s) => s !== '')) {
    const tokens = sub.match(TOKEN) ?? [];
    const anchors: [number, number][] = [];
    const ops: string[] = [];
    let k = 0;
    while (k < tokens.length) {
      const op = tokens[k++]!;
      expect(['M', 'L', 'C', 'Z'].includes(op), `${what}: the path holds the command ${op}; a graph draws in absolute M, L, C and Z (README: The drawing): ${sub.slice(0, 300)}`).toBe(true);
      ops.push(op);
      const take = op === 'C' ? 6 : op === 'Z' ? 0 : 2;
      const n = tokens.slice(k, k + take).map(Number);
      expect(n.length === take && n.every(Number.isFinite), `${what}: ${op} takes ${take} numbers: ${sub.slice(0, 300)}`).toBe(true);
      k += take;
      if (take) anchors.push([n[take - 2]!, n[take - 1]!]);
      while (op !== 'Z' && k < tokens.length && !/[A-Za-z]/.test(tokens[k]!)) {
        const more = tokens.slice(k, k + take).map(Number);
        expect(more.length === take && more.every(Number.isFinite), `${what}: ${op} takes ${take} numbers: ${sub.slice(0, 300)}`).toBe(true);
        ops.push(op === 'M' ? 'L' : op);
        anchors.push([more[take - 2]!, more[take - 1]!]);
        k += take;
      }
    }
    if (ops.at(-1) !== 'Z') continue;
    if (ops.join('') === 'MLLLZ') {
      const [p0, p1, p2, p3] = anchors as [[number, number], [number, number], [number, number], [number, number]];
      if (p1[1] === p0[1] && p2[0] === p1[0] && p3[1] === p2[1] && p3[0] === p0[0]) { boxes.push([p0[0], p0[1], p1[0] - p0[0], p2[1] - p0[1]]); continue; }
    }
    if (!ops.includes('C')) continue;
    const xs = anchors.map((p) => p[0]);
    const endAt = (x: number): End => {
      const ys = anchors.filter((p) => Math.abs(p[0] - x) <= 1e-6).map((p) => p[1]);
      return { x, y0: Math.min(...ys), y1: Math.max(...ys) };
    };
    bands.push({ from: endAt(Math.min(...xs)), to: endAt(Math.max(...xs)), text: sub.slice(0, 200) });
  }
  return { boxes, bands, d };
}
export function placedNodes(drawing: Drawing, ids: readonly string[], what: string): Record<string, Box> {
  const sorted = [...ids].sort((p, q) => Buffer.compare(Buffer.from(p), Buffer.from(q)));
  expect(drawing.boxes.length, `${what}: the graph draws one box a node, ${sorted.length}; its path holds ${drawing.boxes.length}: ${drawing.d.slice(0, 600)}`).toBe(sorted.length);
  return Object.fromEntries(sorted.map((id, k) => [id, drawing.boxes[k]!]));
}
const within = (v: number, lo: number, hi: number): boolean => v >= lo - NEAR && v <= hi + NEAR;
const onSide = (end: End, x: number, b: Box): boolean => Math.abs(end.x - x) <= NEAR && within(end.y0, b[1], b[1] + b[3]) && within(end.y1, b[1], b[1] + b[3]);
export const span = (end: End): number => end.y1 - end.y0;
export interface Bands { edges: Record<string, Band>; inflow: Record<string, Band>; stray: Band[] }
export function bandsOf(drawing: Drawing, nodes: Record<string, Box>, edges: readonly Edge[], sources: readonly string[]): Bands {
  const out: Bands = { edges: {}, inflow: {}, stray: [] };
  for (const band of drawing.bands) {
    const edge = edges.find((e) => nodes[e.a] && nodes[e.b] && onSide(band.from, nodes[e.a]![0] + nodes[e.a]![2], nodes[e.a]!) && onSide(band.to, nodes[e.b]![0], nodes[e.b]!));
    const source = sources.find((s) => nodes[s] && onSide(band.to, nodes[s]![0], nodes[s]!) && band.from.x < nodes[s]![0] - NEAR);
    if (edge && !out.edges[edge.id]) out.edges[edge.id] = band;
    else if (!edge && source && !out.inflow[source]) out.inflow[source] = band;
    else out.stray.push(band);
  }
  return out;
}
export function widthProblems(band: Band | undefined, want: number, what: string): string[] {
  if (!band) return want > NEAR ? [`${what}: no band is drawn; its value × ${SCALE} px is ${want} px`] : [];
  return [band.from, band.to].filter((end) => !(Math.abs(span(end) - want) <= NEAR)).map((end) => `${what}: the band is ${span(end)} px wide at x ${end.x}, not its value × ${SCALE} px = ${want} px within ${NEAR} px (${band.text})`);
}

export function namesId(entry: JsonObject, id: string): boolean {
  const { what: _what, fix: _fix, close: _close, actual, ...rest } = entry;
  const held = (v: JsonValue | undefined): boolean => v === id || (Array.isArray(v) && v.includes(id)) || (isObject(v) && v['id'] === id);
  return names(rest, id) || (isObject(actual) && Object.values(actual).some(held));
}
export function namesEdge(entry: JsonObject, edge: string, row: number): boolean {
  return namesId(entry, edge) || new RegExp(`^items/[^/]+/params/graph/edges/${row}(/|$)`).test(String(field(entry, 'path') ?? ''));
}
export function entriesOf(shown: JsonObject, row?: Row): JsonObject[] {
  const issues = Array.isArray(shown['issues']) ? shown['issues'].filter(isObject) : [];
  return [...issues, ...(row ? [...row.issues.map((i) => i.raw), ...refusalsOf(row)] : [])];
}
export const errorsOf = (entries: JsonObject[]): JsonObject[] => entries.filter((e) => e['severity'] === 'error' || e['severity'] === undefined);
export const gapOf = (entry: JsonObject, gap: number): boolean => numbersIn(Object.fromEntries(Object.entries(entry).filter(([k]) => !['what', 'fix', 'close'].includes(k)))).some((x) => Math.abs(Math.abs(x) - gap) <= 1e-6);
export function timeOf(entry: JsonObject): number | null {
  for (const key of ['t', 'time', 'at']) {
    const v = field(entry, key);
    if (typeof v === 'number' && Number.isFinite(v)) return v;
    if (typeof v === 'string') { const m = /^(\d+(?:\.\d+)?)s$/.exec(v.trim()); if (m) return fl(Number(m[1])); }
  }
  return null;
}
export const isRule = (entry: JsonObject, rule: string): boolean => ruleOf(entry) === rule;
export const plain = (t: string): string => t.replace(/[\s\u00a0\u2009\u202f]+/g, ' ').trim();
