import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO = join(dirname(fileURLToPath(import.meta.url)), '..');
const OUT = join(REPO, 'packs', 'flow-1.0.0');
const PACK = 'deepbuild/flow@1.0.0';
const MEMORY = 16 * 1024 * 1024;
const channel = /channel\s*=\s*"([^"]+)"/.exec(readFileSync(join(REPO, 'rust-toolchain.toml'), 'utf8'))[1];
for (const d of ['objects', 'examples', 'twins']) rmSync(join(OUT, d), { recursive: true, force: true });

const sha256 = (b) => createHash('sha256').update(b).digest('hex');
const assets = [];
function put(path, bytes) {
  mkdirSync(dirname(join(OUT, path)), { recursive: true });
  writeFileSync(join(OUT, path), bytes);
  const sha = sha256(bytes);
  assets.push({ path, sha256: sha, size: bytes.length, license: 'Apache-2.0' });
  return sha;
}
const json = (v) => Buffer.from(`${JSON.stringify(v, null, 2)}\n`);

function program() {
  const dir = mkdtempSync(join(tmpdir(), 'flow-pack-'));
  try {
    const out = join(dir, 'sankey.wasm');
    const run = spawnSync('rustc', [
      '--target', 'wasm32-unknown-unknown', '--crate-type=cdylib', '--crate-name', 'flow', '--edition', '2021',
      '-C', 'opt-level=3', '-C', 'panic=abort', '-C', 'target-cpu=mvp', '-C', 'debuginfo=0', '-C', 'strip=symbols',
      '-C', 'target-feature=+bulk-memory,+sign-ext,+nontrapping-fptoint',
      ...['params_at', 'assets_at', 'out_at'].flatMap((symbol) => ['-C', `link-arg=--export=${symbol}`]),
      '-C', `link-arg=--initial-memory=${MEMORY}`, '-C', `link-arg=--max-memory=${MEMORY}`,
      '-o', out, 'src/flow.rs',
    ], { cwd: OUT, encoding: 'utf8', env: { ...process.env, RUSTUP_TOOLCHAIN: channel } });
    if (run.status !== 0) throw Error(`sankey doesn't build: ${run.stderr}`);
    const bytes = readFileSync(out);
    const module = new WebAssembly.Module(bytes);
    if (WebAssembly.Module.imports(module).length) throw Error('sankey imports something: a provider imports nothing');
    const exported = WebAssembly.Module.exports(module).map((e) => e.name);
    for (const need of ['memory', 'gen', 'params_at', 'assets_at', 'out_at']) if (!exported.includes(need)) throw Error(`sankey exports no ${need}`);
    return bytes;
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

function columns(graph, scale) {
  const nodes = [...graph.nodes].sort((p, q) => Buffer.compare(Buffer.from(p.id), Buffer.from(q.id)));
  const edges = [...graph.edges].sort((p, q) => Buffer.compare(Buffer.from(p.id), Buffer.from(q.id)));
  const row = new Map(nodes.map((n, i) => [n.id, i]));
  const g = Buffer.alloc(40 + 40 * nodes.length + 16 * edges.length);
  g.writeUInt32LE(nodes.length, 0);
  g.writeUInt32LE(edges.length, 4);
  [24, 48, 12].forEach((v, i) => g.writeDoubleLE(v, 8 + 8 * i));
  nodes.forEach((n, i) => { g.writeDoubleLE(n.w, 40 + 40 * i); g.writeDoubleLE(n.h, 48 + 40 * i); });
  edges.forEach((e, k) => {
    const at = 40 + 40 * nodes.length + 16 * k;
    g.writeUInt32LE(row.get(e.a), at);
    g.writeUInt32LE(row.get(e.b), at + 4);
    g.writeFloatLE(1, at + 8);
    g.writeUInt32LE(1, at + 12);
  });
  const f = Buffer.alloc(16 + 16 * nodes.length + 8 * edges.length);
  f.writeUInt32LE(nodes.length, 0);
  f.writeUInt32LE(edges.length, 4);
  f.writeDoubleLE(scale, 8);
  nodes.forEach((n, i) => { f.writeDoubleLE(n.value ?? 0, 16 + 16 * i); f.writeUInt32LE(n.value === undefined ? 0 : 1, 24 + 16 * i); });
  edges.forEach((e, k) => f.writeDoubleLE(e.value, 16 + 16 * nodes.length + 8 * k));
  return { nodes, assets: [g, f] };
}

function laid(bytes, graph, scale) {
  const e = new WebAssembly.Instance(new WebAssembly.Module(bytes), {}).exports;
  const view = new DataView(e.memory.buffer);
  [0n, 0n].forEach((v, i) => view.setBigInt64(e.params_at.value + 8 * i, v, true));
  [16, 12].forEach((v, i) => view.setFloat64(e.params_at.value + 16 + 8 * i, v, true));
  const { nodes, assets: parts } = columns(graph, scale);
  let at = e.assets_at.value;
  for (const one of parts) {
    view.setUint32(at, one.length, true);
    new Uint8Array(e.memory.buffer).set(one, at + 4);
    at += 4 + one.length;
  }
  e.gen(0n);
  const out = e.out_at.value;
  const n = view.getUint32(out, true);
  return Object.fromEntries(Array.from({ length: n }, (_, i) => [nodes[Number(view.getBigInt64(out + 4 + 8 * i, true))].id, [view.getFloat64(out + 4 + 8 * (n + i), true), view.getFloat64(out + 4 + 8 * (2 * n + i), true)]]));
}

const LAMP = {
  nodes: [{ id: 'lamp', w: 12, h: 12, value: 60 }, { id: 'light', w: 12, h: 12 }, { id: 'thermal', w: 12, h: 12 }],
  edges: [{ id: 'shine', a: 'lamp', b: 'light', value: 6 }, { id: 'heat', a: 'lamp', b: 'thermal', value: 54 }],
};
const bytes = program();
const centres = laid(bytes, LAMP, 2);
const want = { lamp: [6, 6], light: [66, 6], thermal: [66, 6 + 12 + 16] };
for (const [id, [x, y]] of Object.entries(want)) {
  if (centres[id][0] !== x || centres[id][1] !== y) throw Error(`sankey puts ${id} at ${centres[id]}, not ${[x, y]}`);
}

const inputs = {
  graph: { type: 'record', default: null, about: 'graph@1\'s nodes and edges; an edge holds its value, and a source node its own inflow, in the graph\'s unit' },
  flow: { type: 'record', default: null, about: '{unit, scale: u per unit, tolerance: relative, store: {node → rate}}' },
  layout: { type: 'record', default: { algo: 'sankey', seed: 1 }, about: 'graph@1\'s layout, the sankey entry of graph.layout@1 with its fields' },
};
const node = 'graph.nodes[k]';
const recipe = {
  id: 'flow.sankey', version: '1.0', title: 'Flow diagram', license: 'Apache-2.0', author: 'DeepBuild',
  description: 'A flow diagram: one graph@1 laid out by sankey, each edge a band as wide as its value times the scale, each node as tall as its larger flow. Its rules hold every node to its outflow plus its store, refuse a negative value and a band width typed in place of a value.',
  inputs,
  let: {
    n: 'len(graph.nodes)',
    m: 'len(graph.edges)',
    tolerance: 'has(flow, tolerance) ? flow.tolerance : 0.000000001',
    rows: {
      repeat: {
        over: 'graph.nodes',
        as: 'node',
        let: {
          ins: 'sum(j, 0, m - 1, (graph.edges[j].b == node.id) ? 1 : 0)',
          outs: 'sum(j, 0, m - 1, (graph.edges[j].a == node.id) ? 1 : 0)',
          inflow: 'has(node, value) ? node.value : sum(j, 0, m - 1, (graph.edges[j].b == node.id) ? graph.edges[j].value : 0)',
          outflow: 'sum(j, 0, m - 1, (graph.edges[j].a == node.id) ? graph.edges[j].value : 0)',
          stores: 'has(flow, store) ? has(flow.store, node.id) : 0',
          kept: 'stores ? flow.store[node.id] : 0',
          fed: 'has(node, value) || (ins > 0)',
          gap: '(fed && (outs > 0)) ? (inflow - outflow - kept) : ((fed && stores) ? (inflow - kept) : 0)',
          off: '(abs(gap) > tolerance * max(inflow, outflow + kept)) ? 1 : 0',
        },
        of: { id: 'node.id', gap: 'gap', off: 'off' },
      },
    },
  },
  steps: {
    graph: { op: 'item', kind: 'graph@1', parent: 'instance', params: { graph: 'graph', flow: 'flow', layout: 'layout' } },
  },
  outputs: {
    values: {
      unbalanced: 'sum(k, 0, n - 1, rows[k].off)',
      first_off: '(n > 0) ? least(k, 0, n - 1, (rows[k].off == 1) ? k : n) : 0',
      backward: `sum(j, 0, m - 1, (graph.edges[j].value < 0) ? 1 : 0) + sum(k, 0, n - 1, has(${node}, value) ? ((${node}.value < 0) ? 1 : 0) : 0)`,
      first_back: '(m > 0) ? least(j, 0, m - 1, (graph.edges[j].value < 0) ? j : m) : 0',
      typed: 'sum(j, 0, m - 1, has(graph.edges[j], width) ? 1 : 0)',
      first_typed: '(m > 0) ? least(j, 0, m - 1, has(graph.edges[j], width) ? j : m) : 0',
    },
  },
};
writeFileSync(join(OUT, 'sankey@1.json'), json(recipe));

const film = (title, description, graph, flow) => ({
  format: 1, profile: 'film', seed: 915, title, description, size: [640, 360], camera: 'cam',
  transport: { span: '3s', frame_rate: [30, 1] }, requires: { modules: { graph: '^1' } }, packs: [PACK],
  items: {
    cam: { id: 'cam', kind: 'camera@1', name: 'Camera', order: 'a0', params: { projection: 'orthographic', target: [320, 180, 0], view_width: 640 } },
    flows: { id: 'flows', kind: 'flow.sankey@1', name: 'Flows', order: 'b0', at: { pos: [160, 60, 0] }, params: { graph, flow: { unit: 'W', scale: 2, ...flow }, layout: { algo: 'sankey', seed: 915 } } },
  },
});
const lamp = (light, heat, more = {}) => ({
  nodes: [{ id: 'lamp', w: 12, h: 12, value: 60 }, { id: 'light', w: 12, h: 12 }, { id: 'thermal', w: 12, h: 12 }],
  edges: [{ id: 'shine', a: 'lamp', b: 'light', value: light, ...more }, { id: 'heat', a: 'lamp', b: 'thermal', value: heat }],
});
const kept = (folder, name, doc) => put(`${folder}/${name}.json`, json(doc));
const examples = [kept('examples', 'lamp', film('Where a lamp\'s power goes', 'A 60 W lamp giving 6 W of light and 54 W of heat.', lamp(6, 54)))];
const twins = [
  { example: kept('twins', 'short', film('Sinks short by 4 W', 'The lamp\'s sinks read 6 W and 50 W, 4 W short of its 60 W.', lamp(6, 50))), expect: 'flow.balance' },
  { example: kept('twins', 'backward', film('A light that flows back', 'The light edge reads -6 W.', lamp(-6, 66))), expect: 'flow.forward' },
  { example: kept('twins', 'typed', film('A band typed in px', 'The light band\'s width typed as 12 px beside its value.', lamp(6, 54, { width: 12 }))), expect: 'flow.band_width' },
];

const rule = (code, expr, fix, more) => ({ code: `flow.${code}`, expr, at: 'rest', fix, refuses: true, ...more });
const rules = [
  rule('balance', 'unbalanced == 0', 'Make what flows into each node equal what flows out plus the rate it stores, or declare the rate in flow.store.', { at: ['0s'], names: { node: 'rows[first_off].id', gap: 'rows[first_off].gap' } }),
  rule('forward', 'backward == 0', 'A flow that reverses is two edges: give each a value of at least 0.', { names: { edge: 'graph.edges[first_back].id' } }),
  rule('band_width', 'typed == 0', 'Leave the width out: a band is as wide as its value times the scale.', { names: { edge: 'graph.edges[first_typed].id' } }),
];

const ribbon = {
  id: 'flow.flow3d', version: '1.0', title: 'Flow ribbon', license: 'Apache-2.0', author: 'DeepBuild',
  description: 'A ribbon in 3D between two anchors, along an arc or a curve@1, value times the scale m wide: the width across a flat ribbon, the diameter of a round one; its dashes march from `from` to `to` at speed times the value. Its rules refuse a negative value and a width typed in place of a value.',
  inputs: {
    from: { type: 'text', default: null, about: 'where the flow leaves: an item ID, or ID#anchor' },
    to: { type: 'text', default: null, about: 'where the flow arrives: an item ID, or ID#anchor' },
    via: { type: 'word', default: 'auto', about: 'a curve@1 ID the ribbon follows, or auto for an arc' },
    value: { type: 'number', default: null, about: 'the flow, in its own unit; a driver binds it' },
    scale: { type: 'number', default: null, min: 0, about: 'm per unit of value' },
    profile: { type: 'choice', default: 'flat', options: ['flat', 'round'], about: 'flat: value × scale across; round: value × scale in diameter' },
    dash: { type: 'word', default: 'none', about: '{length: m, speed: m/s per unit}, or none' },
    width: { type: 'number', default: -1, min: -1, about: 'never written: a ribbon is value × scale wide, and one with a width typed derives no ribbon' },
  },
  steps: {
    ribbon: { op: 'item', kind: 'mesh.ribbon@1', parent: 'instance', when: 'width == -1', params: { from: 'from', to: 'to', via: 'via', value: 'value', scale: 'scale', profile: 'profile', dash: 'dash' } },
  },
  outputs: { values: { typed: '(width == -1) ? 0 : 1' } },
};
writeFileSync(join(OUT, 'flow3d@1.json'), json(ribbon));

const kettle = (title, description, params) => ({
  format: 1, profile: 'scene', seed: 1051, title, description, size: [640, 360], camera: 'cam',
  transport: { span: '2s', frame_rate: [30, 1] }, requires: { modules: { scene3d: '^1', motion: '^1' } }, packs: [PACK],
  items: Object.fromEntries(Object.entries({
    cam: { kind: 'camera@1', params: { projection: 'perspective', position: [0, 0.9, 2.2], target: [0, 0.15, 0], fov: 40, near: 0.05, far: 50 } },
    kettle: { kind: 'group@1', params: {}, at: { pos: [-0.6, 0.125, 0] }, anchors: { spout: { pos: [0.1, 0.1, 0], rot: [0, 0, 0] } } },
    jar: { kind: 'group@1', params: {}, at: { pos: [0.6, 0.1, 0] }, anchors: { mouth: { pos: [0, 0.1, 0], rot: [0, 0, 0] } } },
    pour: { kind: 'flow.flow3d@1', params: { from: 'kettle#spout', to: 'jar#mouth', value: 1500, scale: 0.00001, dash: { length: 0.05, speed: 0.0001 }, ...params } },
  }).map(([id, item], k) => [id, { id, name: id, order: `a${k}`, ...item }])),
});
const ribbonExamples = [kept('examples', 'kettle', kettle('A kettle pouring into a jar', 'A 1500 W flow from the kettle\'s spout to the jar\'s mouth, 1.5 cm wide.', {}))];
const ribbonTwins = [
  { example: kept('twins', 'ribbon-typed', kettle('A ribbon typed 2 cm wide', 'The kettle\'s ribbon with its width typed as 2 cm beside its value.', { width: 0.02 })), expect: 'flow.ribbon_width' },
  { example: kept('twins', 'ribbon-backward', kettle('A ribbon that flows back', 'The kettle\'s ribbon at -500 W.', { value: -500 })), expect: 'flow.forward' },
];
const ribbonRules = [
  rule('ribbon_width', 'typed == 0', 'Leave the width out: a ribbon is as wide as its value times the scale.'),
  rule('forward', 'value >= 0', 'A flow that reverses is two ribbons: give each a value of at least 0, from where it leaves to where it arrives.'),
];

const u32 = (def, range, options) => ({ type: 'u32', unit: '', default: def, range, options });
const providers = {
  sankey: {
    program: put('objects/sankey.wasm', bytes),
    params: {
      align: u32(0, [0, 2], ['justify', 'left', 'right']),
      direction: u32(0, [0, 1], ['right', 'down']),
      gap: { type: 'f64', unit: 'u', default: 16, range: [0, 10000] },
      node_width: { type: 'f64', unit: 'u', default: 12, range: [0, 10000] },
    },
    out: { rows: { columns: { node: 'i64', x: 'f64', y: 'f64' }, max_rows: 16384 } },
    budget: { fuel: 10000000000 },
  },
};
writeFileSync(join(OUT, 'pack.json'), json({
  name: 'flow', version: '1.0.0', license: 'Apache-2.0',
  description: 'flow@1 (#915): flow diagrams. The graph.layout@1 entry sankey, a gen@1 provider that puts nodes in ranks from sources to sinks and stacks each rank; the kind flow.sankey@1, a graph whose bands are as wide as their values times the scale, with its rules flow.balance, flow.forward and flow.band_width and a planted twin per rule; and (#1051) the kind flow.flow3d@1, a 3D ribbon between two anchors value times the scale m wide whose dashes march from source to sink, with its rules flow.ribbon_width and flow.forward and a twin each. Written by scripts/flow-pack.mjs from src/flow.rs.',
  requires: { core: '>=0.0.0', modules: { graph: '>=0.0.0', motion: '>=0.0.0', sandbox: '>=0.0.0', scene3d: '>=0.0.0' } },
  providers,
  entries: { 'graph.layout@1': [{ name: 'sankey', provider: 'sankey', description: 'Ranks from sources to sinks, each node as tall as its larger flow, stacked in its rank by the order of its neighbours.' }] },
  recipes: { 'flow.sankey@1': 'sankey@1.json', 'flow.flow3d@1': 'flow3d@1.json' },
  kinds: {
    'flow.sankey@1': {
      minor: 0, recipe: 'flow.sankey@1', children: [], capabilities: { pickable: true, snap: false },
      rules, examples, twins, migrate: {},
      cost: { class: 'figure', at_defaults: { cpu_ms: 0.2, gpu_ms: 0.5, items: 1 } },
    },
    'flow.flow3d@1': {
      minor: 0, recipe: 'flow.flow3d@1', children: [], capabilities: { pickable: true, snap: false },
      rules: ribbonRules, examples: ribbonExamples, twins: ribbonTwins, migrate: {},
      cost: { class: 'figure', at_defaults: { cpu_ms: 0.2, gpu_ms: 0.5, items: 1 } },
    },
  },
  assets,
}));
console.log(`PASS flow-pack: ${assets.length} assets, the lamp at ${JSON.stringify(centres)}`);
