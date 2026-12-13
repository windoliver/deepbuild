import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO = join(dirname(fileURLToPath(import.meta.url)), '..');
const OUT = join(REPO, 'packs', 'circuit-2.1.0');
const BASE = join(REPO, 'packs', 'circuit-2.0.0');
const PACK = 'deepbuild/circuit@2.1.0';
const KIND = 'circuit.diagram@1';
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
  const dir = mkdtempSync(join(tmpdir(), 'ladder-pack-'));
  try {
    const out = join(dir, 'ladder.wasm');
    const run = spawnSync('rustc', [
      '--target', 'wasm32-unknown-unknown', '--crate-type=cdylib', '--crate-name', 'ladder', '--edition', '2021',
      '-C', 'opt-level=3', '-C', 'panic=abort', '-C', 'target-cpu=mvp', '-C', 'debuginfo=0', '-C', 'strip=symbols',
      '-C', 'target-feature=+bulk-memory,+sign-ext,+nontrapping-fptoint',
      ...['params_at', 'assets_at', 'out_at'].flatMap((symbol) => ['-C', `link-arg=--export=${symbol}`]),
      '-C', `link-arg=--initial-memory=${MEMORY}`, '-C', `link-arg=--max-memory=${MEMORY}`,
      '-o', out, 'src/ladder.rs',
    ], { cwd: OUT, encoding: 'utf8', env: { ...process.env, RUSTUP_TOOLCHAIN: channel } });
    if (run.status !== 0) throw Error(`ladder doesn't build: ${run.stderr}`);
    const bytes = readFileSync(out);
    const module = new WebAssembly.Module(bytes);
    if (WebAssembly.Module.imports(module).length) throw Error('ladder imports something: a provider imports nothing');
    const exported = WebAssembly.Module.exports(module).map((e) => e.name);
    for (const need of ['memory', 'gen', 'params_at', 'assets_at', 'out_at']) if (!exported.includes(need)) throw Error(`ladder exports no ${need}`);
    return bytes;
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

function columns(graph, sets) {
  const byte = (s) => Buffer.from(s);
  const nodes = [...graph.nodes].sort((p, q) => Buffer.compare(byte(p.id), byte(q.id)));
  const edges = [...graph.edges].sort((p, q) => Buffer.compare(byte(p.id), byte(q.id)));
  const row = new Map(nodes.map((n, i) => [n.id, i]));
  const set = new Map(sets.flatMap((list, k) => list.map((id) => [id, k])));
  const g = Buffer.alloc(40 + 40 * nodes.length + 16 * edges.length);
  g.writeUInt32LE(nodes.length, 0);
  g.writeUInt32LE(edges.length, 4);
  [24, 48, 12].forEach((v, i) => g.writeDoubleLE(v, 8 + 8 * i));
  nodes.forEach((n, i) => {
    g.writeDoubleLE(n.w, 40 + 40 * i);
    g.writeDoubleLE(n.h, 48 + 40 * i);
    g.writeInt32LE(set.get(n.id) ?? -1, 76 + 40 * i);
  });
  edges.forEach((e, k) => {
    const at = 40 + 40 * nodes.length + 16 * k;
    g.writeUInt32LE(row.get(e.a), at);
    g.writeUInt32LE(row.get(e.b), at + 4);
    g.writeFloatLE(1, at + 8);
    g.writeUInt32LE(1, at + 12);
  });
  return { nodes, bytes: g };
}

function laid(bytes, graph, sets) {
  const e = new WebAssembly.Instance(new WebAssembly.Module(bytes), {}).exports;
  const view = new DataView(e.memory.buffer);
  const { nodes, bytes: g } = columns(graph, sets);
  view.setUint32(e.assets_at.value, g.length, true);
  new Uint8Array(e.memory.buffer).set(g, e.assets_at.value + 4);
  e.gen(0n);
  const out = e.out_at.value;
  const n = view.getUint32(out, true);
  return Object.fromEntries(Array.from({ length: n }, (_, i) => [nodes[Number(view.getBigInt64(out + 4 + 8 * i, true))].id, [view.getFloat64(out + 4 + 8 * (n + i), true), view.getFloat64(out + 4 + 8 * (2 * n + i), true)]]));
}

const k = 0.5523;
const circle = (cx, cy, r) => [
  ['M', cx + r, cy], ['C', cx + r, cy + k * r, cx + k * r, cy + r, cx, cy + r], ['C', cx - k * r, cy + r, cx - r, cy + k * r, cx - r, cy],
  ['C', cx - r, cy - k * r, cx - k * r, cy - r, cx, cy - r], ['C', cx + k * r, cy - r, cx + r, cy - k * r, cx + r, cy], ['Z'],
];
const line = (...xy) => xy.reduce((out, v, i) => (i % 2 ? out : [...out, [i ? 'L' : 'M', v, xy[i + 1]]]), []);
const leads = (top, bottom) => [...line(0, -32, 0, top), ...line(0, bottom, 0, 32)];
const box = (w, h) => line(-w / 2, -h / 2, w / 2, -h / 2, w / 2, h / 2, -w / 2, h / 2).concat([['Z']]);
const two = { from: [0, -32], to: [0, 32] };
const rays = [...line(-14, -14, -19, -19), ...line(14, -14, 19, -19), ...line(-14, 14, -19, 19), ...line(14, 14, 19, 19), ...line(-19, 0, -25, 0), ...line(19, 0, 25, 0)];
const blade = (on) => (on ? line(0, 10, 0, -10) : line(0, 10, -11, -8));
const pole = (y, on) => (on ? line(-8, y, 8, y) : line(-8, y, 6, y - 10));
const coil = (x, bulge) => [['M', x, -24], ...[0, 1, 2, 3].map((j) => ['C', x + bulge, -24 + 12 * j, x + bulge, -12 + 12 * j, x, -12 + 12 * j])];

const CLEARANCE = 12;
const RAIL = 80 + CLEARANCE;
const SYMBOLS = {
  source_ac: { w: 36, h: 64, ports: two, body: [...leads(-14, 14), ...circle(0, 0, 14), ['M', -7, 0], ['C', -4, -9, -2, -9, 0, 0], ['C', 2, 9, 4, 9, 7, 0]] },
  source_dc: { w: 36, h: 64, ports: two, body: [...leads(-5, 5), ...line(-14, -5, 14, -5), ...line(-7, 5, 7, 5)] },
  resistor: { w: 24, h: 64, ports: two, body: [...leads(-16, 16), ...box(16, 32)] },
  box: { w: 32, h: 64, ports: two, body: [...leads(-14, 14), ...box(24, 28)], lit: box(16, 20) },
  lamp: { w: 36, h: 64, ports: two, body: [...leads(-13, 13), ...circle(0, 0, 13), ...line(-9.2, -9.2, 9.2, 9.2), ...line(9.2, -9.2, -9.2, 9.2)], lit: rays },
  heater: { w: 32, h: 64, ports: two, body: [...leads(-16, 16), ...box(20, 32), ...line(-10, -6, 10, -6), ...line(-10, 0, 10, 0), ...line(-10, 6, 10, 6)], lit: [['M', 15, -12], ['C', 19, -8, 11, -4, 15, 0], ['C', 19, 4, 11, 8, 15, 12]] },
  motor: { w: 36, h: 64, ports: two, body: [...leads(-13, 13), ...circle(0, 0, 13), ...line(-6, 6, -6, -6, 0, 2, 6, -6, 6, 6)], lit: [['M', 17, -8], ['C', 23, -3, 23, 3, 17, 8]] },
  bell: { w: 36, h: 64, ports: two, body: [...line(0, -32, 0, -8), ...line(0, 12, 0, 32), ['M', -12, 8], ['C', -12, -13, 12, -13, 12, 8], ['Z'], ...line(0, 8, 0, 12)], lit: [['M', 16, -6], ['C', 20, -2, 20, 2, 16, 6], ['M', 20, -10], ['C', 26, -4, 26, 4, 20, 10]] },
  socket: { w: 36, h: 64, ports: two, body: [...leads(-13, 13), ...circle(0, 0, 13), ...line(-4, -5, -4, 5), ...line(4, -5, 4, 5)], lit: circle(0, 0, 17) },
  switch: { w: 28, h: 64, ports: two, body: [...leads(-12, 12), ...circle(0, -12, 2), ...circle(0, 12, 2)], open: blade(false), closed: blade(true) },
  connector: { w: 28, h: 64, ports: two, body: [...line(0, -32, 0, -8), ...line(0, 10, 0, 32), ...line(-6, -14, 0, -8, 6, -14), ...circle(0, 10, 2)], open: line(0, 8, 0, 1), closed: line(0, 8, 0, -9) },
  fuse: { w: 24, h: 64, ports: two, body: [...leads(-14, 14), ...box(12, 28)], open: [...line(0, -14, 0, -4), ...line(0, 4, 0, 14), ...line(-3, -4, 3, 4)], closed: line(0, -14, 0, 14) },
  breaker: { w: 28, h: 64, ports: two, body: [...leads(-12, 12), ...line(-4, -16, 4, -8), ...line(4, -16, -4, -8), ...circle(0, 12, 2)], open: blade(false), closed: line(0, 10, 0, -12) },
  fault: { w: 28, h: 64, ports: two, body: [...leads(-12, 12), ...line(-6, -12, 6, -12), ...line(-6, 12, 6, 12)], open: line(-3, -2, 3, 2), closed: line(-6, -12, 4, -2, -4, 2, 6, 12) },
  changeover: {
    w: 40, h: 64, ports: { common: [0, -32], a: [-12, 32], b: [12, 32] },
    body: [...line(0, -32, 0, -12), ...circle(0, -12, 2), ...line(-12, 32, -12, 12), ...line(12, 32, 12, 12), ...circle(-12, 12, 2), ...circle(12, 12, 2)],
    a: line(0, -10, -11, 10), b: line(0, -10, 11, 10),
  },
  rcd: {
    w: 56, h: 2 * RAIL, ports: { 'live.0': [-28, -RAIL], 'live.1': [28, -RAIL], 'neutral.0': [-28, RAIL], 'neutral.1': [28, RAIL] },
    body: [...box(40, 160), ...line(-28, -RAIL, -10, -RAIL), ...line(10, -RAIL, 28, -RAIL), ...line(-28, RAIL, -10, RAIL), ...line(10, RAIL, 28, RAIL),
      ...circle(-10, -RAIL, 2), ...circle(10, -RAIL, 2), ...circle(-10, RAIL, 2), ...circle(10, RAIL, 2), ...circle(0, 0, 8), ...line(0, -RAIL + 8, 0, -8), ...line(0, 8, 0, RAIL - 8)],
    open: [...pole(-RAIL, false), ...pole(RAIL, false)], closed: [...pole(-RAIL, true), ...pole(RAIL, true)],
  },
  transformer: {
    w: 56, h: 2 * RAIL, ports: { 'primary.0': [-28, -RAIL], 'primary.1': [-28, RAIL], 'secondary.0': [28, -RAIL], 'secondary.1': [28, RAIL] },
    body: [...line(-28, -RAIL, -12, -RAIL, -12, -24), ...line(-28, RAIL, -12, RAIL, -12, 24), ...coil(-12, 9), ...line(-3, -28, -3, 28), ...line(3, -28, 3, 28),
      ...coil(12, -9), ...line(12, -24, 12, -RAIL, 28, -RAIL), ...line(12, 24, 12, RAIL, 28, RAIL)],
  },
  meter: { w: 36, h: 36, ports: {}, body: [...circle(0, 0, 14), ...line(0, 4, 7, -7), ...line(-8, 6, 8, 6)] },
  wire: { w: 28, h: 12, ports: {}, body: [...line(-12, 0, 12, 0), ...circle(-12, 0, 2), ...circle(12, 0, 2)] },
  earth: { w: 28, h: 40, ports: { from: [0, -20] }, body: [...line(0, -20, 0, 0), ...line(-12, 0, 12, 0), ...line(-8, 5, 8, 5), ...line(-4, 10, 4, 10)] },
  junction: { w: 8, h: 8, ports: {}, body: circle(0, 0, 3) },
};
const LOADS = ['box', 'lamp', 'heater', 'motor', 'bell', 'socket'];
const TURNS = { up: ([x, y]) => [x, y], down: ([x, y]) => [x, -y], right: ([x, y]) => [y, x], left: ([x, y]) => [-y, x] };
const round = (v) => Math.round(v * 100) / 100 + 0;
function d(path, turn) {
  return path.map(([c, ...xy]) => [c, ...xy.reduce((out, v, i) => (i % 2 ? out : [...out, ...TURNS[turn]([v, xy[i + 1]]).map(round)]), [])].join(' ')).join(' ');
}
function side([x, y], w) {
  if (Math.abs(x) < w / 2) return y < 0 ? [0, -1] : [0, 1];
  return x < 0 ? [-1, 0] : [1, 0];
}
const ARROW = 5;
function arrow([px, py], [ox, oy], into) {
  const [cx, cy] = [px - ox * 6, py - oy * 6];
  const [dx, dy] = into ? [-ox, -oy] : [ox, oy];
  const [qx, qy] = [-dy, dx];
  const pts = [[cx + dx * ARROW, cy + dy * ARROW], [cx - dx * ARROW + qx * ARROW, cy - dy * ARROW + qy * ARROW], [cx - dx * ARROW - qx * ARROW, cy - dy * ARROW - qy * ARROW]];
  return `M ${pts.map((p) => p.map(round).join(' ')).join(' L ')} Z`;
}
const literal = (text) => `\\${text}`;
function turned(s, turn) {
  const across = turn === 'right' || turn === 'left';
  const [w, h] = across ? [s.h, s.w] : [s.w, s.h];
  const ports = Object.fromEntries(Object.entries(s.ports).map(([name, at]) => [name, TURNS[turn](at).map(round)]));
  const arrows = Object.fromEntries(Object.entries(ports).map(([name, at]) => {
    const out = side(at, w);
    return [name, { into: literal(arrow(at, out, true)), out: literal(arrow(at, out, false)) }];
  }));
  const states = Object.fromEntries(['open', 'closed', 'a', 'b', 'lit'].map((state) => [state, s[state] ? literal(d(s[state], turn)) : literal('M 0 0')]));
  return { w, h, d: literal(d(s.body, turn)), ports, arrows, ...states, label: [round(w / 2 + 6), 4] };
}
const table = Object.fromEntries(Object.entries(SYMBOLS).map(([name, s]) => [name, Object.fromEntries(Object.keys(TURNS).map((turn) => [turn, turned(s, turn)]))]));

const SWITCHED = ['switch', 'connector', 'fuse', 'breaker', 'rcd', 'fault'];
const QUANTITIES = { i_rms: { unit: 'A', precision: 2 }, p: { unit: 'W', precision: 0 }, v: { unit: 'V', precision: 0 }, kwh: { unit: 'kWh', precision: 3 } };
const inputs = {
  circuit: { type: 'ID', default: null, about: 'the logic@1 item whose circuit it draws' },
  parts: { type: 'records', default: [], about: '[part ID]: the parts it shows, each with its wires; every part when empty' },
  draws: { type: 'record', default: {}, about: `{part ID → ${LOADS.join(' | ')}}: what a load draws as; a box without one` },
  label: { type: 'record', default: {}, about: '{part ID → text | {copy}}: a label beside the part' },
  values: { type: 'record', default: {}, about: `{part ID → ${Object.keys(QUANTITIES).join(' | ')}}: a bound value beside the part, with its unit` },
  arrows: { type: 'bool', default: true, about: 'an arrow on each wire while the part it leads to carries current' },
  at: { type: 'range', default: [0, 0], about: 'the top left of the diagram\'s room, in u' },
  size: { type: 'range', default: [880, 460], about: 'the room the diagram is centred in and spreads its columns over, in u' },
};
const look = 'has(loads, n.kind) ? ((has(draws, n.id) && has(looks, draws[n.id])) ? draws[n.id] : boxed) : n.kind';
const child = (when, state, expr, vars, extra = {}) => ({
  op: 'mark', kind: 'path@1', repeat: { over: 'nodes', as: 'n' }, when,
  let: { s: `table[${look}][n.turn]` },
  parent: 'id(instance, symbol, i)',
  params: { d: `s.${state}`, paint: { stroke: { role: extra.role ?? 'ink', width: 2 } } },
  at: { pos: [0, 0, 0] },
  adjust: { opacity: 0 },
  drivers: { shown: { target: literal('adjust/opacity'), expr: literal(expr), vars } },
});
const recipe = {
  id: 'circuit.diagram', version: '1.0', title: 'Circuit diagram', license: 'Apache-2.0', author: 'DeepBuild',
  description: 'A circuit\'s diagram drawn from the logic item\'s own circuit: a graph@1 of one symbol a part and a junction a node three or more terminals share, laid out by ladder and routed orthogonally with hops; each switch, breaker, fuse, RCD, connector and changeover drawn from its part\'s on, each load lit while its p is above 0, an arrow on each wire while the part it leads to carries current, and bound values beside the parts values names.',
  inputs,
  let: {
    nodes: { each: { part: 'circuit#nodes' } },
    edges: { each: { part: 'circuit#edges' } },
    wires: { each: { part: 'circuit#wires' } },
    sets: { each: { part: 'circuit#ladder' } },
    table,
    looks: Object.fromEntries(LOADS.map((l) => [l, 1])),
    quantities: QUANTITIES,
    count: 'len(nodes)',
    columns: 'max(len(sets) / 4, 1)',
    gap: 'max(24, min(96, (size[0] - columns * 48) / max(columns - 1, 1)))',
    graph_nodes: {
      repeat: {
        over: 'nodes', as: 'n',
        let: { s: `table[${look}][n.turn]` },
        of: { id: 'n.id', kind: 'n.graph_kind', w: 's.w', h: 's.h', ports: 's.ports', item: 'n.part >= 0 ? id(instance, symbol, n.i) : id(instance, junction, n.i)' },
      },
    },
  },
  steps: {
    wiring: {
      op: 'item', kind: 'graph@1', parent: 'instance',
      params: {
        graph: { nodes: 'graph_nodes', edges: 'edges' },
        layout: { algo: literal('ladder'), seed: 1, sets: 'sets', spacing: { node: 24, rank: 'gap', edge: CLEARANCE } },
        route: { mode: literal('orthogonal'), crossing: literal('hop'), clearance: CLEARANCE },
      },
      at: { pos: ['at[0] + size[0] / 2', 'at[1] + size[1] / 2', 0] },
    },
    symbol: {
      op: 'mark', kind: 'path@1', repeat: { over: 'nodes', as: 'n' }, when: 'n.part >= 0', parent: 'instance',
      let: { s: `table[${look}][n.turn]` },
      params: { d: 's.d', paint: { stroke: { role: 'ink', width: 2 } } },
    },
    junction: {
      op: 'mark', kind: 'path@1', repeat: { over: 'nodes', as: 'n' }, when: 'n.part < 0', parent: 'instance',
      params: { d: 'table.junction.up.d', paint: { fill: { role: 'ink' }, stroke: { role: 'ink', width: 2 } } },
    },
    open: child('has(switched, n.kind)', 'open', '(on == 0) ? 1 : 0', { on: 'n.reads.on' }),
    closed: child('has(switched, n.kind)', 'closed', '(on == 1) ? 1 : 0', { on: 'n.reads.on' }),
    at_a: child('has(changeovers, n.kind)', 'a', '(on == 1) ? 1 : 0', { on: 'n.reads.on' }),
    at_b: child('has(changeovers, n.kind)', 'b', '(on == 2) ? 1 : 0', { on: 'n.reads.on' }),
    lit: child('has(loads, n.kind)', 'lit', '(p > 0) ? 1 : 0', { p: 'n.reads.p' }, { role: 'accent' }),
    arrow: {
      op: 'mark', kind: 'path@1', repeat: { over: 'wires', as: 'w' }, when: 'arrows',
      let: { n: 'nodes[w.part]', s: `table[${look}][n.turn]` },
      parent: 'id(instance, symbol, w.part)',
      params: { d: 'w.into ? s.arrows[w.port].into : s.arrows[w.port].out', paint: { fill: { role: 'accent' } } },
      at: { pos: [0, 0, 0] },
      adjust: { opacity: 0 },
      drivers: { shown: { target: literal('adjust/opacity'), expr: 'w.expr', vars: 'w.vars' } },
    },
    value: {
      op: 'mark', kind: 'text@1', repeat: { over: 'nodes', as: 'n' }, when: 'n.part >= 0 && has(values, n.id) && has(quantities, values[n.id])',
      let: { s: `table[${look}][n.turn]`, q: 'values[n.id]' },
      parent: 'id(instance, symbol, i)',
      params: {
        text: { counter: { source: literal('data/value'), format: 'quantities[q]' } },
        data: { value: 0 }, font: literal('body'), size: 13, align: literal('start'), paint: { fill: { role: 'ink' } },
      },
      at: { pos: ['s.label[0]', 's.label[1]', 0] },
      drivers: { shown: { target: literal('params/data/value'), expr: 'n.values[q].expr', vars: 'n.values[q].vars' } },
    },
    label: {
      op: 'mark', kind: 'text@1', repeat: { over: 'nodes', as: 'n' }, when: 'n.part >= 0 && has(label, n.id)',
      let: { s: `table[${look}][n.turn]` },
      parent: 'id(instance, symbol, i)',
      params: { text: 'label[n.id]', font: literal('body'), size: 13, align: literal('start'), paint: { fill: { role: 'muted' } } },
      at: { pos: ['s.label[0]', 's.label[1] - 16', 0] },
    },
  },
  outputs: {
    values: {
      misdrawn: `sum(k, 0, count - 1, has(draws, nodes[k].id) ? ((has(loads, nodes[k].kind) && has(looks, draws[nodes[k].id])) ? 0 : 1) : 0)`,
      unvalued: `sum(k, 0, count - 1, has(values, nodes[k].id) ? (has(quantities, values[nodes[k].id]) ? 0 : 1) : 0)`,
    },
  },
};
recipe.let = { switched: Object.fromEntries(SWITCHED.map((s) => [s, 1])), changeovers: { changeover: 1 }, loads: { load: 1 }, boxed: literal('box'), ...recipe.let };

const bytes = program();
const LAMP = {
  nodes: [{ id: 'mains', w: 36, h: 64 }, { id: 'sw', w: 64, h: 28 }, { id: 'lamp', w: 36, h: 64 }],
  edges: [{ id: 'wire:live', a: 'mains', b: 'sw' }, { id: 'wire:lamp_in', a: 'sw', b: 'lamp' }, { id: 'wire:neutral', a: 'lamp', b: 'mains' }],
};
const centres = laid(bytes, LAMP, [[], ['mains'], [], [], ['sw'], [], [], [], [], ['lamp'], [], []]);
const want = { mains: [-98, 7], sw: [0, -37], lamp: [98, 7] };
for (const [id, [x, y]] of Object.entries(want)) {
  if (centres[id][0] !== x || centres[id][1] !== y) throw Error(`ladder puts ${id} at ${centres[id]}, not ${[x, y]}`);
}

const fixture = (name) => JSON.parse(readFileSync(join(BASE, 'fixtures', `${name}.json`), 'utf8'));
const base = JSON.parse(readFileSync(join(BASE, 'pack.json'), 'utf8'));
const [refName, refEntry] = Object.entries(base.libs)[0];
const LICENSE = { id: 'Apache-2.0', terms: 'Apache License 2.0.', shareable: true, credit: 'DeepBuild\'s circuit pack.' };
function example(name, title, description, params) {
  const f = fixture(name);
  const reads = [...new Set(f.item.params.circuit.parts.flatMap((p) => Object.entries(p).filter(([k]) => k.endsWith('_by')).map(([, v]) => v)))];
  const items = {
    cam: { kind: 'camera@1', params: { projection: 'orthographic', target: [480, 270, 0], view_width: 960 } },
    diagram: { kind: KIND, params: { circuit: 'power', at: [40, 40], size: [880, 460], ...params } },
    power: { kind: 'logic@1', params: { ...f.item.params, links: [{ name: refName, asset: refEntry.asset }] } },
  };
  return {
    format: 1, profile: 'film', title, description, size: [960, 540], seed: 3607, camera: 'cam',
    transport: { span: '1s', frame_rate: [60, 1] },
    requires: { modules: { graph: '^1', input: '^1', logic: '^1' } }, packs: [PACK],
    controls: Object.fromEntries(reads.map((c) => [c, { kind: 'slider', class: 'document', label: c, role: 'slider', range: [0, 1], default: 0, increment: 1 }])),
    items: Object.fromEntries(Object.entries(items).map(([id, item], j) => [id, { id, name: id, order: `a${j}`, ...item }])),
    assets: { circuit_program: { sha256: f.item.params.program, license: LICENSE } },
  };
}
const kept = (dir, name, doc) => put(`${dir}/${name}.json`, json(doc));
const examples = [
  kept('examples', 'lamp', example('lamp_own', 'A lamp on the mains', 'A 60 W lamp straight on a 230 V source, drawn as a lamp with its current beside it.', { draws: { lamp: 'lamp' }, values: { lamp: 'i_rms' } })),
  kept('examples', 'doorbell', example('doorbell', 'A doorbell', 'A bell on the 12 V side of a transformer from the mains, drawn as a bell with its power beside it.', { draws: { bell: 'bell' }, values: { bell: 'p' } })),
];
const twins = [
  { example: kept('twins', 'misdrawn', example('doorbell', 'A transformer drawn as a lamp', 'The doorbell with its transformer drawn as a lamp, which only a load draws as.', { draws: { transformer: 'lamp' } })), expect: 'circuit.draws' },
  { example: kept('twins', 'unvalued', example('lamp_own', 'A value of no quantity', 'The lamp with its value asking for ohms, which no part\'s arrays hold.', { values: { lamp: 'ohms' } })), expect: 'circuit.values' },
];
const rule = (code, expr, fix) => ({ code: `circuit.${code}`, expr, at: 'rest', fix, refuses: true });
const rules = [
  rule('draws', 'misdrawn == 0', `Name a load in draws, as one of ${LOADS.join(', ')}.`),
  rule('values', 'unvalued == 0', `Ask values for one of ${Object.keys(QUANTITIES).join(', ')}.`),
];

writeFileSync(join(OUT, 'diagram@1.json'), json(recipe));
const providers = {
  ladder: {
    program: put('objects/ladder.wasm', bytes),
    params: {},
    out: { rows: { columns: { node: 'i64', x: 'f64', y: 'f64' }, max_rows: 16384 } },
    budget: { fuel: 10000000000 },
  },
};
writeFileSync(join(OUT, 'pack.json'), json({
  name: 'circuit', version: '2.1.0', license: 'Apache-2.0',
  description: `circuit@2's diagram (#3607): the kind ${KIND}, which draws a logic item's own circuit as a graph@1 of one symbol a part, a junction a node three or more terminals share and a wire a pair of terminals one node joins, each state drawn from the solve; the graph.layout@1 entry ladder, a gen@1 provider that stands each source in the first column, lays parts in series on the rails and stacks each rung in its own column in the order the circuit declares them; and the kind rules circuit.draws and circuit.values with a planted twin each. Its symbol table is in diagram@1.json. Written by scripts/circuit-diagram-pack.mjs from src/ladder.rs.`,
  requires: { core: '>=0.0.0', modules: { graph: '>=0.0.0', logic: '>=0.0.0', sandbox: '>=0.0.0' } },
  providers,
  entries: { 'graph.layout@1': [{ name: 'ladder', provider: 'ladder', description: 'A circuit\'s ladder: each source in the first column, parts in series on the top and bottom rails, each rung in its own column in the order its sets give, a two-pole part standing across both rails.' }] },
  recipes: { [KIND]: 'diagram@1.json' },
  kinds: {
    [KIND]: {
      minor: 0, recipe: KIND, children: [], capabilities: { pickable: true, snap: false },
      rules, examples, twins, migrate: {},
      cost: { class: 'figure', at_defaults: { cpu_ms: 0.5, gpu_ms: 0.5, items: 40 } },
    },
  },
  assets,
}));
const canonical = (v) => (Array.isArray(v) ? `[${v.map(canonical).join(',')}]` : v && typeof v === 'object' ? `{${Object.keys(v).sort().map((k) => `${JSON.stringify(k)}:${canonical(v[k])}`).join(',')}}` : JSON.stringify(typeof v === 'string' ? v.normalize('NFC') : v));
const manifest = { ...JSON.parse(readFileSync(join(OUT, 'pack.json'), 'utf8')), id: 'deepbuild/circuit', recipes: { [KIND]: JSON.parse(readFileSync(join(OUT, 'diagram@1.json'), 'utf8')) } };
manifest.assets = manifest.assets.map((a) => ({ ...a, hex: readFileSync(join(OUT, a.path)).toString('hex') }));
const SHIPPED = join(REPO, 'crates', 'deep-canvas', 'src', 'document', 'packs', 'shipped.json');
const shipped = { ...JSON.parse(readFileSync(SHIPPED, 'utf8')), [PACK]: `d1:${sha256(canonical(manifest))}` };
writeFileSync(SHIPPED, `${JSON.stringify(Object.fromEntries(Object.entries(shipped).sort(([a], [b]) => (a < b ? -1 : 1))), null, 2)}\n`);
console.log(`PASS circuit-diagram-pack: ${assets.length} assets, shipped as ${shipped[PACK]}, the lamp laid at ${JSON.stringify(centres)}`);
