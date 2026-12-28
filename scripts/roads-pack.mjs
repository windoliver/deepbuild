import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const assembler = process.argv[2];
if (!assembler) throw Error('usage: node scripts/roads-pack.mjs <assembler>');
const REPO = join(dirname(fileURLToPath(import.meta.url)), '..');
const OUT = join(REPO, 'packs', 'roads-1.0.0');
for (const d of ['objects', 'fixtures']) rmSync(join(OUT, d), { recursive: true, force: true });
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
  const dir = mkdtempSync(join(tmpdir(), 'roads-pack-'));
  try { return f(dir); } finally { rmSync(dir, { recursive: true, force: true }); }
}

const INTERFACE = 'roads@1';
const REF = 'roads_ref@1.0.0';
const EXPORTS = [
  { name: 'graph', params: ['i32', 'i32'], results: [] },
  { name: 'vehicle', params: ['i32', 'i32', 'f64', 'f64', 'i32'], results: [] },
  { name: 'go', params: ['i32', 'i64', 'i32'], results: [] },
];
const PLANTS = ['roads_ignores_red', 'roads_drives_backwards', 'roads_drops_vehicle', 'roads_no_dwell'];

const channel = /channel\s*=\s*"([^"]+)"/.exec(readFileSync(join(REPO, 'rust-toolchain.toml'), 'utf8'))[1];
function library(name, plant) {
  const bytes = scratch((dir) => {
    const out = join(dir, `${name}.o`);
    const run = spawnSync('rustc', [
      '--target', 'wasm32-unknown-unknown', '--crate-type=lib', '--crate-name', 'roads', '--edition', '2021', '--emit=obj',
      '-C', 'opt-level=3', '-C', 'panic=abort', '-C', 'target-cpu=mvp', '-C', 'debuginfo=0',
      '-C', 'target-feature=+bulk-memory,+sign-ext,+nontrapping-fptoint', '--check-cfg', `cfg(${PLANTS.join(',')})`,
      ...(plant ? ['--cfg', plant] : []), '-o', out, join(OUT, 'src', 'roads.rs'),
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
const reference = library('roads', null);
const plants = Object.fromEntries(PLANTS.map((p) => [p, library(p, p)]));

const PAGES = 32, WRITES_AT = 4096, ASSETS_AT = 65_536, STATE_AT = 1 << 20;
const FUEL = 10_000_000, HZ = 10, SLOTS = 8;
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
const real = (v) => `(f64.const ${Number.isInteger(v) ? v.toFixed(1) : String(v)})`;
function driven(name, module, seats) {
  const seat = '\n  (import "MODULE" "vehicle" (func $vehicle (param i32 i32 f64 f64 i32)))'.replace('MODULE', module);
  return program(name, `
(module
  (import "env" "__linear_memory" (memory ${PAGES} ${PAGES}))
  (import "${module}" "graph" (func $graph (param i32 i32)))${seats.length ? seat : ''}
  (import "${module}" "go" (func $go (param i32 i64 i32)))
  (global (export "reads_at") i32 (i32.const 0))
  (global (export "writes_at") i32 (i32.const ${WRITES_AT}))
  (global (export "assets_at") i32 (i32.const ${ASSETS_AT}))
  (func (export "init") (param $seed i64)
    (call $graph (i32.const ${STATE_AT}) (i32.const ${ASSETS_AT + 4}))${seats.map((s) => `
    (call $vehicle (i32.const ${STATE_AT}) (i32.const ${s.lane ?? 0}) ${real(s.before)} ${real(s.speed)} (i32.const ${s.class ?? 0}))`).join('')})
  (func (export "step") (param $k i64)
    (call $go (i32.const ${STATE_AT}) (local.get $k) (i32.const ${WRITES_AT}))))`);
}

const CENTER = [10, 45], EARTH_M = 6_371_008.8, DEGREES = 180 / Math.PI;
const PROJECTION = { kind: 'projection@1', params: { kind: 'equirectangular', center: CENTER, scale: 1000 } };
const onMap = ([x, y]) => [CENTER[0] + (x / EARTH_M / Math.cos(CENTER[1] / DEGREES)) * DEGREES, CENTER[1] - (y / EARTH_M) * DEGREES];
function shapes(name, lines) {
  const features = lines.map(({ id, along, ...properties }) => ({
    type: 'Feature', properties: { id, ...properties }, geometry: { type: 'LineString', coordinates: along.map(onMap) },
  }));
  const file = Buffer.from(JSON.stringify({ type: 'FeatureCollection', features }));
  const call = { params: { from: 'geojson', files: [{ file: sha256(file), from: 2000, to: 2010 }], key: 'id' }, inputs: { file: [file.toString('base64')] } };
  const tool = join(REPO, 'packages', 'jobs', 'import', 'geo', 'geo.mjs');
  const run = spawnSync(process.execPath, [tool], { cwd: dirname(tool), input: `${JSON.stringify(call)}\n`, encoding: 'utf8' });
  if (run.status !== 0) throw Error(`${name}'s lines don't import: ${run.stderr}`);
  const answer = JSON.parse(run.stdout);
  if (answer.refused) throw Error(`${name}'s lines are refused: ${answer.refused}`);
  return put(`fixtures/${name}.shapes`, Buffer.from(answer.outputs.shapes, 'base64'));
}
const ONE_WAY = { highway: 'secondary', oneway: 'yes', maxspeed: '50' };
const LIMIT = 50 / 3.6;
const STREET = 300;
const street = shapes('street', [{ id: 'street', along: [[0, 0], [STREET, 0]], lanes: '1', ...ONE_WAY }]);
const wide = shapes('wide', [{ id: 'street', along: [[0, 0], [STREET, 0]], lanes: '2', ...ONE_WAY }]);
const CROSS = 200;
const cross = shapes('cross', [
  { id: 'west', along: [[0, 0], [CROSS, 0]], lanes: '1', ...ONE_WAY },
  { id: 'east', along: [[CROSS, 0], [CROSS + 100, 0]], lanes: '1', ...ONE_WAY },
  { id: 'south', along: [[CROSS, 100], [CROSS, 0]], lanes: '1', ...ONE_WAY },
  { id: 'north', along: [[CROSS, 0], [CROSS, -100]], lanes: '1', ...ONE_WAY },
]);
const fork = shapes('fork', [
  { id: 'west', along: [[0, 0], [CROSS, 0]], lanes: '2', 'turn:lanes': 'left|through', ...ONE_WAY },
  { id: 'east', along: [[CROSS, 0], [CROSS + 100, 0]], lanes: '1', ...ONE_WAY },
  { id: 'north', along: [[CROSS, 0], [CROSS, -100]], lanes: '1', ...ONE_WAY },
]);
const laneOf = (streets, id, place = 0) => {
  const before = Object.keys(streets).sort().filter((other) => other < id);
  return before.reduce((n, other) => n + streets[other], place);
};
const CROSS_LANES = { west: 1, east: 1, south: 1, north: 1 }, FORK_LANES = { west: 2, east: 1, north: 1 };
const CORNER = 5, HALF_STREET = 3.5 / 2;
const STOP_LINE = CROSS - (HALF_STREET + CORNER);

const CLASSES = { car: { length: 4.5, v0_scale: 1 }, slow: { length: 4.5, v0_scale: 0.5 }, streetcar: { length: 24, v0_scale: 0.8 } };
const LENGTHS = Object.values(CLASSES).map((c) => c.length);
const [CAR, SLOW, STREETCAR] = [0, 1, 2];
const [DRIVING, AT_A_LIGHT, , DWELLING] = [0, 1, 2, 3];
const signalled = (first, second) => ({
  junctions: [{ id: 'cross', at: onMap([CROSS, 0]), signals: true }],
  restrictions: [{ from: 'west', via: 'cross', to: 'north' }, { from: 'south', via: 'cross', to: 'east' }],
  plans: [{ junction: 'cross', phases: [first, second].map((movement) => ({ movements: [movement], green: 60, amber: 4, all_red: 2 })) }],
});
const WRITES = {
  pos: { type: 'vec2', count: SLOTS }, heading: { type: 'f64', count: SLOTS }, speed: { type: 'f64', count: SLOTS },
  class: { type: 'i32', count: SLOTS }, state: { type: 'i32', count: SLOTS }, lane: { type: 'i32', count: SLOTS },
  alive: { type: 'bool', count: SLOTS }, entered: { type: 'i32' }, left: { type: 'i32' },
};
const NOTHING = { pos: [0, 0], alive: false };
const slots = (name, xs) => [...xs, ...Array(SLOTS - xs.length).fill(NOTHING[name] ?? 0)];
const arrays = (of) => Object.fromEntries(Object.entries(of).map(([name, v]) => [name, Array.isArray(v) ? slots(name, v) : [v]]));
function fixture(name, { module = `lib:${INTERFACE}`, links, roads, seats = [], steps, expect, tolerance, answer }) {
  const params = {
    program: driven(name, module, seats), step_rate: HZ, writes: WRITES, ...(links ? { links } : {}),
    roads: { classes: CLASSES, seed: 1, max_vehicles: SLOTS, ...roads }, budget: { fuel: FUEL, memory: PAGES / 16 },
  };
  const body = {
    name, item: { kind: 'logic@1', params }, items: { map: PROJECTION }, track: [], steps,
    expect: { arrays: Object.fromEntries(Object.entries(expect).map(([k, of]) => [k, arrays(of)])), tolerance }, answer,
  };
  return put(`fixtures/${name}.json`, Buffer.from(`${JSON.stringify(body, null, 2)}\n`));
}
const centre = (nose, kind = CAR) => [nose - LENGTHS[kind] / 2, 0];

const FILE = [260, 220, 180, 140, 100];
const oneWay = fixture('one_way', {
  roads: { roads: street }, seats: FILE.map((before) => ({ before, speed: 10 })), steps: 10,
  expect: {
    0: { pos: FILE.map((before) => centre(STREET - before)), heading: FILE.map(() => 0), speed: FILE.map(() => 10), lane: FILE.map(() => 0), alive: FILE.map(() => true), entered: FILE.length, left: 0 },
    9: { heading: FILE.map(() => 0), lane: FILE.map(() => 0), alive: FILE.map(() => true), entered: FILE.length, left: 0 },
  },
  tolerance: { abs: 1e-3, rel: 0 },
  answer: 'Five cars seated 40 m apart at 10 m/s on a one-way street 300 m long that runs along x: at step 0 each stands where it was seated, its middle half its length behind its nose, and at every step each faces along the street.',
});
const atRed = fixture('red', {
  roads: { roads: cross, ...signalled(['south', 'north'], ['west', 'east']) }, seats: [{ lane: laneOf(CROSS_LANES, 'west'), before: 60, speed: 10 }], steps: 300,
  expect: { 299: { pos: [centre(STOP_LINE - 0.25)], speed: [0], state: [AT_A_LIGHT], alive: [true], entered: 1, left: 0 } },
  tolerance: { abs: 0.25, rel: 0 },
  answer: 'A car seated 60 m before a stop line at 10 m/s, its light red for 66 s: after 30 s it stands at the light, its nose 0 to 0.5 m before the line, which is 6.75 m short of the crossing: half of the other street\'s one lane and 5 m for the corner.',
});
const QUEUE = [30, 42, 54, 66, 78, 90, 5];
const crossed = fixture('crossed', {
  roads: { roads: cross, ...signalled(['west', 'east'], ['south', 'north']) }, seats: QUEUE.map((before) => ({ lane: laneOf(CROSS_LANES, 'west'), before, speed: 8 })), steps: 15,
  expect: { 14: { alive: QUEUE.map(() => true), entered: QUEUE.length, left: 0 } },
  tolerance: 'exact',
  answer: 'Seven cars at 8 m/s with a green light, the seventh seated 5 m before the stop line: 1.4 s later it is past the line, and all seven are still there.',
});
const STOP_AT = 100;
const dwelling = fixture('dwell', {
  roads: { roads: street, transit: { tracks: street, stops: [{ id: 'halt', track: 'street', at: onMap([STOP_AT, 0]), dwell: 20 }], headway: 600 } }, steps: 260,
  expect: { 259: { pos: [centre(STOP_AT - 0.3, STREETCAR)], speed: [0], class: [STREETCAR], state: [DWELLING], alive: [true], entered: 1, left: 0 } },
  tolerance: { abs: 0.3, rel: 0 },
  answer: 'A streetcar enters at 0 s with a stop of 20 s 76 m ahead of its nose. At its 40 km/h it needs 41 m and 7.4 s to brake at 1.5 m/s², so it stands by about 15 s and leaves after 30 s: at 25.9 s it dwells, its nose at the stop.',
});
const STEADY = LIMIT / 2, HEADWAY = 1.5, LEAST_GAP = 2;
const STEADY_GAP = (LEAST_GAP + STEADY * HEADWAY) / Math.sqrt(1 - 0.5 ** 4);
const LEADER = 200, FOLLOWER = LEADER + LENGTHS[SLOW] + STEADY_GAP;
const steadyAt = (k) => [LEADER, FOLLOWER].map((before) => centre(STREET - before + (STEADY * k) / HZ));
const following = fixture('follow', {
  roads: { roads: street }, seats: [{ before: LEADER, speed: STEADY, class: SLOW }, { before: FOLLOWER, speed: STEADY }], steps: 50,
  expect: Object.fromEntries([0, 25, 49].map((k) => [k, { pos: steadyAt(k), speed: [STEADY, STEADY], alive: [true, true] }])),
  tolerance: { abs: 1e-3, rel: 0 },
  answer: 'A car behind one that keeps 25 km/h, seated at the intelligent driver model\'s own steady gap for that speed on a 50 km/h street, (s0 + v T) / √(1 − (v / v0)⁴) = 12.82 m: both keep their speed and the gap for 5 s.',
});
const AHEAD = 250, BEHIND = 290, LATER = 160;
const SLOW_NOSE = STREET - AHEAD + (STEADY * LATER) / HZ, FREE_NOSE = STREET - BEHIND + (LIMIT * LATER) / HZ;
const PAST = (SLOW_NOSE + 5 + FREE_NOSE) / 2;
const overtaking = fixture('overtake', {
  roads: { roads: wide }, seats: [{ before: AHEAD, speed: STEADY, class: SLOW }, { before: BEHIND, speed: LIMIT }], steps: LATER + 1,
  expect: { [LATER]: { pos: [centre(SLOW_NOSE), centre(PAST)], alive: [true, true], entered: 2, left: 0 } },
  tolerance: { abs: FREE_NOSE - PAST, rel: 0 },
  answer: 'A car at 50 km/h 35.5 m behind one that keeps 25 km/h, on a street of two lanes: whichever of the two gives way, after 16 s the fast one is more than 5 m past the slow one, and no further than its own pace takes it. Held behind it would be 17 m back.',
});
const LEFT_ONLY = laneOf(FORK_LANES, 'west'), THROUGH_ONLY = LEFT_ONLY + 1;
const straightOn = { roads: fork, shares: [{ junction: 'east+north+west', from: 'west', to: 'north', share: 0 }, { junction: 'east+north+west', from: 'west', to: 'east', share: 1 }] };
const changing = fixture('change', {
  roads: straightOn, seats: [{ lane: LEFT_ONLY, before: 180, speed: 10 }], steps: 81,
  expect: { 80: { heading: [0], lane: [THROUGH_ONLY], alive: [true], entered: 1, left: 0 } },
  tolerance: { abs: 1e-6, rel: 0 },
  answer: 'A car alone in a lane that only turns left, at a junction every car drives straight through: after 8 s it is in the lane that goes straight on, and faces along the street again.',
});
const holding = fixture('hold', {
  roads: straightOn, seats: [{ lane: THROUGH_ONLY, before: 130, speed: STEADY, class: SLOW }, { lane: THROUGH_ONLY, before: 170, speed: LIMIT }], steps: 81,
  expect: { 80: { heading: [0, 0], lane: [THROUGH_ONLY, THROUGH_ONLY], alive: [true, true], entered: 2, left: 0 } },
  tolerance: { abs: 1e-6, rel: 0 },
  answer: 'A car at 50 km/h behind one that keeps 25 km/h, in the lane that goes straight on, beside a free lane that only turns left: both drive straight on, so neither takes the free lane.',
});
const free = fixture('free', {
  module: 'lib:roads_ref', links: [{ name: REF, asset: reference }], roads: { roads: street }, seats: [{ before: 250, speed: LIMIT }], steps: 20,
  expect: Object.fromEntries([0, 10, 19].map((k) => [k, { heading: [0], speed: [LIMIT], class: [CAR], state: [DRIVING], lane: [0], alive: [true], entered: 1, left: 0 }])),
  tolerance: 'exact',
  answer: 'One car alone at its desired speed keeps it exactly: the free term 1 − (v / v0)⁴ is 0.',
});

const layout = 'roads.table@1';
const fixtures = [oneWay, atRed, crossed, dwelling, following, overtaking, changing, holding];
const manifest = {
  name: 'roads', version: '1.0.0', license: 'Apache-2.0',
  description: 'roads@1 (#1269): road traffic as a linked library. graph(s, g) opens its state at s on the table g, roads.table@1, which the check builds from tagged street lines, turn restrictions, signal plans, counts, turning shares and tracks; vehicle(s, lane, before, speed, class) seats one; go(s, k, o) steps to step k and writes each vehicle at o. The reference library follows by the intelligent driver model, changes lanes by MOBIL where the next movement allows, gives way where paths cross, and runs streetcars that dwell at stops. Its fixtures\' expected values are worked by hand; its four planted libraries each fail one and are its kind kit\'s twins. Written by scripts/roads-pack.mjs; the library is src/roads.rs, each program\'s text is in src/, and the layouts are in LAYOUT.md.',
  requires: { core: '>=0.0.0', modules: { logic: '>=0.0.0', sandbox: '>=0.0.0' } },
  interfaces: {
    [INTERFACE]: {
      exports: EXPORTS, layout, fixtures, planted: PLANTS.map((p) => plants[p]), plants,
      digest: sha256(canonical({ exports: EXPORTS, layout, fixtures })),
      rules: Object.fromEntries(['red', 'clear', 'lanes', 'conserve', 'stuck', 'counts', 'dwell'].map((r) => [`roads.${r}`, {}])),
      twins: [
        { planted: plants.roads_ignores_red, example: atRed, expect: 'roads.red' },
        { planted: plants.roads_drives_backwards, example: oneWay, expect: 'roads.lanes' },
        { planted: plants.roads_drops_vehicle, example: crossed, expect: 'roads.conserve' },
        { planted: plants.roads_no_dwell, example: dwelling, expect: 'roads.dwell' },
      ],
    },
  },
  libs: { [REF]: { asset: reference, exports: EXPORTS.map((e) => e.name), fixtures: [free], implements: [INTERFACE] } },
  assets,
};
writeFileSync(join(OUT, 'pack.json'), `${JSON.stringify(manifest, null, 2)}\n`);
console.log(`wrote ${OUT}: ${assets.length} assets; ${INTERFACE} digest ${manifest.interfaces[INTERFACE].digest}`);
