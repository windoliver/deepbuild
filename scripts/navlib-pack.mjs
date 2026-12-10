import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const assembler = process.argv[2];
if (!assembler) throw Error('usage: node scripts/navlib-pack.mjs <assembler>');
const REPO = join(dirname(fileURLToPath(import.meta.url)), '..');
const OUT = join(REPO, 'packs', 'navlib-1.0.0');
for (const d of ['objects', 'fixtures', 'data']) rmSync(join(OUT, d), { recursive: true, force: true });
for (const f of readdirSync(join(OUT, 'src'))) if (f.endsWith('.wat')) rmSync(join(OUT, 'src', f));

const sha256 = (b) => createHash('sha256').update(b).digest('hex');
const canonical = (v) => Array.isArray(v) ? `[${v.map(canonical).join(',')}]`
  : v !== null && typeof v === 'object' ? `{${Object.keys(v).sort().map((k) => `${JSON.stringify(k)}:${canonical(v[k])}`).join(',')}}`
  : JSON.stringify(v);
const assets = [];
function put(path, bytes) {
  mkdirSync(dirname(join(OUT, path)), { recursive: true });
  writeFileSync(join(OUT, path), bytes);
  const sha = sha256(bytes);
  if (!assets.some((a) => a.path === path)) assets.push({ path, sha256: sha, size: bytes.length });
  return sha;
}
function scratch(f) {
  const dir = mkdtempSync(join(tmpdir(), 'navlib-pack-'));
  try { return f(dir); } finally { rmSync(dir, { recursive: true, force: true }); }
}
const must = (ok, what) => { if (!ok) throw Error(`a fixture's answer doesn't hold: ${what}`); };

const INTERFACE = 'nav.lib@1';
const REF = 'nav.astar@1.0.0';
const EXPORTS = [
  { name: 'path', params: ['i32', 'i32', 'i32', 'i32'], results: ['i32'] },
  { name: 'funnel', params: ['i32', 'i32', 'i32', 'i32', 'i32'], results: ['i32'] },
  { name: 'follow', params: ['i32', 'i32', 'i32', 'i32'], results: ['i32'] },
  { name: 'clamp', params: ['i32', 'f64', 'f64', 'f64', 'f64', 'f64', 'f64', 'i32'], results: ['i32'] },
];
const SIG = Object.fromEntries(EXPORTS.map((e) => [e.name, `(param ${e.params.join(' ')}) (result ${e.results.join(' ')})`]));
const PLANTS = [
  'nav_heuristic_1_5', 'nav_funnel_skips_corner', 'nav_follow_never_slows', 'nav_ignores_budget',
  'nav_follow_never_reports', 'nav_follow_to_next_waypoint', 'nav_follow_waits_for_arrival', 'nav_clamp_end_only',
];

const channel = /channel\s*=\s*"([^"]+)"/.exec(readFileSync(join(REPO, 'rust-toolchain.toml'), 'utf8'))[1];
function library(name, plant) {
  const bytes = scratch((dir) => {
    const out = join(dir, `${name}.o`);
    const run = spawnSync('rustc', [
      '--target', 'wasm32-unknown-unknown', '--crate-type=lib', '--crate-name', 'nav', '--edition', '2021', '--emit=obj',
      '-C', 'opt-level=3', '-C', 'panic=abort', '-C', 'target-cpu=mvp', '-C', 'debuginfo=0',
      '-C', 'target-feature=+bulk-memory,+sign-ext,+nontrapping-fptoint', '--check-cfg', `cfg(${PLANTS.join(',')})`,
      ...(plant ? ['--cfg', plant] : []), '-o', out, join(OUT, 'src', 'nav.rs'),
    ], { encoding: 'utf8', env: { ...process.env, RUSTUP_TOOLCHAIN: channel } });
    if (run.status !== 0) throw Error(`${name} doesn't build: ${run.stderr}`);
    return readFileSync(out);
  });
  const imports = WebAssembly.Module.imports(new WebAssembly.Module(bytes));
  if (JSON.stringify(imports) !== JSON.stringify([{ module: 'env', name: '__linear_memory', kind: 'memory' }])) {
    throw Error(`${name} imports ${JSON.stringify(imports)}: a library imports only the caller's memory`);
  }
  return put(`objects/${name}.wasm`, bytes);
}
const reference = library('nav_astar', null);
const plants = Object.fromEntries(PLANTS.map((p) => [p, library(p, p)]));

const PAGES = 256, WRITES_AT = 65_536, DATA_AT = 1 << 20, RECORDS_AT = 2 << 20, ASSETS_AT = 4 << 20, STATE_AT = 8 << 20;
const GRAPH = ASSETS_AT + 4, QUERY = 96, UNIT = 64, OUT_BYTES = 32;
const FUEL = 10_000_000;

function program(name, text) {
  writeFileSync(join(OUT, 'src', `${name}.wat`), text.trimStart());
  const bytes = scratch((dir) => {
    writeFileSync(join(dir, `${name}.wat`), text);
    const run = spawnSync(assembler, [dir, '--program', join(dir, `${name}.wat`)], { encoding: 'utf8' });
    if (run.status !== 0) throw Error(`${name} doesn't assemble: ${run.stderr}`);
    return readFileSync(join(dir, `${name}.wasm`));
  });
  return put(`objects/${name}.wasm`, bytes);
}
const SIZE = { i32: 4, f64: 8, vec3: 24 };
function offsets(writes) {
  const at = {};
  let off = 0;
  for (const [name, w] of Object.entries(writes)) { at[name] = WRITES_AT + off; off = (off + SIZE[w.type] * w.count + 7) & ~7; }
  return at;
}
const i32 = (x) => `(i32.const ${x})`;
const f64 = (x) => `(f64.const ${Object.is(x, -0) ? '-0.0' : Number.isInteger(x) ? x.toFixed(1) : String(x)})`;
const f64Bytes = (xs) => { const b = Buffer.alloc(8 * xs.length); xs.forEach((x, i) => b.writeDoubleLE(x, 8 * i)); return b; };
const dataText = (b) => Array.from(b, (x) => `\\${x.toString(16).padStart(2, '0')}`).join('');
const head = (module, uses) => `
(module
  (import "env" "__linear_memory" (memory ${PAGES} ${PAGES}))
${uses.map((n) => `  (import "${module}" "${n}" (func $${n} ${SIG[n]}))`).join('\n')}
  (global (export "reads_at") i32 (i32.const 0))
  (global (export "writes_at") i32 (i32.const ${WRITES_AT}))
  (global (export "assets_at") i32 (i32.const ${ASSETS_AT}))`;
const fixture = (name, f) => put(`fixtures/${name}.json`, Buffer.from(`${JSON.stringify({ name, ...f }, null, 2)}\n`));
const item = (prog, writes, graph, links) => ({ kind: 'logic@1', params: { program: prog, writes, assets: [graph], budget: { fuel: FUEL, memory: PAGES / 16 }, ...(links ? { links } : {}) } });

function gridGraph(name, cellSize, radius, cells, diagonal) {
  const sorted = [...cells].sort((p, q) => p[1] - q[1] || p[0] - q[0]);
  const index = new Map(sorted.map((c, i) => [`${c[0]},${c[1]}`, i]));
  const at = (x, z) => index.get(`${x},${z}`);
  const links = [];
  sorted.forEach(([x, z], a) => {
    for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
      if (!dx && !dz) continue;
      const b = at(x + dx, z + dz);
      if (b === undefined) continue;
      if (dx && dz && !(diagonal && at(x + dx, z) !== undefined && at(x, z + dz) !== undefined)) continue;
      links.push({ a, b, cost: Math.fround(Math.hypot(dx, dz) * cellSize) });
    }
  });
  links.sort((p, q) => p.a - q.a || p.b - q.b);
  const headBytes = Buffer.alloc(72);
  headBytes.write('NAVG', 0, 'latin1');
  headBytes.writeUInt32LE(1, 4);
  headBytes.writeUInt32LE(0, 8);
  [radius, 1.8, 0.35, 45, cellSize].forEach((v, i) => headBytes.writeFloatLE(v, 12 + 4 * i));
  headBytes.write(name.slice(0, 32), 32, 'latin1');
  headBytes.writeUInt32LE(sorted.length, 64);
  headBytes.writeUInt32LE(links.length, 68);
  const nodes = Buffer.alloc(12 * sorted.length);
  sorted.forEach(([x, z], i) => { nodes.writeFloatLE(0, 12 * i); nodes.writeInt32LE(x, 12 * i + 4); nodes.writeInt32LE(z, 12 * i + 8); });
  const body = Buffer.alloc(16 * links.length);
  links.forEach((l, i) => { body.writeUInt32LE(l.a, 16 * i); body.writeUInt32LE(l.b, 16 * i + 4); body.writeFloatLE(l.cost, 16 * i + 8); });
  const bytes = Buffer.concat([headBytes, nodes, body]);
  return { name, cell: cellSize, nodes: sorted, links, at, sha: put(`data/${name}.navg`, bytes) };
}
const centre = (g, i) => [(g.nodes[i][0] + 0.5) * g.cell, 0, (g.nodes[i][1] + 0.5) * g.cell];

function searchCost(g, from, to, weight) {
  const out = g.nodes.map(() => []);
  for (const l of g.links) out[l.a].push(l);
  const cost = new Map([[from, 0]]);
  const key = new Map([[from, 0]]);
  const closed = new Set();
  const h = (i) => { const [x, , z] = centre(g, i), [gx, , gz] = centre(g, to); return Math.hypot(x - gx, z - gz) * weight; };
  key.set(from, h(from));
  for (;;) {
    let best = -1;
    for (const [n, f] of key) if (best < 0 || f < key.get(best) || (f === key.get(best) && n < best)) best = n;
    if (best < 0) return null;
    key.delete(best);
    closed.add(best);
    if (best === to) return cost.get(to);
    for (const l of out[best]) {
      if (closed.has(l.b)) continue;
      const c = cost.get(best) + l.cost;
      if (!cost.has(l.b) || c < cost.get(l.b)) { cost.set(l.b, c); key.set(l.b, c + h(l.b)); }
    }
  }
}
const least = (g, from, to) => searchCost(g, from, to, 0);

const maze = [];
const WALLS = [[5, 2, 17], [10, 0, 14], [15, 5, 19], [3, 10, 10], [12, 16, 16]];
const wall = (x, z) => WALLS.some(([wx, z0, z1]) => x === wx && z >= z0 && z <= z1) || (z === 8 && x >= 6 && x <= 9) || (z === 13 && x >= 17);
for (let z = 0; z < 20; z++) for (let x = 0; x < 20; x++) if (!wall(x, z)) maze.push([x, z]);
const mazeGraph = gridGraph('maze', 1, 0.3, maze, true);
const pairCells = [[[1, 1], [18, 18]], [[2, 7], [19, 16]], [[18, 1], [1, 18]], [[2, 11], [19, 14]], [[0, 9], [19, 9]], [[11, 12], [19, 17]], [[8, 19], [19, 0]], [[9, 6], [19, 17]]];
const pairs = pairCells.map(([a, b]) => ({ a: mazeGraph.at(...a), b: mazeGraph.at(...b) }));
const costs = pairs.map((p) => least(mazeGraph, p.a, p.b));
must(costs.every((c) => c !== null), 'every maze pair is joined');
must(pairs.some((p, i) => searchCost(mazeGraph, p.a, p.b, 1.5) > costs[i] + 1e-6), 'a 1.5 × straight-line search takes a dearer route on some maze pair');

const queryInit = (n, kinds, routeAt, cap) => `
  (func (export "init") (param $seed i64) (local $i i32) (local $q i32)
    (loop $each
      (local.set $q (i32.add ${i32(RECORDS_AT)} (i32.mul (local.get $i) ${i32(QUERY)})))
      (memory.copy (local.get $q) (i32.add ${i32(DATA_AT)} (i32.mul (local.get $i) (i32.const 48))) (i32.const 48))
      (i32.store offset=48 (local.get $q) ${i32(kinds)})
      (i32.store offset=52 (local.get $q) (i32.const 0))
      (i32.store offset=56 (local.get $q) (i32.const 0))
      (i32.store offset=60 (local.get $q) (i32.add ${i32(routeAt)} (i32.mul (local.get $i) ${i32(4 * cap)})))
      (i32.store offset=64 (local.get $q) ${i32(cap)})
      (local.set $i (i32.add (local.get $i) (i32.const 1)))
      (br_if $each (i32.lt_u (local.get $i) ${i32(n)}))))`;
const pointsData = (pts) => `(data ${i32(DATA_AT)} "${dataText(f64Bytes(pts.flat(2)))}")`;
const ROUTES_AT = RECORDS_AT + 65_536, CAP = 1024;

const pathsWrites = { count: { type: 'i32', count: pairs.length }, cost: { type: 'f64', count: pairs.length } };
const pathsAt = offsets(pathsWrites);
const pathsProgram = program('paths', `${head(`lib:${INTERFACE}`, ['path'])}
${queryInit(pairs.length, 1, ROUTES_AT, CAP)}
  (func (export "step") (param $k i64) (local $i i32) (local $q i32) (local $r i32)
    (local.set $i (i32.wrap_i64 (local.get $k)))
    (if (i32.ge_u (local.get $i) ${i32(pairs.length)}) (then (return)))
    (local.set $q (i32.add ${i32(RECORDS_AT)} (i32.mul (local.get $i) ${i32(QUERY)})))
    (local.set $r (call $path ${i32(STATE_AT)} ${i32(GRAPH)} (local.get $q) (i32.const 0)))
    (i32.store (i32.add ${i32(pathsAt.count)} (i32.shl (local.get $i) (i32.const 2))) (local.get $r))
    (f64.store (i32.add ${i32(pathsAt.cost)} (i32.shl (local.get $i) (i32.const 3))) (f64.load offset=72 (local.get $q))))
  ${pointsData(pairs.map((p) => [centre(mazeGraph, p.a), centre(mazeGraph, p.b)]))})`);
const pathsFixture = fixture('paths', {
  item: item(pathsProgram, pathsWrites, mazeGraph.sha), track: [], steps: pairs.length,
  expect: { arrays: { [pairs.length - 1]: { cost: costs } }, tolerance: { abs: 1e-9, rel: 0 }, names: { cost: 'pair' } },
  answer: 'Eight pairs on a 20 × 20 grid of 1 m cells with walls, eight-way links costing their length, one pair a step: each route costs the least any search over the links finds (Dijkstra here), so a search led by more than the straight line takes a dearer route on some pair, which this fixture names.',
});

const OPEN = 40, BUDGET = 100;
const openCells = [];
for (let z = 0; z < OPEN; z++) for (let x = 0; x < OPEN; x++) openCells.push([x, z]);
const openGraph = gridGraph('open', 1, 0.3, openCells, false);
const openCost = least(openGraph, 0, openGraph.nodes.length - 1);
const budgetWrites = { done: { type: 'i32', count: 1 }, cost: { type: 'f64', count: 1 } };
const budgetAt = offsets(budgetWrites);
const budgetProgram = program('budget', `${head(`lib:${INTERFACE}`, ['path'])}
${queryInit(1, 1, ROUTES_AT, 4 * OPEN)}
  (func (export "step") (param $k i64) (local $r i32)
    (if (i32.load ${i32(budgetAt.done)}) (then (return)))
    (local.set $r (call $path ${i32(STATE_AT)} ${i32(GRAPH)} ${i32(RECORDS_AT)} ${i32(BUDGET)}))
    (if (i32.eqz (local.get $r)) (then (return)))
    (i32.store ${i32(budgetAt.done)} (local.get $r))
    (f64.store ${i32(budgetAt.cost)} (f64.load offset=72 ${i32(RECORDS_AT)})))
  ${pointsData([[centre(openGraph, 0), centre(openGraph, openGraph.nodes.length - 1)]])})`);
const BUDGET_STEPS = Math.ceil((OPEN * OPEN) / BUDGET) + 1;
const budgetFixture = fixture('budget', {
  item: item(budgetProgram, budgetWrites, openGraph.sha), track: [], steps: BUDGET_STEPS,
  expect: { arrays: { [BUDGET_STEPS - 1]: { done: [2 * OPEN - 1], cost: [openCost] } }, tolerance: { abs: 1e-9, rel: 0 }, fuel: 400_000 },
  answer: `A ${OPEN} × ${OPEN} grid of 1 m cells, corner to corner, with a budget of ${BUDGET} nodes a call: the search ends within ${BUDGET_STEPS} steps on a route of ${2 * OPEN - 1} nodes costing ${openCost}, and no step burns more than 400,000 fuel, which ${BUDGET} nodes a call keep well under and one call through all ${OPEN * OPEN} nodes passes.`,
});

const L = { cell: 0.1, radius: 0.4, corner: [2, 1], from: [0.55, 0, 0.55], to: [2.55, 0, 2.55] };
const lCells = [];
for (let x = 0; x < 30; x++) for (let z = 0; z < 10; z++) lCells.push([x, z]);
for (let x = 20; x < 30; x++) for (let z = 10; z < 30; z++) lCells.push([x, z]);
const lGraph = gridGraph('corridor', L.cell, L.radius, lCells, false);
const WAYS = 4;
const funnelWrites = { ways: { type: 'f64', count: 3 * WAYS }, wcount: { type: 'i32', count: 1 } };
const funnelAt = offsets(funnelWrites);
const funnelProgram = program('funnel', `${head(`lib:${INTERFACE}`, ['path', 'funnel'])}
${queryInit(1, 1, ROUTES_AT, CAP)}
  (func (export "step") (param $k i64) (local $r i32)
    (local.set $r (call $path ${i32(STATE_AT)} ${i32(GRAPH)} ${i32(RECORDS_AT)} (i32.const 0)))
    (if (i32.le_s (local.get $r) (i32.const 0)) (then (return)))
    (i32.store ${i32(funnelAt.wcount)} (call $funnel ${i32(GRAPH)} ${i32(RECORDS_AT)} (local.get $r) ${i32(funnelAt.ways)} ${i32(WAYS)})))
  ${pointsData([[L.from, L.to]])})`);
const middle = [L.corner[0] + L.radius * Math.SQRT1_2, 0, L.corner[1] - L.radius * Math.SQRT1_2];
const funnelFixture = fixture('funnel', {
  item: item(funnelProgram, funnelWrites, lGraph.sha), track: [], steps: 1,
  expect: { arrays: { 0: { ways: [...L.from, ...middle, ...L.to, 0, 0, 0], wcount: [3] } }, tolerance: { abs: 1e-9, rel: 0 } },
  answer: 'An L corridor of 0.1 m cells, 1 m wide, with a capsule of radius 0.4 m, from (0.55, 0.55) to (2.55, 2.55): the funnel turns once, 0.4 m from the inner corner (2, 1) on the diagonal into the leg it leaves, since the upper leg ends at that corner and the lower one runs on, so its waypoints are the start, (2 + 0.4/√2, 0, 1 − 0.4/√2) and the goal.',
});

const STRAIGHT = [[0, 0, 0], [10, 0, 0]];
const CORNER = [[0, 0, 0], [5, 0, 0], [5, 0, 5]];
const HAIRPIN = [[0, 0, 0], [5, 0, 0], [0, 0, 1]];
const probe = (route, at, next = 1) => ({ route, at, speed: 4, arrival: 1, radius: 0.4, next });
const probes = [probe(STRAIGHT, [9.5, 0, 0]), probe(STRAIGHT, [5, 0, 1.0]), probe(STRAIGHT, [5, 0, 0.5]), probe(CORNER, [5, 0, 2]), probe(CORNER, [4.1, 0, 0], 2), probe(CORNER, [4.5, 0, 0]), probe(HAIRPIN, [5.05, 0, 0])];
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
function nearestOn(route, from, p) {
  let best = { j: from, t: 0, d: Infinity };
  for (let j = from; j + 1 < route.length; j++) {
    const a = route[j], b = route[j + 1], e = b.map((v, c) => v - a[c]);
    const ee = e[0] ** 2 + e[1] ** 2 + e[2] ** 2;
    const t = Math.min(1, Math.max(0, ee > 0 ? ((p[0] - a[0]) * e[0] + (p[1] - a[1]) * e[1] + (p[2] - a[2]) * e[2]) / ee : 0));
    const d = dist(p, a.map((v, c) => v + t * e[c]));
    if (d < best.d) best = { j, t, d };
  }
  return best;
}
function followRule(u) {
  const last = u.route.length - 1;
  let at = Math.min(Math.max(u.next, 1), last);
  const reached = () => u.route[at].reduce((s, w, c) => s + (u.at[c] - w) * (w - u.route[at - 1][c]), 0) >= 0;
  const passed = () => { const n = nearestOn(u.route, at - 1, u.at); return reached() || n.j > at || (n.j === at && n.t > 0); };
  while (at < last && passed()) at++;
  const w = u.route[at], d = dist(u.at, w);
  const k = u.speed * (at === last && d < u.arrival ? d / u.arrival : 1) / d;
  let from = at - 1;
  while (from > 0 && dist(u.at, u.route[from]) <= u.arrival) from--;
  return { vel: w.map((v, c) => (v - u.at[c]) * k), next: at, off: nearestOn(u.route, from, u.at).d > 2 * u.radius ? 1 : 0 };
}
const ruled = probes.map(followRule);
must(ruled[0].vel[0] === 2 && ruled[1].off === 1 && ruled[2].off === 0 && ruled[3].next === 2 && ruled[3].vel[2] > 0 && ruled[4].next === 2 && ruled[4].off === 0 && ruled[5].next === 1 && ruled[5].vel[0] === 4 && ruled[6].next === 2, 'the probes read as the rule says');
const ROUTE_DATA = DATA_AT, UNITS_DATA = DATA_AT + 4096;
const routes = [STRAIGHT, CORNER, HAIRPIN];
const routeAt = (r) => ROUTE_DATA + 24 * routes.slice(0, routes.indexOf(r)).reduce((s, x) => s + x.length, 0);
const unitBytes = (u) => { const b = Buffer.alloc(UNIT); [...u.at, u.speed, u.arrival, u.radius].forEach((x, i) => b.writeDoubleLE(x, 8 * i)); b.writeInt32LE(u.next, 48); return b; };
const followWrites = { next: { type: 'i32', count: probes.length }, off: { type: 'i32', count: probes.length }, vel: { type: 'f64', count: 3 * probes.length } };
const followAt = offsets(followWrites);
const U = RECORDS_AT, O = RECORDS_AT + UNIT;
const followProgram = program('follow', `${head(`lib:${INTERFACE}`, ['follow'])}
  (func (export "init") (param $seed i64))
  (func (export "step") (param $k i64)${probes.map((p, i) => `
    (memory.copy ${i32(U)} ${i32(UNITS_DATA + UNIT * i)} ${i32(UNIT)})
    (i32.store ${i32(followAt.next + 4 * i)} (call $follow ${i32(routeAt(p.route))} ${i32(p.route.length)} ${i32(U)} ${i32(O)}))
    (i32.store ${i32(followAt.off + 4 * i)} (i32.load ${i32(O + 28)}))
    (memory.copy ${i32(followAt.vel + 24 * i)} ${i32(O)} (i32.const 24))`).join('')})
  (data ${i32(ROUTE_DATA)} "${dataText(f64Bytes(routes.flat(2)))}")
  (data ${i32(UNITS_DATA)} "${dataText(Buffer.concat(probes.map(unitBytes)))}"))`);
const followFixture = fixture('follow', {
  item: item(followProgram, followWrites, mazeGraph.sha), track: [], steps: 1,
  expect: { arrays: { 0: { next: ruled.map((r) => r.next), off: ruled.map((r) => r.off), vel: ruled.flatMap((r) => r.vel) } }, tolerance: { abs: 1e-9, rel: 0 } },
  answer: 'Seven units at 4 m/s, arrival 1 m, radius 0.4 m: on the straight route (0, 0, 0) to (10, 0, 0), one at (9.5, 0, 0) slows to 2 m/s, one 1.0 m to the side reads off_route and one 0.5 m to the side doesn\'t (the route left to walk, not the next waypoint 5 m on); on the route (0, 0, 0), (5, 0, 0), (5, 0, 5), one at (5, 0, 2) heading for the corner moves on to (5, 0, 5), since the route left to walk lies past the corner, and heads +z; and one at (4.1, 0, 0) already heading for (5, 0, 5) is still rounding the corner 0.9 m off, inside arrival, so the leg into the corner is route left to walk and it doesn\'t read off_route; one at (4.5, 0, 0) heading for the corner keeps heading +x at 4 m/s, since a waypoint short of the goal is left only once the unit reaches it or the route left to walk lies past it, never by coming within arrival, which would cut inside the funnel\'s clearance; and on the hairpin (0, 0, 0), (5, 0, 0), (0, 0, 1) one at (5.05, 0, 0), a step past the turn, moves on to (0, 0, 1), though the route\'s nearest point is still the turn itself.',
});

const STRIP = { cell: 0.2, wide: 6, long: 50, row: 30 };
const stripCells = (withRow) => { const c = []; for (let x = 0; x < STRIP.wide; x++) for (let z = 0; z < STRIP.long; z++) if (!(withRow && z === STRIP.row)) c.push([x, z]); return c; };
const rowStrip = gridGraph('strip_row', STRIP.cell, 0.3, stripCells(true), false);
const moves = [
  { from: [0.6, 0, 5.0], to: [2.2, 0, 6.0], cut: 1, point: [1.2, 0, 5.375] },
  { from: [0.6, 0, 5.0], to: [1.0, 0, 5.8], cut: 0, point: [1.0, 0, 5.8] },
  { from: [0.6, 0, 5.0], to: [0.6, 0, 8.0], cut: 1, point: [0.6, 0, 6.0] },
];
const clampProgram = (name, module, calls) => {
  const w = { cut: { type: 'i32', count: calls.length }, point: { type: 'f64', count: 3 * calls.length } };
  const at = offsets(w);
  return { writes: w, prog: program(name, `${head(module, ['clamp'])}
  (func (export "init") (param $seed i64))
  (func (export "step") (param $k i64)${calls.map((c, i) => `
    (i32.store ${i32(at.cut + 4 * i)} (call $clamp ${i32(GRAPH)} ${[...c.from, ...c.to].map(f64).join(' ')} ${i32(at.point + 24 * i)}))`).join('')}))`) };
};
const clampDriver = clampProgram('clamp', `lib:${INTERFACE}`, moves);
const clampFixture = fixture('clamp', {
  item: item(clampDriver.prog, clampDriver.writes, rowStrip.sha), track: [], steps: 1,
  expect: { arrays: { 0: { cut: moves.map((m) => m.cut), point: moves.flatMap((m) => m.point) } }, tolerance: { abs: 1e-9, rel: 0 }, names: { cut: 'call' } },
  answer: 'A strip of 0.2 m cells, 6 wide and 50 long, with row 30 (z 6.0 to 6.2) left out: a move from (0.6, 0, 5) toward (2.2, 0, 6) is cut where it meets the long edge x = 1.2, at (1.2, 0, 5.375); a move that stays inside reaches its end; a move across the missing row stops at its near edge, (0.6, 0, 6.0). Each call\'s cut is named.',
});

const plainStrip = gridGraph('strip', STRIP.cell, 0.3, stripCells(false), false);
const own = clampProgram('clamp_own', 'lib:nav.astar', [{ from: [0.6, 0, 5.0], to: [1.0, 0, 7.3] }]);
const ownFixture = fixture('clamp_own', {
  item: item(own.prog, own.writes, plainStrip.sha, [{ name: REF, asset: reference }]), track: [], steps: 1,
  expect: { arrays: { 0: { cut: [0], point: [1.0, 0, 7.3] } }, tolerance: 'exact' },
  answer: 'nav.astar by its own name: a move inside the whole strip from (0.6, 0, 5) to (1.0, 0, 7.3) reaches its end.',
});

const fixtures = [pathsFixture, budgetFixture, funnelFixture, followFixture, clampFixture];
const planted = PLANTS.map((p) => plants[p]);
const manifest = {
  name: 'navlib', version: '1.0.0', license: 'Apache-2.0',
  description: 'nav.lib@1 (#925): paths over a nav.graph@1 or @2 asset as a linked library, outside any genre kit. path(s, g, q, budget) searches by A* with the straight-line heuristic over the links\' costs from a query\'s from to its to, following the link kinds it names, skipping nodes its overlay blocks and wall links its link overlay leaves closed, ties by node index; it expands at most budget nodes a call and keeps its search in the state at s, so a long search splits across steps. funnel turns the route into waypoints on the shared edges of its cells or polygons, kept the graph\'s capsule radius off each corner; follow gives a unit\'s velocity toward its next waypoint, slowing inside arrival of the last, moving on once it reaches a waypoint or the route left to walk lies past it, and off_route past twice its radius; clamp cuts a straight move where its centre would leave the walkable nodes. It reads the graph\'s cell, radius and climb as the shortest decimals their binary32 values hold. Its fixtures\' expected values are worked here from first principles (a Dijkstra search, the corridor\'s corner, the follow rule, the strip\'s edges); its eight planted libraries each fail one. Written by scripts/navlib-pack.mjs; the library is src/nav.rs and each program\'s text is in src/.',
  requires: { core: '>=0.0.0', modules: { logic: '>=0.0.0', sandbox: '>=0.0.0' } },
  interfaces: {
    [INTERFACE]: { exports: EXPORTS, fixtures, planted, plants, digest: sha256(canonical({ exports: EXPORTS, layout: null, fixtures })) },
  },
  libs: { [REF]: { asset: reference, exports: EXPORTS.map((e) => e.name), fixtures: [ownFixture], implements: [INTERFACE] } },
  assets,
};
writeFileSync(join(OUT, 'pack.json'), `${JSON.stringify(manifest, null, 2)}\n`);
console.log(`wrote ${OUT}: ${assets.length} assets; ${INTERFACE} digest ${manifest.interfaces[INTERFACE].digest}`);
