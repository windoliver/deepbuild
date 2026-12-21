import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const assembler = process.argv[2];
if (!assembler) throw Error('usage: node scripts/racelib-pack.mjs <assembler>');
const REPO = join(dirname(fileURLToPath(import.meta.url)), '..');
const OUT = join(REPO, 'packs', 'racelib-1.0.0');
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
  const dir = mkdtempSync(join(tmpdir(), 'racelib-pack-'));
  try { return f(dir); } finally { rmSync(dir, { recursive: true, force: true }); }
}

const INTERFACE = 'race.lib@1';
const REF = 'race.line@1.0.0';
const EXPORTS = [{ name: 'step', params: ['i32', 'i32', 'i32', 'i32', 'i32'], results: ['i32'] }];
const PLANTS = [
  'race_ignores_curvature', 'race_never_passes', 'race_ignores_cars_ahead',
  'race_ignores_skill', 'race_ignores_catch_up', 'race_reports_on_line',
];

const channel = /channel\s*=\s*"([^"]+)"/.exec(readFileSync(join(REPO, 'rust-toolchain.toml'), 'utf8'))[1];
function library(name, plant) {
  const bytes = scratch((dir) => {
    const out = join(dir, `${name}.o`);
    const run = spawnSync('rustc', [
      '--target', 'wasm32-unknown-unknown', '--crate-type=lib', '--crate-name', 'race', '--edition', '2021', '--emit=obj',
      '-C', 'opt-level=3', '-C', 'panic=abort', '-C', 'target-cpu=mvp', '-C', 'debuginfo=0',
      '-C', 'target-feature=+bulk-memory,+sign-ext,+nontrapping-fptoint', '--check-cfg', `cfg(${PLANTS.join(',')})`,
      ...(plant ? ['--cfg', plant] : []), '-o', out, join(OUT, 'src', 'race.rs'),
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
const reference = library('race_line', null);
const plants = Object.fromEntries(PLANTS.map((p) => [p, library(p, p)]));

const PAGES = 256, WRITES_AT = 65_536, STATE_AT = 1 << 20, TABLE_AT = 2 << 20, QUERY_AT = 3 << 20, CARS_AT = 4 << 20;
const FUEL = 10_000_000, HZ = 60, G = 9.81, MAX_CARS = 16;
const HEAD = 40, CAR = 64, READ = 40;
const STATES = { racing: 0, passing: 1, following: 2, waiting: 3 };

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
const fixture = (name, f) => put(`fixtures/${name}.json`, Buffer.from(`${JSON.stringify({ name, ...f }, null, 2)}\n`));
const dataText = (b) => Array.from(b, (x) => `\\${x.toString(16).padStart(2, '0')}`).join('');
const dataAt = (at, bytes) => `(data (i32.const ${at}) "${dataText(bytes)}")`;

const R = 20, STRAIGHT = 50, LAP = 2 * STRAIGHT + 2 * Math.PI * R;
function oval(s) {
  const w = ((s % LAP) + LAP) % LAP;
  const bend = Math.PI * R;
  if (w < STRAIGHT) return [0, w];
  if (w < STRAIGHT + bend) { const a = (w - STRAIGHT) / R; return [-R + R * Math.cos(a), STRAIGHT + R * Math.sin(a)]; }
  if (w < 2 * STRAIGHT + bend) return [-2 * R, STRAIGHT - (w - STRAIGHT - bend)];
  const a = Math.PI + (w - 2 * STRAIGHT - bend) / R;
  return [-R + R * Math.cos(a), R * Math.sin(a)];
}
const headingAt = (s) => { const [a, b] = [oval(s - 1e-4), oval(s + 1e-4)]; return (Math.atan2(b[0] - a[0], b[1] - a[1]) * 180) / Math.PI; };
const sampled = (n) => Array.from({ length: n }, (_, i) => oval((LAP * i) / n));
const OVAL = sampled(Math.ceil(LAP / 0.5));
const BEND_1 = STRAIGHT + (Math.PI * R) / 2, BEND_2 = 2 * STRAIGHT + Math.PI * R + (Math.PI * R) / 2;

const KART = { drive_max: 2000, brake_max: 4000, line_error: 0, wheelbase: 2.5, grip: 1, steer_max: 35 };
function table(points, cars, width) {
  const b = Buffer.alloc(HEAD + CAR * cars.length + 16 * points.length);
  b.writeUInt32LE(points.length, 0);
  b.writeUInt32LE(1, 4);
  b.writeDoubleLE(width, 8);
  b.writeUInt32LE(cars.length, 16);
  b.writeDoubleLE(G, 24);
  b.writeDoubleLE(1 / HZ, 32);
  cars.forEach((c, i) => {
    const k = { ...KART, ...c };
    [k.skill, k.drive_max, k.brake_max, k.line_error, k.wheelbase, k.grip, k.steer_max].forEach((v, f) => b.writeDoubleLE(v, HEAD + CAR * i + 8 * f));
  });
  points.forEach(([x, z], i) => { b.writeDoubleLE(x, HEAD + CAR * cars.length + 16 * i); b.writeDoubleLE(z, HEAD + CAR * cars.length + 16 * i + 8); });
  return b;
}
const QUERY = { player: -1, catchUp: false, lookAhead: 6, gap: 8, pass: 2.5, lead: 60, ease: 0.25, push: 0.05, seed: 1n };
function query(q) {
  const v = { ...QUERY, ...q }, b = Buffer.alloc(64);
  b.writeInt32LE(v.player, 0);
  b.writeUInt32LE(v.catchUp ? 1 : 0, 4);
  [v.lookAhead, v.gap, v.pass, v.lead, v.ease, v.push].forEach((x, i) => b.writeDoubleLE(x, 8 + 8 * i));
  b.writeBigUInt64LE(v.seed, 56);
  return b;
}
const pose = (s, lateral, yawOff, speed) => {
  const [x, z] = oval(s), h = (headingAt(s) * Math.PI) / 180;
  return { x: x + Math.cos(h) * lateral, z: z - Math.sin(h) * lateral, yaw: headingAt(s) + yawOff, speed };
};
function carsTrack(steps, cars, at) {
  const b = Buffer.alloc(steps * cars * READ);
  for (let k = 0; k < steps; k++) for (let i = 0; i < cars; i++) {
    const p = at(k, i);
    [p.x, 0, p.z, p.yaw, p.speed].forEach((v, f) => b.writeDoubleLE(v, (k * cars + i) * READ + 8 * f));
  }
  return b;
}

const OUT_ARRAYS = { drive: { type: 'f64', count: MAX_CARS }, steer: { type: 'f64', count: MAX_CARS }, brake: { type: 'f64', count: MAX_CARS }, lane: { type: 'f64', count: MAX_CARS }, along: { type: 'f64', count: MAX_CARS }, state: { type: 'i32', count: MAX_CARS } };
const SIZE = { i32: 4, f64: 8 };
function offsets(writes) {
  const at = {};
  let off = 0;
  for (const [name, w] of Object.entries(writes)) { at[name] = WRITES_AT + off; off = (off + SIZE[w.type] * w.count + 7) & ~7; }
  return at;
}
function race(name, module, { points = OVAL, width = 8, cars, q = {}, steps, at, extra = {}, after = () => '' }) {
  const writes = { ...OUT_ARRAYS, answer: { type: 'i32', count: 1 }, ...extra };
  const where = offsets(writes);
  const prog = program(name, `
(module
  (import "env" "__linear_memory" (memory ${PAGES} ${PAGES}))
  (import "${module}" "step" (func $race (param i32 i32 i32 i32 i32) (result i32)))
  (global (export "reads_at") i32 (i32.const 0))
  (global (export "writes_at") i32 (i32.const ${WRITES_AT}))
  ${dataAt(TABLE_AT, table(points, cars, width))}
  ${dataAt(QUERY_AT, query(q))}
  ${dataAt(CARS_AT, carsTrack(steps, cars.length, at))}
  (func (export "init") (param $seed i64))
  (func (export "step") (param $k i64) (local $c i32)
    (local.set $c (i32.wrap_i64 (local.get $k)))
    (i32.store (i32.const ${where.answer}) (call $race (i32.const ${STATE_AT}) (i32.const ${TABLE_AT}) (i32.const ${QUERY_AT})
      (i32.add (i32.const ${CARS_AT}) (i32.mul (local.get $c) (i32.const ${cars.length * READ}))) (i32.const ${WRITES_AT})))${after(where)}))`);
  return { item: { kind: 'logic@1', params: { program: prog, writes, budget: { fuel: FUEL, memory: PAGES / 16 } } }, track: [], steps };
}
const padded = (xs) => [...xs, ...Array(MAX_CARS - xs.length).fill(0)];
const each = (steps, f) => Object.fromEntries(Array.from({ length: steps }, (_, k) => [k, f(k)]));

function steered(points, p, lookAhead, wheelbase, steerMax) {
  const n = points.length, at = (i) => points[((i % n) + n) % n];
  const h = points.reduce((s, a, i) => s + Math.hypot(at(i + 1)[0] - a[0], at(i + 1)[1] - a[1]), 0) / n;
  let best = [Infinity, 0];
  points.forEach((a, i) => {
    const b = at(i + 1), ex = b[0] - a[0], ez = b[1] - a[1];
    const t = Math.min(1, Math.max(0, ((p.x - a[0]) * ex + (p.z - a[1]) * ez) / (ex * ex + ez * ez)));
    const d = Math.hypot(p.x - a[0] - t * ex, p.z - a[1] - t * ez);
    if (d < best[0]) best = [d, (i + t) * h];
  });
  const f = (best[1] + lookAhead) / h, i = Math.floor(f), [a, b] = [at(i), at(i + 1)];
  const [tx, tz] = [a[0] + (f - i) * (b[0] - a[0]), a[1] + (f - i) * (b[1] - a[1])];
  const psi = (p.yaw * Math.PI) / 180, dx = tx - p.x, dz = tz - p.z;
  const alpha = Math.atan2(dx * Math.cos(psi) - dz * Math.sin(psi), dx * Math.sin(psi) + dz * Math.cos(psi));
  const delta = (Math.atan((2 * wheelbase * Math.sin(alpha)) / lookAhead) * 180) / Math.PI;
  return { steer: Math.min(steerMax, Math.max(-steerMax, delta)), s: best[1] };
}

const LINE_STEPS = 30;
const wander = (k, i) => i === 0
  ? pose(5 + 0.1 * k, 0.6 * Math.sin((Math.PI * k) / 30), 4 * Math.cos(k / 5), 6)
  : pose(BEND_1 + 0.18 * k, -0.4 * Math.sin((Math.PI * k) / 30), -3 * Math.sin(k / 4), 11);
const wanted = (k) => [0, 1].map((i) => steered(OVAL, wander(k, i), QUERY.lookAhead, KART.wheelbase, KART.steer_max));
const lineFixture = fixture('line', {
  ...race('line', `lib:${INTERFACE}`, { cars: [{ skill: 0.8 }, { skill: 0.8 }], steps: LINE_STEPS, at: wander }),
  expect: {
    arrays: each(LINE_STEPS, (k) => ({ steer: padded(wanted(k).map((w) => w.steer)), lane: padded([0, 0]), along: padded(wanted(k).map((w) => w.s)), drive: padded([KART.drive_max, KART.drive_max]), brake: padded([0, 0]), state: padded([0, 0]) })),
    tolerance: { abs: 1e-6, rel: 0 }, names: { steer: 'car', lane: 'car', along: 'car' },
  },
  answer: 'Two cars far apart on an oval of two 50 m straights and two bends of radius 20 m, the first on a straight and the second in a bend, each held at given poses that wander off the line: each steers by pure pursuit toward the point 6 m further along the line, δ = atan(2 × 2.5 × sin α ÷ 6) in degrees, its lane 0 and its along the distance to its nearest point; at 6 and 11 m/s both drive at their most.',
});

const bendCase = (name, module) => ({
  ...race(name, module, { cars: [{ skill: 0.8 }, { skill: 0.8 }], steps: 4, at: (k, i) => (i === 0 ? pose(48 + 0.25 * k, 0, 0, 15) : pose(BEND_2 + 0.24 * k, 0, 0, 14.6)) }),
  expect: { arrays: each(4, () => ({ drive: padded([0, 0]), brake: padded([KART.brake_max, KART.brake_max]) })), tolerance: 'exact', names: { drive: 'car', brake: 'car' } },
  answer: 'A car at 15 m/s two metres before a bend of radius 20 m, and one at 14.6 m/s in the middle of the other: at skill 0.8 and grip 1 the bend holds √(0.8 × 9.81 × 20) = 12.53 m/s, so both brake at their most.',
});
const bendFixture = fixture('bend', bendCase('bend', `lib:${INTERFACE}`));
const own = bendCase('bend_own', 'lib:race.line');
own.item.params.links = [{ name: REF, asset: reference }];
const ownFixture = fixture('bend_own', own);
const skillFixture = fixture('skill', {
  ...race('skill', `lib:${INTERFACE}`, { cars: [{ skill: 0.5 }, { skill: 0.8 }], steps: 4, at: (k, i) => pose((i === 0 ? BEND_1 : BEND_2) + 0.18 * k, 0, 0, 11) }),
  expect: { arrays: each(4, () => ({ drive: padded([0, KART.drive_max]), brake: padded([KART.brake_max, 0]) })), tolerance: 'exact', names: { drive: 'car', brake: 'car' } },
  answer: 'Two cars at 11 m/s, each in the middle of a bend of radius 20 m: at skill 0.5 the bend holds √(0.5 × 9.81 × 20) = 9.90 m/s and the car brakes; at skill 0.8 it holds 12.53 m/s and the car drives.',
});

const passing = (z1, x1, v1) => (k, i) => (i === 0 ? { x: 0, z: 10 + (10 / HZ) * k, yaw: 0, speed: 10 } : { x: x1, z: z1 + (v1 / HZ) * k, yaw: 0, speed: v1 });
const passFixture = fixture('pass', {
  ...race('pass', `lib:${INTERFACE}`, { cars: [{ skill: 0.8 }, { skill: 0.3 }], steps: 30, at: passing(18, 0, 5) }),
  expect: { arrays: each(30, (k) => ({ lane: padded([Math.min(2.5, (1.5 / HZ) * (k + 1)), 0]), state: padded([STATES.passing, STATES.racing]) })), tolerance: { abs: 1e-9, rel: 0 }, names: { lane: 'car', state: 'car' } },
  answer: 'A car at 10 m/s comes up 8 m behind one at 5 m/s in its own lane on the straight, with as much room on either side: it takes the left, its lane moving toward 2.5 m at 1.5 m/s, 0.025 m a step, and it says it is passing.',
});
const passRightFixture = fixture('pass_right', {
  ...race('pass_right', `lib:${INTERFACE}`, { cars: [{ skill: 0.8 }, { skill: 0.3 }], steps: 20, at: passing(18, 1, 5) }),
  expect: { arrays: each(20, (k) => ({ lane: padded([-(1.5 / HZ) * (k + 1), 1]) })), tolerance: { abs: 1e-9, rel: 0 }, names: { lane: 'car' } },
  answer: 'The same with the slower car 1 m left of the line, so the right has more room: the lane moves to the right at 1.5 m/s.',
});
const waitFixture = fixture('wait', {
  ...race('wait', `lib:${INTERFACE}`, { width: 4, cars: [{ skill: 0.8 }, { skill: 0.5 }], steps: 20, at: (k, i) => (i === 0 ? { x: 0, z: 10 + 0.1 * k, yaw: 0, speed: 6 } : { x: 0, z: 17.5, yaw: 0, speed: 0 }) }),
  expect: { arrays: each(20, () => ({ drive: padded([0, KART.drive_max]), brake: padded([KART.brake_max, 0]), state: padded([STATES.waiting, STATES.racing]) })), tolerance: 'exact', names: { drive: 'car', brake: 'car', state: 'car' } },
  answer: 'On a track 4 m wide, a car at 6 m/s comes within 7.5 m of one standing still with no room to pass on either side: it brakes at its most and says it is waiting.',
});

const LEADS = [30, 45, 55, 65, 80, 95];
const rivalAt = (k) => LAP * Math.floor(k / 4) + [40, BEND_1, 137.8, BEND_2][k % 4];
const lapsFixture = fixture('laps', {
  ...race('laps', `lib:${INTERFACE}`, {
    cars: [{ skill: 0.8 }, { skill: 0.5 }], q: { player: 1, catchUp: true }, steps: 4 * LEADS.length,
    at: (k, i) => (i === 0 ? pose(rivalAt(k), 0, 0, 11) : pose(rivalAt(k) - LEADS[Math.floor(k / 4)], 0, 0, 8)),
    extra: { lap_brake: { type: 'f64', count: LEADS.length } },
    after: (w) => `
    (if (i32.eq (i32.and (local.get $c) (i32.const 3)) (i32.const 1))
      (then (f64.store (i32.add (i32.const ${w.lap_brake}) (i32.shl (i32.shr_u (local.get $c) (i32.const 2)) (i32.const 3))) (f64.load (i32.const ${w.brake})))))`,
  }),
  expect: { arrays: { [4 * LEADS.length - 1]: { lap_brake: LEADS.map((l) => (l > QUERY.lead ? KART.brake_max : 0)) } }, tolerance: 'exact', names: { lap_brake: 'lap' } },
  answer: 'A rival in the middle of a bend at 11 m/s on each of six laps, 30, 45, 55, 65, 80 and 95 m ahead of the player: past a lead of 60 m its target falls by a quarter, from 12.53 m/s to 9.40 m/s, so on laps 3 to 5 it brakes at its most, and before that it does not brake.',
});
const pushFixture = fixture('push', {
  ...race('push', `lib:${INTERFACE}`, {
    cars: [{ skill: 0.8 }, { skill: 0.5 }], q: { player: 1, catchUp: true }, steps: 4,
    at: (k, i) => (i === 0 ? pose(BEND_1 + 0.2 * k, 0, 0, 12.9) : pose(BEND_1 + 80 + 0.2 * k, 0, 0, 8)),
  }),
  expect: { arrays: each(4, () => ({ drive: padded([KART.drive_max, KART.drive_max]), brake: padded([0, 0]) })), tolerance: 'exact', names: { drive: 'car', brake: 'car' } },
  answer: 'A rival in the middle of a bend at 12.9 m/s, 80 m behind the player: past 60 m behind, its target rises by a twentieth to 13.15 m/s, below the 14.01 m/s its grip holds, so it drives; the player, slower than its own bend speed, drives too.',
});
const refuseFixture = fixture('refuse', {
  ...race('refuse', `lib:${INTERFACE}`, {
    points: OVAL.slice(0, 2), cars: [{ skill: 0.8 }], steps: 1, at: () => ({ x: 0, z: 0, yaw: 0, speed: 0 }),
    extra: { refused: { type: 'i32', count: 1 } },
    after: (w) => `
    (i32.store (i32.const ${w.refused}) (i32.lt_s (i32.load (i32.const ${w.answer})) (i32.const 0)))`,
  }),
  expect: { arrays: { 0: { refused: [1] } }, tolerance: 'exact' },
  answer: 'A course of two points is no course: step answers a number below 0.',
});
const PACK_SKILLS = [0.8, 0.75, 0.7, 0.65, 0.6, 0.55, 0.5, 0.45];
const FUEL_CEILING = 3_000_000;
const fuelFixture = fixture('fuel', {
  ...race('fuel', `lib:${INTERFACE}`, {
    cars: PACK_SKILLS.map((skill) => ({ skill, line_error: 0.5 })), steps: 10,
    at: (k, i) => pose(BEND_1 + 30 - 6 * Math.floor(i / 2) + 0.2 * k, i % 2 === 0 ? -1.5 : 1.5, 0, i === 0 ? 0 : 12 - i),
  }),
  expect: { arrays: each(10, () => ({ answer: [PACK_SKILLS.length] })), tolerance: 'exact', fuel: FUEL_CEILING },
  answer: 'Eight cars bunched two abreast behind one standing still in a bend, each looking at every other: step answers 8 and burns no more than the ceiling in any step.',
});

const fixtures = [lineFixture, bendFixture, skillFixture, passFixture, passRightFixture, waitFixture, lapsFixture, pushFixture, refuseFixture, fuelFixture];
const manifest = {
  name: 'racelib', version: '1.0.0', license: 'Apache-2.0',
  description: 'race.lib@1 (#5990): rival cars along a racing line as a linked library, outside any genre kit. step(s, t, q, c, o) reads each car\'s position, heading and speed at c and writes its drive, steer and brake, its lane, its distance along the line and what it is doing at o; t is the course, race.table@1, built at check from the line and the cars\' bodies, q the race\'s settings and s the state it keeps. It steers by pure pursuit, slows for each bend by the car\'s skill and grip, passes a slower car on the side with more room or waits behind it, and keeps a rival within a lead of the player when asked. Its fixtures\' expected values are worked here from first principles (pure pursuit, the bend\'s speed, the lane\'s rate, the catch-up\'s scaling); its six planted libraries each fail one. Written by scripts/racelib-pack.mjs; the library is src/race.rs and each program\'s text is in src/. The layouts are in LAYOUT.md.',
  requires: { core: '>=0.0.0', modules: { logic: '>=0.0.0', sandbox: '>=0.0.0' } },
  interfaces: {
    [INTERFACE]: {
      exports: EXPORTS, fixtures, planted: PLANTS.map((p) => plants[p]), plants,
      digest: sha256(canonical({ exports: EXPORTS, layout: null, fixtures })),
    },
  },
  libs: { [REF]: { asset: reference, exports: EXPORTS.map((e) => e.name), fixtures: [ownFixture], implements: [INTERFACE] } },
  assets,
};
writeFileSync(join(OUT, 'pack.json'), `${JSON.stringify(manifest, null, 2)}\n`);
console.log(`wrote ${OUT}: ${assets.length} assets; ${INTERFACE} digest ${manifest.interfaces[INTERFACE].digest}`);
