import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect } from 'vitest';
import { REPO, arr, brief, isObject, kitOf, obj, registryRow, secs, str, type JsonObject, type JsonValue, type KitResult, type Pack } from '../222/helpers.ts';
import { sha256, type Box, type Point } from '../399/helpers.ts';
import { assemble, type Program } from '../544/helpers.ts';

export {
  REPO, TIMEOUT, arr, brief, errors, fl, inconclusive, isObject, judgeLimit, kitOf, load, mentions, none, num, obj, packAt, present, presented, run, rustNaming,
  scenario, str, useFolders, useShow, type JsonObject, type JsonValue, type Pack,
} from '../222/helpers.ts';
export { accepted, graphGeometry, inked, lines, mergeBase, mergeBaseBin, readPng, sha256, useBins, withPeakMemory, type Box, type Point } from '../399/helpers.ts';
export { kitAdmitsAll, refusalFailures, startup } from '../200/helpers.ts';

const HERE = dirname(fileURLToPath(import.meta.url));

export const AC = {
  1: '#227.cd4aa4b4', 2: '#227.3e9d9ba5', 3: '#227.bd44179b', 4: '#227.c32b53d2', 5: '#227.cbb93e61',
  6: '#227.bc02671c', 7: '#227.54668770', 8: '#227.790f4a32', 9: '#227.4b4625b5',
} as const;
export const LAYOUTS = 'graph.layout@1';
export const NETWORK: Pack = { id: 'deepbuild/network', version: '1.0.0', dir: join(REPO, 'packs', 'network-1.0.0') };
export const NETWORK_AT = 'deepbuild/network@1.0.0';
export const SEED = 7;
export const FIRST_PARTY = ['circular', 'shell', 'spiral', 'force', 'stress', 'spectral', 'bipartite'] as const;
export const OWN = ['layered', 'tree', 'treemap', 'grid', 'pinned'] as const;
export const KIT_RULES = ['same_bytes', 'pinned_kept', 'finite'] as const;
export const PLANTED_ENTRIES = [
  { name: 'moves_pinned', rule: 'pinned_kept' }, { name: 'nan_isolated', rule: 'finite' }, { name: 'changes_twice', rule: 'same_bytes' },
] as const;
export const BARE_FROM_ANY_PACK = 'bare_names_from_any_pack';
export const SPACING = { node: 24, rank: 48, edge: 12 } as const;

export interface Node { id: string; w: number; h: number }
export interface Edge { id: string; a: string; b: string }
export interface Graph { nodes: Node[]; edges: Edge[] }
export type Places = Record<string, Box>;

const node = (id: string, w = 40, h = 24): Node => ({ id, w, h });
const edge = (id: string, a: string, b: string): Edge => ({ id, a, b });
const byBytes = (p: string, q: string): number => Buffer.compare(Buffer.from(p), Buffer.from(q));
export const stable = (g: Graph): Node[] => [...g.nodes].sort((p, q) => byBytes(p.id, q.id));
export const stableIds = (g: Graph): string[] => stable(g).map((n) => n.id);
const stableEdges = (g: Graph): Edge[] => [...g.edges].sort((p, q) => byBytes(p.id, q.id));

export const SIX: Graph = {
  nodes: [node('n2'), node('a'), node('B'), node('n10'), node('m', 56, 32), node('Z')],
  edges: [edge('e4', 'm', 'n10'), edge('e1', 'B', 'Z'), edge('e6', 'n2', 'B'), edge('e3', 'a', 'm'), edge('e2', 'Z', 'a'), edge('e5', 'n10', 'n2'), edge('e7', 'B', 'm')],
};
export const PETERSEN: Graph = {
  nodes: ['o3', 'i1', 'o0', 'i4', 'i2', 'o1', 'o4', 'i0', 'i3', 'o2'].map((id) => node(id)),
  edges: [3, 0, 4, 1, 2].flatMap((k) => [edge(`t${k}`, `i${k}`, `i${(k + 2) % 5}`), edge(`c${k}`, `o${k}`, `o${(k + 1) % 5}`), edge(`s${k}`, `o${k}`, `i${k}`)]),
};
export const PATH: Graph = { nodes: ['d', 'b', 'a', 'c'].map((id) => node(id)), edges: [edge('p2', 'b', 'c'), edge('p3', 'c', 'd'), edge('p1', 'a', 'b')] };
export const KIT: Graph = { nodes: ['a', 'b', 'c', 'd', 'e'].map((id) => node(id)), edges: [edge('ab', 'a', 'b'), edge('bc', 'b', 'c'), edge('ca', 'c', 'a'), edge('cd', 'c', 'd')] };
export const KIT_PINNED: Record<string, Point> = { d: [200, 120] };
export const GROWTH = ['o0', 'i0', 'o1', 'o4', 'i2', 'i3', 'i1', 'o2', 'i4', 'o3'] as const;

export function graphJson(g: Graph, columns: Record<string, JsonObject> = {}): JsonObject {
  return { nodes: g.nodes.map((n) => ({ id: n.id, kind: 'step', w: n.w, h: n.h, ...columns[n.id] })), edges: g.edges.map((e) => ({ id: e.id, a: e.a, b: e.b, kind: 'flow' })) };
}

export function graphBytes(g: Graph, o: { node?: number; pinned?: Record<string, Point> } = {}): Buffer {
  const nodes = stable(g);
  const edges = stableEdges(g);
  const out = Buffer.alloc(40 + 40 * nodes.length + 16 * edges.length);
  out.writeUInt32LE(nodes.length, 0);
  out.writeUInt32LE(edges.length, 4);
  out.writeDoubleLE(o.node ?? SPACING.node, 8);
  out.writeDoubleLE(SPACING.rank, 16);
  out.writeDoubleLE(SPACING.edge, 24);
  nodes.forEach((n, k) => {
    const at = 40 + 40 * k;
    const pin = o.pinned?.[n.id];
    out.writeDoubleLE(n.w, at);
    out.writeDoubleLE(n.h, at + 8);
    out.writeDoubleLE(pin?.[0] ?? 0, at + 16);
    out.writeDoubleLE(pin?.[1] ?? 0, at + 24);
    out.writeUInt32LE(pin ? 3 : 0, at + 32);
    out.writeInt32LE(-1, at + 36);
  });
  const rowOf = new Map(nodes.map((n, k) => [n.id, k]));
  edges.forEach((e, k) => {
    const at = 40 + 40 * nodes.length + 16 * k;
    out.writeUInt32LE(rowOf.get(e.a)!, at);
    out.writeUInt32LE(rowOf.get(e.b)!, at + 4);
    out.writeFloatLE(1, at + 8);
    out.writeUInt32LE(1, at + 12);
  });
  return out;
}

export interface Rows { node: number[]; x: number[]; y: number[] }
export function rowsIn(bytes: Buffer, what: string): Rows {
  const counted = bytes.length >= 4 && (bytes.length - 4) % 24 === 0 && bytes.readUInt32LE(0) === (bytes.length - 4) / 24;
  expect(counted || bytes.length % 24 === 0, `${what}: the rows are a u32 row count, then node (i64), x (f64) and y (f64), each a column; got ${bytes.length} bytes`).toBe(true);
  const at = counted ? 4 : 0;
  const n = (bytes.length - at) / 24;
  const column = (k: number): number[] => Array.from({ length: n }, (_, i) => (k === 0 ? Number(bytes.readBigInt64LE(at + 8 * i)) : bytes.readDoubleLE(at + 8 * (k * n + i))));
  return { node: column(0), x: column(1), y: column(2) };
}
export function rowPlaces(rows: Rows, g: Graph, what: string): Places {
  const nodes = stable(g);
  expect([...rows.node].sort((p, q) => p - q), `${what}: the rows name every node once, by its row in stable-ID order`).toEqual(nodes.map((_, k) => k));
  return Object.fromEntries(rows.node.map((k, i) => { const n = nodes[k]!; return [n.id, [rows.x[i]! - n.w / 2, rows.y[i]! - n.h / 2, n.w, n.h] as Box]; }));
}

interface WasmExports { [name: string]: unknown }
interface WasmApi { instantiate(bytes: Uint8Array, imports: object): Promise<{ instance: { exports: WasmExports } }> }
const wasm = (globalThis as unknown as { WebAssembly: WasmApi }).WebAssembly;
export async function ranInNode(program: Buffer, graph: Buffer, seed = SEED): Promise<Buffer> {
  const { instance } = await wasm.instantiate(new Uint8Array(program), {});
  const e = instance.exports;
  const memory = (): Buffer => Buffer.from((e['memory'] as { buffer: ArrayBuffer }).buffer);
  const at = (name: string): number => (e[name] as { value: number }).value;
  memory().writeUInt32LE(graph.length, at('assets_at'));
  graph.copy(memory(), at('assets_at') + 4);
  expect((e['gen'] as (seed: bigint) => number)(BigInt(seed)), 'the fixture program returns 0').toBe(0);
  const out = at('out_at');
  return Buffer.from(memory().subarray(out, out + 4 + 24 * memory().readUInt32LE(out)));
}

export const docId = (n: number): string => `01JB227D${String(n).padStart(18, '0')}`;
export function film(title: string, items: JsonObject[], o: { packs?: string[]; channels?: JsonObject; span?: number } = {}): JsonObject {
  return {
    format: 1, profile: 'film', seed: 227, title, description: `${title}: a document of the #227 acceptance suite.`, size: [640, 360], transport: { span: secs(o.span ?? 2) },
    requires: { modules: { graph: '^1' } }, ...(o.packs?.length ? { packs: o.packs } : {}),
    items: Object.fromEntries(items.map((i) => [String(i['id']), i])), ...(o.channels ? { channels: o.channels } : {}),
  };
}
export const graphItem = (id: string, g: Graph, layout: JsonObject, extra: JsonObject = {}): JsonObject =>
  ({ id, kind: 'graph@1', name: `Graph ${id}`, order: `a${id}`, params: { graph: graphJson(g), layout, ...extra } });
export const evalAt = (doc: string, t: number, items: string[]): JsonObject => ({ call: 'eval', doc, t, paths: items.map((i) => `items/${i}/path`) });
export const keyed = (target: string, keys: [number, number, string][]): JsonObject =>
  ({ target, type: 'f32', keys: Object.fromEntries(keys.map(([t, value, interp], k) => [`k${k}`, { t: secs(t), value, interp }])) });

export function boxesIn(path: JsonValue | undefined, what: string): Box[] {
  const d = str(path, `${what}: the path the graph draws in the frame`);
  const out: Box[] = [];
  for (const sub of d.split('M').map((s) => s.trim()).filter((s) => s !== '')) {
    const n = sub.replace(/[LZ,]/g, ' ').trim().split(/\s+/).map(Number);
    if (!/Z$/.test(sub) || n.length !== 8) continue;
    const [x0, y0, x1, y1, x2, y2, x3, y3] = n as [number, number, number, number, number, number, number, number];
    if (y1 === y0 && x2 === x1 && y3 === y2 && x3 === x0) out.push([x0, y0, x1 - x0, y2 - y0]);
  }
  return out;
}
export function placed(reply: JsonObject, item: string, g: Graph, what: string): Places {
  expect(reply['outcome'], `${what}: the frame is evaluated: ${brief(reply, 600)}`).toBe('evaluated');
  const boxes = boxesIn(obj(reply['values'], `${what}: values`)[`items/${item}/path`], `${what}, item ${item}`);
  const ids = stableIds(g);
  expect(boxes.length, `${what}: item ${item} draws one box per node, ${ids.length} of them; its path holds ${boxes.length}`).toBe(ids.length);
  return Object.fromEntries(ids.map((id, k) => [id, boxes[k]!]));
}
export const centre = (b: Box, n: Node): Point => [b[0] + n.w / 2, b[1] + n.h / 2];
export const memoryOf = (places: Places): JsonObject => Object.fromEntries(Object.keys(places).sort(byBytes).map((id, k) => [id, [0, k, places[id]![0], places[id]![1]]]));

export function placeProblems(got: Places, want: Record<string, Point>, tol: number, what: string): string[] {
  const out: string[] = [];
  for (const [id, [x, y]] of Object.entries(want)) {
    const b = got[id];
    if (!b) out.push(`${what}: ${id} is not drawn`);
    else if (tol === 0 ? !(b[0] === x && b[1] === y) : !(Math.abs(b[0] - x) <= tol && Math.abs(b[1] - y) <= tol)) out.push(`${what}: ${id} is at [${b[0]}, ${b[1]}], not [${x}, ${y}]${tol === 0 ? ' bit for bit' : ` within ${tol}`}`);
  }
  return out;
}
export const corners = (p: Places): Record<string, Point> => Object.fromEntries(Object.entries(p).map(([id, b]) => [id, [b[0], b[1]] as Point]));
export const mixed = (a: Places, b: Places, at: number): Record<string, Point> =>
  Object.fromEntries(Object.keys(a).map((id) => [id, [a[id]![0] + (b[id]![0] - a[id]![0]) * at, a[id]![1] + (b[id]![1] - a[id]![1]) * at] as Point]));

export function circleProblems(places: Places, g: Graph, spacingNode: number): string[] {
  const nodes = stable(g);
  const n = nodes.length;
  const at = nodes.map((v) => centre(places[v.id]!, v));
  const c: Point = [at.reduce((s, p) => s + p[0], 0) / n, at.reduce((s, p) => s + p[1], 0) / n];
  const radii = at.map((p) => Math.hypot(p[0] - c[0], p[1] - c[1]));
  const out: string[] = [];
  const spread = Math.max(...radii) - Math.min(...radii);
  if (!(spread <= 1e-9)) out.push(`the radii differ by ${spread} u: ${nodes.map((v, k) => `${v.id} ${radii[k]}`).join(', ')}`);
  const radius = (Math.max(...nodes.map((v) => Math.max(v.w, v.h))) + spacingNode) / (2 * Math.sin(Math.PI / n));
  if (!(Math.abs(radii[0]! - radius) <= 1e-9)) out.push(`the radius is ${radii[0]} u, not L / (2 sin(180°/${n})) = ${radius} u`);
  nodes.forEach((v, k) => {
    const turn = (Math.atan2(at[k]![1] - c[1], at[k]![0] - c[0]) * 180) / Math.PI;
    const off = ((((turn - (360 * k) / n) % 360) + 540) % 360) - 180;
    if (!(Math.abs(off) <= 1e-9)) out.push(`${v.id}, node ${k} in stable-ID order, stands at ${turn}° about the centre [${c[0]}, ${c[1]}], not ${(360 * k) / n}°`);
  });
  const left = Math.min(...Object.values(places).map((b) => b[0]));
  const top = Math.min(...Object.values(places).map((b) => b[1]));
  if (!(Math.abs(left) <= 1e-9 && Math.abs(top) <= 1e-9)) out.push(`the box around the nodes' boxes starts at [${left}, ${top}], not [0, 0]`);
  return out;
}

const CARGO_ENV = { CARGO_INCREMENTAL: process.env['CARGO_INCREMENTAL'] ?? '0', CARGO_PROFILE_DEV_DEBUG: process.env['CARGO_PROFILE_DEV_DEBUG'] ?? '0' };
const TARGET = process.env['CARGO_TARGET_DIR'] ? resolve(REPO, process.env['CARGO_TARGET_DIR']) : join(REPO, 'target');
export const X86 = 'x86_64-apple-darwin';
export function otherMachine(): string | null {
  if (process.platform !== 'darwin' || process.arch !== 'arm64') return `this is ${process.platform} ${process.arch}, not an arm64 Mac that runs x86_64 binaries under Rosetta 2`;
  const targets = spawnSync('rustup', ['target', 'list', '--installed'], { cwd: REPO, encoding: 'utf8' });
  if (targets.error) return `rustup can't run: ${targets.error.message}`;
  if (!(targets.stdout ?? '').split('\n').map((l) => l.trim()).includes(X86)) return `rustup lists no ${X86} target for the pinned toolchain`;
  if (spawnSync('arch', ['-x86_64', '/usr/bin/true']).status !== 0) return 'Rosetta 2 isn\'t there to run an x86_64 binary';
  return null;
}
const sandboxes = new Map<boolean, string>();
export function sandbox(x86: boolean): string {
  const known = sandboxes.get(x86);
  if (known) return known;
  const args = ['build', '--locked', ...(x86 ? ['--target', X86] : []), '--bin', 'deep-sandbox'];
  const built = spawnSync('cargo', args, { cwd: REPO, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, env: { ...process.env, ...CARGO_ENV } });
  if (built.error) throw Error(`BLOCKED: cargo could not run: ${built.error.message}`);
  expect(built.status, `cargo ${args.join(' ')}: ${(built.stderr ?? '').split('\n').filter((l) => !/Compiling|Finished|Blocking waiting/.test(l)).join('\n').slice(-3000)}`).toBe(0);
  const bin = join(TARGET, ...(x86 ? [X86] : []), 'debug', 'deep-sandbox');
  sandboxes.set(x86, bin);
  return bin;
}
export function provided(x86: boolean, calls: JsonObject[], what: string): Buffer[] {
  const bin = sandbox(x86);
  const r = spawnSync(x86 ? 'arch' : bin, x86 ? ['-x86_64', bin] : [], { cwd: REPO, input: `${calls.map((c) => JSON.stringify(c)).join('\n')}\n`, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024, timeout: 1_800_000, killSignal: 'SIGKILL' });
  expect(r.error?.message ?? '', `${what}: deep-sandbox started`).toBe('');
  expect(r.status, `${what}: deep-sandbox exits 0: ${(r.stderr ?? '').slice(-2000)}`).toBe(0);
  const replies = (r.stdout ?? '').split('\n').filter((l) => l !== '').map((l) => JSON.parse(l) as JsonValue);
  expect(replies.length, `${what}: one reply per call`).toBe(calls.length);
  return replies.map((v, k) => {
    const reply = obj(v, `${what}: reply ${k}`);
    expect([reply['ok'], reply['trap']], `${what}: provide ${k} runs with no trap: ${brief(reply, 800)}`).toEqual([true, null]);
    return Buffer.from(str(reply['bytes'], `${what}: reply ${k}: bytes`), 'base64');
  });
}

export interface Provider { spec: JsonObject; program: Buffer; sha: string; assets: Buffer[] }
export function networkManifest(): JsonObject {
  const path = join(NETWORK.dir, 'pack.json');
  expect(existsSync(path), 'the first-party layout pack is in the checkout at packs/network-1.0.0/pack.json').toBe(true);
  return obj(JSON.parse(readFileSync(path, 'utf8')) as JsonValue, 'packs/network-1.0.0/pack.json');
}
export function networkProvider(name: string): Provider {
  const manifest = networkManifest();
  const spec = obj(obj(manifest['providers'], 'the pack\'s providers')[name], `the pack's provider ${name}`);
  const listed = arr(manifest['assets'], 'the pack\'s assets').filter(isObject);
  const asset = (sha: JsonValue | undefined): Buffer => {
    const row = listed.find((a) => a['sha256'] === sha);
    expect(row, `the pack lists the asset ${String(sha)} that its provider ${name} names`).toBeDefined();
    return readFileSync(join(NETWORK.dir, str(row!['path'], 'the asset\'s path')));
  };
  const program = asset(spec['program']);
  expect(sha256(program), `the pack's ${name} program hashes to the sha256 its provider names`).toBe(spec['program']);
  return { spec, program, sha: sha256(program), assets: (Array.isArray(spec['assets']) ? spec['assets'] : []).map(asset) };
}
export const provideCall = (p: Provider, graph: Buffer, seed = SEED, params: JsonObject = {}): JsonObject =>
  ({ call: 'provide', provider: { ...p.spec, program: p.program.toString('base64') }, params, seed, assets: [...p.assets, graph].map((b) => b.toString('base64')) });

export type Fault = 'moves_pinned' | 'nan_isolated';
const FAULTS: Record<Fault, [string, string]> = {
  moves_pinned: ['(if (i32.eq (local.get $pin) (i32.const 3))', '(if (i32.const 0)'],
  nan_isolated: ['(local.set $scale (f64.const 1))', '(local.set $scale (f64.div (f64.convert_i32_u (local.get $deg)) (f64.convert_i32_u (local.get $deg))))'],
};
export function radial(fault?: Fault): Program {
  const text = readFileSync(join(HERE, 'fixtures', 'radial.wat'), 'utf8');
  if (!fault) return assemble('radial', text);
  const [find, wrong] = FAULTS[fault];
  expect(text.split(find).length, `fixtures/radial.wat holds the line ${fault} changes once`).toBe(2);
  return assemble(`radial_${fault}`, text.replace(find, wrong));
}
export function layoutPack(root: string, owner: string, name: string, program: Program): Pack & { entry: string } {
  const dir = join(root, `${name}-1.0.0`);
  mkdirSync(dir, { recursive: true });
  const entry = `${name}.radial`;
  writeFileSync(join(dir, 'radial.wasm'), program.bytes);
  writeFileSync(join(dir, 'pack.json'), `${JSON.stringify({
    name, version: '1.0.0', license: 'MIT', description: `A test pack of the #227 acceptance suite: one graph layout, ${entry}, a gen@1 provider.`,
    requires: { core: '>=0.0.0', modules: { graph: '>=0.0.0', sandbox: '>=0.0.0' } },
    providers: { radial: { program: program.sha, params: {}, out: { rows: { columns: { node: 'i64', x: 'f64', y: 'f64' }, max_rows: 512 } } } },
    entries: { [LAYOUTS]: [{ name: entry, provider: 'radial', description: 'Rings by degree: the nodes with the most edges stand nearest the centre.' }] },
    assets: [{ path: 'radial.wasm', sha256: program.sha, size: program.bytes.length, license: 'MIT' }],
  }, null, 2)}\n`);
  return { id: `${owner}/${name}`, version: '1.0.0', dir, entry };
}

export interface PackRow { state: string; errors: JsonObject[]; raw: JsonObject | undefined }
export function packRow(reply: JsonObject, p: Pack): PackRow {
  const raw = arr(reply['packs'], 'packs: packs').filter(isObject).find((r) => r['pack'] === p.id && r['version'] === p.version);
  const issues = (Array.isArray(raw?.['issues']) ? raw['issues'] : []).filter(isObject);
  return { state: String(raw?.['state']), errors: issues.filter((i) => i['severity'] === 'error' || i['severity'] === undefined), raw };
}
export interface Listed { name: string; origin: string; pack: string; value: JsonObject; kit: KitResult }
export function layoutsListed(registries: JsonObject): { row: JsonObject; entries: Listed[] } {
  const row = registryRow(registries, LAYOUTS);
  const entries = arr(row['entries'], `${LAYOUTS}: entries`).filter(isObject).map((e): Listed => ({
    name: String(e['name']), origin: String(e['origin']), pack: String(e['pack'] ?? ''), value: isObject(e['value']) ? e['value'] : {}, kit: kitOf(e['kit'], `${String(e['name'])}'s kit result`),
  }));
  return { row, entries };
}
export function kitProblems(e: Listed | undefined, name: string): string[] {
  if (!e) return [`${LAYOUTS} doesn't list ${name}`];
  const out = e.kit.verdict === 'PASS' ? [] : [`${name}'s layout kit result is ${e.kit.verdict}: ${brief(e.kit.raw, 400)}`];
  for (const rule of KIT_RULES) if (e.kit.rules.find((r) => r.rule === rule)?.verdict !== 'PASS') out.push(`${name}: the layout kit's rule ${rule} doesn't read PASS: ${brief(e.kit.raw, 400)}`);
  return out;
}

export function viewDoc(id: string, title: string, size: [number, number], g: Graph, params: JsonObject, o: { columns?: Record<string, JsonObject>; channels?: JsonObject; span?: number; pos?: Point } = {}): JsonObject {
  return {
    format: 1, id, profile: 'film', title, description: `${title}: a document of the #227 acceptance suite.`, size, transport: { span: secs(o.span ?? 2) },
    layers: { main: { writer: 'agent-a', title: 'Main', order: 'a0' } },
    items: { g: { id: 'g', kind: 'graph@1', name: 'Graph', layer: 'main', order: 'a0', at: { pos: [...(o.pos ?? [0, 0]), 0] }, params: { graph: graphJson(g, o.columns), ...params } } },
    ...(o.channels ? { channels: o.channels } : {}),
  };
}
export const pinned = (memory: JsonObject): JsonObject => ({ algo: 'pinned', seed: SEED, memory });
export const MIX_AT = 'items/g/params/layout/mix/at';
export const appearOf = (g: Graph, id: string): string => `items/g/params/graph/nodes/${g.nodes.findIndex((n) => n.id === id)}/appear`;

export function levels(cx: number, cy: number): Places {
  const rows: [string[], number][] = [[['o0'], 0], [['i0', 'o1', 'o4'], 152], [['i2', 'i3', 'i1', 'o2', 'i4', 'o3'], 76]];
  return Object.fromEntries(rows.flatMap(([ids, pitch], l) => ids.map((id, j) => [id, [cx + (j - (ids.length - 1) / 2) * pitch - 20, cy + (l - 1) * 120 - 12, 40, 24] as Box])));
}
export function spunOut(b: Places, g: Graph): Places {
  const at = Object.fromEntries(g.nodes.map((n) => [n.id, centre(b[n.id]!, n)]));
  const c: Point = [g.nodes.reduce((s, n) => s + at[n.id]![0], 0) / g.nodes.length, g.nodes.reduce((s, n) => s + at[n.id]![1], 0) / g.nodes.length];
  const [cos, sin] = [1.7 * Math.cos(Math.PI / 5), 1.7 * Math.sin(Math.PI / 5)];
  return Object.fromEntries(g.nodes.map((n) => {
    const [dx, dy] = [at[n.id]![0] - c[0], at[n.id]![1] - c[1]];
    return [n.id, [c[0] + cos * dx - sin * dy - n.w / 2, c[1] + sin * dx + cos * dy - n.h / 2, n.w, n.h] as Box];
  }));
}

export const toBox = (p: Point, b: Box): number => Math.hypot(Math.max(b[0] - p[0], 0, p[0] - (b[0] + b[2])), Math.max(b[1] - p[1], 0, p[1] - (b[1] + b[3])));
export function toOutline(p: Point, b: Box): number {
  const outside = toBox(p, b);
  return outside > 0 ? outside : Math.min(p[0] - b[0], b[0] + b[2] - p[0], p[1] - b[1], b[1] + b[3] - p[1]);
}
export function routeProblems(nodes: Places, routes: Record<string, Point[]>, g: Graph, drawn: Edge[], points: number, what: string): string[] {
  const out: string[] = [];
  const extra = Object.keys(routes).filter((id) => !drawn.some((e) => e.id === id));
  if (extra.length) out.push(`${what}: routes are drawn for ${extra.join(', ')}, which should not draw`);
  for (const e of drawn) {
    const route = routes[e.id];
    const [a, b] = [nodes[e.a], nodes[e.b]];
    if (!route || !a || !b) { out.push(`${what}: edge ${e.id} has no route between two drawn nodes`); continue; }
    if (route.length !== points) out.push(`${what}: edge ${e.id}'s route holds ${route.length} points, not ${points}`);
    const ends: [Point, Box, string][] = [[route[0]!, a, e.a], [route.at(-1)!, b, e.b]];
    for (const [p, box, id] of ends) {
      const off = toOutline(p, box);
      if (!(off <= 0.5)) out.push(`${what}: edge ${e.id} ends at [${p[0]}, ${p[1]}], ${off} u from its node ${id}'s box [${box.join(', ')}]`);
    }
    if (points !== 2 || route.length !== 2) continue;
    const [ca, cb] = [centre(a, g.nodes.find((n) => n.id === e.a)!), centre(b, g.nodes.find((n) => n.id === e.b)!)];
    const length = Math.hypot(cb[0] - ca[0], cb[1] - ca[1]);
    for (const p of route) {
      const off = Math.abs((cb[0] - ca[0]) * (p[1] - ca[1]) - (cb[1] - ca[1]) * (p[0] - ca[0])) / length;
      if (!(off <= 0.5)) out.push(`${what}: edge ${e.id}'s straight route passes ${off} u from the line through its nodes' centres`);
    }
  }
  return out;
}

export function apng(frames: Buffer[], delayMs: number): Buffer {
  const table = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
  const crc = (b: Buffer): number => { let c = 0xffffffff; for (const v of b) c = table[(c ^ v) & 255]! ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
  const u32 = (v: number): Buffer => { const b = Buffer.alloc(4); b.writeUInt32BE(v); return b; };
  const chunk = (type: string, body: Buffer): Buffer => { const t = Buffer.concat([Buffer.from(type, 'latin1'), body]); return Buffer.concat([u32(body.length), t, u32(crc(t))]); };
  const chunks = (png: Buffer): { type: string; body: Buffer }[] => {
    const out: { type: string; body: Buffer }[] = [];
    for (let at = 8; at < png.length;) { const n = png.readUInt32BE(at); out.push({ type: png.toString('latin1', at + 4, at + 8), body: png.subarray(at + 8, at + 8 + n) }); at += 12 + n; }
    return out;
  };
  const header = chunks(frames[0]!).find((c) => c.type === 'IHDR')!.body;
  const parts: Buffer[] = [frames[0]!.subarray(0, 8), chunk('IHDR', header), chunk('acTL', Buffer.concat([u32(frames.length), u32(0)]))];
  let seq = 0;
  frames.forEach((png, f) => {
    const delay = Buffer.alloc(4);
    delay.writeUInt16BE(delayMs, 0);
    delay.writeUInt16BE(1000, 2);
    parts.push(chunk('fcTL', Buffer.concat([u32(seq++), header.subarray(0, 8), u32(0), u32(0), delay, Buffer.from([0, 0])])));
    for (const c of chunks(png)) if (c.type === 'IDAT') parts.push(f === 0 ? chunk('IDAT', c.body) : chunk('fdAT', Buffer.concat([u32(seq++), c.body])));
  });
  parts.push(chunk('IEND', Buffer.alloc(0)));
  return Buffer.concat(parts);
}
