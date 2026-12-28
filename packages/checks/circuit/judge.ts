import type { CheckResult, Failure } from '@deepbuild/conformance';
import type { Code } from './codes.ts';

export const KIND = 'circuit.drawn';
const FLICKS = 705_600_000;
const CARRIES = 1e-9;
const SHOWN = 0.5;
const TOUCH = 1;
const SWITCHED = new Set(['switch', 'connector', 'fuse', 'breaker', 'rcd', 'fault']);

export interface Input { doc?: unknown; diagram?: unknown; track?: unknown; steps?: unknown }
export interface Query { paths?: string[]; at?: string[]; track?: unknown[]; what?: 'logic'; items?: string[]; steps?: number[] }
export interface Reply { values?: Record<string, unknown>; keys?: Record<string, unknown>; logic?: unknown; code?: unknown }
export interface Found { code: Code; [field: string]: unknown }
export interface Change { step: number; t: number }
interface Shown { diagram: string; changes: Change[]; found: Found[] }
export interface DrawnResult extends CheckResult { circuit: Shown }

type Obj = Record<string, unknown>;
interface Part { id: string; kind: string; at: number; raw: Obj }
interface Node { id: string; kind: string; item: string }
interface Edge { row: number; id: string; a: string; b: string; aPort: string; bPort: string }
type Box = [number, number, number, number];
type Arrays = Record<string, number[]>;

const isObject = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v);
const text = (v: unknown): string => (typeof v === 'string' ? v : '');
const whole = (v: unknown): v is number => Number.isSafeInteger(v) && (v as number) >= 0;
const failure = (message: string, assertion: boolean): Failure => ({ test: KIND, file: '', line: 0, stack: null, assertion, message });

function terminals(p: Part): [string, string][] {
  const pairs = (x: string, y: string): [string, string][] =>
    [x, y].flatMap((name) => (Array.isArray(p.raw[name]) ? (p.raw[name] as unknown[]).map((n, k): [string, string] => [`${name}.${k}`, text(n)]) : []));
  switch (p.kind) {
    case 'meter': case 'wire': return [];
    case 'changeover': return ['common', 'a', 'b'].map((port): [string, string] => [port, text(p.raw[port])]);
    case 'rcd': return pairs('live', 'neutral');
    case 'transformer': return pairs('primary', 'secondary');
    default: return ['from', 'to'].map((port): [string, string] => [port, text(p.raw[port])]);
  }
}

function through(p: Part, port: string, arrays: Arrays): number {
  const read = (name: string): number => arrays[name]?.[p.at] ?? 0;
  const [rms, on] = [read('i_rms'), read('on')];
  if (p.kind === 'changeover') return port === 'common' ? rms : port === 'a' ? (on === 1 ? rms : 0) : port === 'b' ? (on === 2 ? rms : 0) : 0;
  if ((p.kind === 'rcd' && port.startsWith('neutral')) || (p.kind === 'transformer' && port.startsWith('secondary'))) return read('i2_rms');
  return rms;
}

function crosses([x0, y0, x1, y1]: Box, [px, py]: [number, number], [qx, qy]: [number, number]): boolean {
  let [lo, hi] = [0, 1];
  const [dx, dy] = [qx - px, qy - py];
  const edges: [number, number][] = [[-dx, px - (x0 + TOUCH)], [dx, x1 - TOUCH - px], [-dy, py - (y0 + TOUCH)], [dy, y1 - TOUCH - py]];
  for (const [p, q] of edges) {
    if (p === 0) {
      if (q < 0) return false;
      continue;
    }
    const r = q / p;
    if (p < 0) lo = Math.max(lo, r);
    else hi = Math.min(hi, r);
    if (lo > hi) return false;
  }
  return hi - lo > 0;
}

const overlaps = (a: Box, b: Box): boolean => a[0] < b[2] - TOUCH && b[0] < a[2] - TOUCH && a[1] < b[3] - TOUCH && b[1] < a[3] - TOUCH;

function said(f: Found): string {
  switch (f.code) {
    case 'circuit.drawn.symbol': return f['node'] !== undefined ? `the symbol of ${String(f['node'])} draws no part of the circuit` : `the part ${String(f['part'])} has ${String(f['symbols'])} symbols`;
    case 'circuit.drawn.wire': return f['wire'] !== undefined ? `the wire ${String(f['wire'])} joins the nodes ${(f['nodes'] as string[]).join(' and ')}` : `the node ${(f['nodes'] as string[]).join()} isn't joined by drawn wire at ${(f['terminals'] as string[]).join(', ')}`;
    case 'circuit.drawn.through': return `the wire ${String(f['wire'])} runs through the symbol of ${String(f['part'])}`;
    case 'circuit.drawn.overlap': return `the symbols of ${(f['parts'] as string[]).join(' and ')} overlap`;
    case 'circuit.drawn.state': return `at step ${String(f['step'])} ${String(f['part'])} draws ${String(f['drawn'])} while its on reads ${String(f['on'])}`;
    case 'circuit.drawn.arrow': return `at step ${String(f['step'])} the wire ${String(f['wire'])} ${f['drawn'] ? 'draws an arrow and carries no current' : 'carries current and draws no arrow'}`;
  }
}

export function* circuitDrawn(input: Input): Generator<Query, DrawnResult, Reply> {
  const shown: Shown = { diagram: text(input.diagram), changes: [], found: [] };
  const track = input.track === undefined ? [] : input.track;
  const keys = new Set<string>();
  const ended = (outcome: CheckResult['outcome'], message: string): DrawnResult =>
    ({ outcome, testsRun: 0, failures: [failure(message, false)], evidence: [...keys], read: [], mask: null, circuit: shown });
  const wrong = typeof input.doc !== 'string' || !/@\d+$/.test(input.doc) ? 'names no doc as <doc>@<rev>'
    : !shown.diagram ? 'names no diagram'
      : !Array.isArray(track) ? 'gives a track that isn\'t a list of entries'
        : input.steps !== undefined && !(whole(input.steps) && input.steps > 0) ? 'gives steps that aren\'t a whole number above 0' : undefined;
  if (wrong !== undefined || !Array.isArray(track)) return ended('ran_nothing', `${KIND}'s input ${wrong}`);
  const values = (reply: Reply, path: string): unknown[] => {
    for (const k of Array.isArray(reply.keys?.[path]) ? reply.keys[path] : []) if (typeof k === 'string') keys.add(k);
    const v = reply.values?.[path];
    return Array.isArray(v) ? v : [];
  };
  const value = (reply: Reply, path: string): unknown => values(reply, path)[0] ?? null;
  const blocked = (message: string): DrawnResult => ended('missing', `BLOCKED: ${message}`);
  const found = (f: Found): void => { shown.found.push(f); };
  const item = (id: string, field: string): string => `items/${id}/${field}`;
  const pos = (v: unknown): [number, number] => (Array.isArray(v) && typeof v[0] === 'number' && typeof v[1] === 'number' ? [v[0], v[1]] : [0, 0]);

  const diagram = shown.diagram;
  const wiring = `${diagram}.wiring`;
  const asked = [item(diagram, 'params/circuit'), item(diagram, 'params/arrows'), item(diagram, 'at/pos'), item(wiring, 'params/graph'), item(wiring, 'at/pos'), item(wiring, 'routes'), item(diagram, 'params/parts')];
  const first = yield { paths: asked, track };
  const logic = text(value(first, asked[0]!));
  if (!logic) return blocked(`${diagram} names no circuit in ${input.doc}: the diagram is a circuit.diagram@1 instance`);
  const arrows = value(first, asked[1]!) !== false;
  const graph = value(first, asked[3]!);
  if (!isObject(graph) || !Array.isArray(graph['nodes']) || !Array.isArray(graph['edges'])) return blocked(`${wiring} holds no graph in ${input.doc}`);
  const [ix, iy] = pos(value(first, asked[2]!));
  const [gx, gy] = pos(value(first, asked[4]!));
  const routes = value(first, asked[5]!);
  const listed = value(first, asked[6]!);
  const nodes: Node[] = graph['nodes'].filter(isObject).map((n) => ({ id: text(n['id']), kind: text(n['kind']), item: text(n['item']) }));
  const edges: Edge[] = graph['edges'].filter(isObject).map((e, row) => ({ row, id: text(e['id']), a: text(e['a']), b: text(e['b']), aPort: text(e['a_port']), bPort: text(e['b_port']) }));
  const symbols = nodes.filter((n) => n.kind !== 'junction');

  const circuitPath = item(logic, 'params/circuit');
  const ratePath = item(logic, 'params/step_rate');
  const second = yield { paths: [circuitPath, ratePath, ...symbols.filter((n) => n.item).map((n) => item(n.item, 'bounds'))], track };
  const circuit = value(second, circuitPath);
  const rate = value(second, ratePath);
  if (!isObject(circuit) || !Array.isArray(circuit['parts'])) return blocked(`${logic}, the item ${diagram} names, holds no circuit in ${input.doc}`);
  if (typeof rate !== 'number' || !(rate > 0)) return blocked(`${logic} gives no step_rate in ${input.doc}`);
  const parts: Part[] = circuit['parts'].filter(isObject).map((raw, at) => ({ id: text(raw['id']), kind: text(raw['kind']), at, raw }));
  const byId = new Map(parts.map((p) => [p.id, p]));
  const left = new Set(Array.isArray(listed) && listed.length ? parts.map((p) => p.id).filter((id) => !listed.includes(id)) : []);
  const nodeOf = new Map(parts.filter((p) => !left.has(p.id)).flatMap((p) => terminals(p).map(([port, n]): [string, string] => [`${p.id}:${port}`, n])));

  for (const p of parts) {
    const count = symbols.filter((n) => n.id === p.id && n.item).length;
    if (count !== (left.has(p.id) ? 0 : 1)) found({ code: 'circuit.drawn.symbol', part: p.id, symbols: count });
  }
  for (const n of symbols) if (!byId.has(n.id)) found({ code: 'circuit.drawn.symbol', node: n.id });

  const junction = new Set(nodes.filter((n) => n.kind === 'junction').map((n) => n.id));
  const terminalOf = (node: string, port: string): string | undefined => (nodeOf.has(`${node}:${port}`) ? `${node}:${port}` : undefined);
  const parent = new Map<string, string>();
  const root = (x: string): string => {
    while (parent.get(x) !== undefined && parent.get(x) !== x) x = parent.get(x)!;
    return x;
  };
  const join = (x: string, y: string): void => { parent.set(root(x), root(y)); };
  const spokes = new Map<string, { edge: Edge; terminal: string }[]>();
  for (const e of edges) {
    const ends = [[e.a, e.aPort], [e.b, e.bPort]] as const;
    const at = ends.map(([n, port]) => (junction.has(n) ? `junction ${n}` : terminalOf(n, port)));
    if (at.some((t) => t === undefined)) {
      found({ code: 'circuit.drawn.wire', wire: e.id, nodes: ends.map(([n, port]) => nodeOf.get(`${n}:${port}`) ?? `${n}:${port}`) });
      continue;
    }
    const [x, y] = at as string[];
    join(x!, y!);
    if (x!.startsWith('junction ') && y!.startsWith('junction ')) continue;
    if (x!.startsWith('junction ') || y!.startsWith('junction ')) {
      const [j, t] = x!.startsWith('junction ') ? [x!, y!] : [y!, x!];
      spokes.set(j, [...(spokes.get(j) ?? []), { edge: e, terminal: t }]);
      continue;
    }
    const [nx, ny] = [nodeOf.get(x!)!, nodeOf.get(y!)!];
    if (nx !== ny) found({ code: 'circuit.drawn.wire', wire: e.id, nodes: [nx, ny] });
  }
  for (const list of spokes.values()) {
    const tally = new Map<string, number>();
    for (const s of list) tally.set(nodeOf.get(s.terminal)!, (tally.get(nodeOf.get(s.terminal)!) ?? 0) + 1);
    const most = [...tally].sort((p, q) => q[1] - p[1])[0]![0];
    for (const s of list) if (nodeOf.get(s.terminal) !== most) found({ code: 'circuit.drawn.wire', wire: s.edge.id, nodes: [nodeOf.get(s.terminal)!, most] });
  }
  const atNode = new Map<string, string[]>();
  for (const [t, n] of nodeOf) atNode.set(n, [...(atNode.get(n) ?? []), t]);
  for (const [n, ts] of atNode) {
    if (ts.length < 2) continue;
    const apart = ts.filter((t) => root(t) !== root(ts[0]!));
    if (apart.length) found({ code: 'circuit.drawn.wire', nodes: [n], terminals: apart });
  }

  const boxes = new Map<string, Box>();
  for (const n of symbols) {
    const b = value(second, item(n.item, 'bounds'));
    if (Array.isArray(b) && Array.isArray(b[0]) && Array.isArray(b[1])) boxes.set(n.id, [Number(b[0][0]), Number(b[0][1]), Number(b[1][0]), Number(b[1][1])]);
  }
  const placed = [...boxes];
  for (let i = 0; i < placed.length; i++) {
    for (let j = i + 1; j < placed.length; j++) if (overlaps(placed[i]![1], placed[j]![1])) found({ code: 'circuit.drawn.overlap', parts: [placed[i]![0], placed[j]![0]] });
  }
  if (isObject(routes)) {
    for (const e of edges) {
      const points = Array.isArray(routes[e.id]) ? (routes[e.id] as unknown[]).map((p) => pos(p)).map(([x, y]): [number, number] => [x + ix + gx, y + iy + gy]) : [];
      for (const [id, box] of placed) {
        if (id === e.a || id === e.b) continue;
        if (points.some((p, k) => k > 0 && crosses(box, points[k - 1]!, p))) found({ code: 'circuit.drawn.through', wire: e.id, part: id });
      }
    }
  }

  const last = Math.max(0, ...track.map((e) => (isObject(e) && typeof e['t'] === 'number' ? Math.ceil((e['t'] * rate) / FLICKS) : 0)));
  const steps = whole(input.steps) ? input.steps : last + 1;
  const third = yield { what: 'logic', items: [logic], steps: Array.from({ length: steps }, (_, k) => k), track };
  const read = isObject(third.logic) && isObject(third.logic[logic]) ? third.logic[logic]['steps'] : undefined;
  if (!Array.isArray(read) || read.length !== steps) return blocked(`the solve of ${logic} reads ${String(third.code ?? 'no steps')} over the track, not ${steps} steps`);
  const solve: Arrays[] = read.map((s) => {
    const arrays = isObject(s) && isObject(s['arrays']) ? s['arrays'] : {};
    return Object.fromEntries(Object.entries(arrays).map(([name, v]) => [name.slice(logic.length + 1), Array.isArray(v) ? v.map(Number) : []]));
  });
  const onAt = (k: number): string => JSON.stringify(solve[k]!['on'] ?? []);
  const changed = Array.from({ length: steps }, (_, k) => k).filter((k) => k === 0 || onAt(k) !== onAt(k - 1));
  shown.changes = changed.map((step) => ({ step, t: Math.round((step * FLICKS) / rate) }));
  const at = changed.map((k) => `${k / rate}s`);
  if (changed.some((k, i) => Math.round(Number(at[i]!.slice(0, -1)) * rate) !== k)) return blocked(`the step rate ${rate} of ${logic} gives no time in whole decimal seconds for each step`);

  const indexOf = (n: Node): string | undefined => (n.item.startsWith(`${diagram}.symbol.`) ? n.item.slice(`${diagram}.symbol.`.length) : undefined);
  const stated = symbols.flatMap((n) => {
    const p = byId.get(n.id);
    const k = indexOf(n);
    if (!p || k === undefined) return [];
    const ways = SWITCHED.has(p.kind) ? ['open', 'closed'] : p.kind === 'changeover' ? ['at_a', 'at_b'] : [];
    return ways.length ? [{ p, paths: ways.map((w) => item(`${diagram}.${w}.${k}`, 'adjust/opacity')) }] : [];
  });
  const arrowPath = (e: Edge): string => item(`${diagram}.arrow.${e.row}`, 'adjust/opacity');
  const fourth = yield { paths: [...stated.flatMap((s) => s.paths), ...edges.map(arrowPath)], at, track };
  const drawnAt = (path: string, i: number): boolean => {
    const v = values(fourth, path)[i];
    return typeof v === 'number' && v > SHOWN;
  };
  const wrongState = new Set<string>();
  const wrongArrow = new Set<string>();
  changed.forEach((k, i) => {
    const arrays = solve[k]!;
    for (const { p, paths } of stated) {
      if (wrongState.has(p.id)) continue;
      const on = arrays['on']?.[p.at] ?? 0;
      const [x, y] = paths.map((path) => drawnAt(path, i));
      const want = p.kind === 'changeover' ? [on === 1, on === 2] : [on === 0, on === 1];
      if (x === want[0] && y === want[1]) continue;
      wrongState.add(p.id);
      const names = p.kind === 'changeover' ? ['a', 'b'] : ['open', 'closed'];
      const drawn = x && y ? `${names[0]} and ${names[1]}` : x ? names[0] : y ? names[1] : 'neither';
      found({ code: 'circuit.drawn.state', part: p.id, step: k, drawn, on });
    }
    for (const e of edges) {
      if (wrongArrow.has(e.id)) continue;
      const ends = [[e.a, e.aPort], [e.b, e.bPort]] as const;
      const current = Math.max(0, ...ends.map(([n, port]) => (byId.has(n) && !junction.has(n) ? through(byId.get(n)!, port, arrays) : 0)));
      const want = arrows && current > CARRIES;
      const drawn = drawnAt(arrowPath(e), i);
      if (drawn === want) continue;
      wrongArrow.add(e.id);
      found({ code: 'circuit.drawn.arrow', wire: e.id, step: k, drawn, current });
    }
  });

  const testsRun = 4 + changed.length * (stated.length + edges.length);
  const failures = shown.found.map((f) => failure(`${f.code}: ${said(f)}`, true));
  return { outcome: failures.length ? 'failed' : 'passed', testsRun, failures, evidence: [...keys], read: [], mask: null, circuit: shown };
}
