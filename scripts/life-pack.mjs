import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const assembler = process.argv[2];
if (!assembler) throw Error('usage: node scripts/life-pack.mjs <assembler>');
const REPO = join(dirname(fileURLToPath(import.meta.url)), '..');
const OUT = join(REPO, 'packs', 'life-1.0.0');
const KEEP = new Set(['life.rs', 'life_table.wat']);
for (const d of ['objects', 'fixtures', 'data']) rmSync(join(OUT, d), { recursive: true, force: true });
for (const f of readdirSync(join(OUT, 'src'))) if (!KEEP.has(f)) rmSync(join(OUT, 'src', f));

const sha256 = (b) => createHash('sha256').update(b).digest('hex');
const canonical = (v) => Array.isArray(v) ? `[${v.map(canonical).join(',')}]`
  : v !== null && typeof v === 'object' ? `{${Object.keys(v).sort().map((k) => `${JSON.stringify(k)}:${canonical(v[k])}`).join(',')}}`
  : JSON.stringify(v);
const assets = [];
function put(path, bytes) {
  const sha = sha256(bytes);
  if (assets.some((a) => a.sha256 === sha)) return sha;
  mkdirSync(dirname(join(OUT, path)), { recursive: true });
  writeFileSync(join(OUT, path), bytes);
  assets.push({ path, sha256: sha, size: bytes.length });
  return sha;
}
function scratch(f) {
  const dir = mkdtempSync(join(tmpdir(), 'life-pack-'));
  try { return f(dir); } finally { rmSync(dir, { recursive: true, force: true }); }
}
const must = (ok, what) => { if (!ok) throw Error(`a fixture's answer doesn't hold: ${what}`); };

const IFACE = 'life.lib@1', STATE_LAYOUT = 'life.state@1', TABLE_LAYOUT = 'life.table@1';
const sig = (params, results) => ({ params, results });
const SIGS = {
  life_init: sig(['i32', 'i32', 'i32', 'i32', 'i32'], ['i32']), life_step: sig(['i32', 'i32'], ['i32']),
  choice: sig(['i32', 'i32'], ['i32']), need: sig(['i32', 'i32', 'i32'], ['f64']),
  affinity_add: sig(['i32', 'i32', 'i32', 'f64'], ['i32']), affinity: sig(['i32', 'i32', 'i32'], ['f64']), hour: sig(['i32', 'i32'], ['f64']),
};
const NAMES = Object.keys(SIGS);
const EXPORTS = NAMES.map((name) => ({ name, ...SIGS[name] }));
const WAT_SIG = (n) => `(param ${SIGS[n].params.join(' ')}) (result ${SIGS[n].results.join(' ')})`;

const behave = JSON.parse(readFileSync(join(REPO, 'packs', 'behave-1.0.0', 'pack.json'), 'utf8'));
const CLAIM = { name: 'behave.claim@1.0.0', asset: behave.libs['behave.claim@1.0.0'].asset };
const NEEDS = [CLAIM];

const PLANTS = ['life_drifts_by_steps', 'life_drops_weights', 'life_no_clamp', 'life_hash_order'];
const channel = /channel\s*=\s*"([^"]+)"/.exec(readFileSync(join(REPO, 'rust-toolchain.toml'), 'utf8'))[1];
function library(file, cfgs) {
  const bytes = scratch((dir) => {
    const out = join(dir, `${file}.o`);
    const run = spawnSync('rustc', [
      '--target', 'wasm32-unknown-unknown', '--crate-type=lib', '--crate-name', 'life', '--edition', '2021', '--emit=obj',
      '-C', 'opt-level=3', '-C', 'panic=abort', '-C', 'target-cpu=mvp', '-C', 'debuginfo=0',
      '-C', 'target-feature=+bulk-memory,+sign-ext,+nontrapping-fptoint', '--check-cfg', `cfg(${PLANTS.join(',')})`,
      ...cfgs.flatMap((c) => ['--cfg', c]), '-o', out, join(OUT, 'src', 'life.rs'),
    ], { encoding: 'utf8', env: { ...process.env, RUSTUP_TOOLCHAIN: channel } });
    if (run.status !== 0) throw Error(`${file} doesn't build: ${run.stderr}`);
    return readFileSync(out);
  });
  const imports = WebAssembly.Module.imports(new WebAssembly.Module(bytes)).map((i) => `${i.module}.${i.name}`).sort();
  const allowed = ['env.__linear_memory', 'lib:behave.claim.claim_init', 'lib:behave.claim.claim_step'];
  if (JSON.stringify(imports) !== JSON.stringify(allowed)) throw Error(`${file} imports ${imports.join(', ')}: a library imports only the caller's memory and behave.claim`);
  return put(`objects/${file}.wasm`, bytes);
}
const refAsset = library('life_ref', []);
const plantAsset = Object.fromEntries(PLANTS.map((p) => [p, library(p, [p])]));

function assemble(name, text, form) {
  writeFileSync(join(OUT, 'src', `${name}.wat`), text.trimStart());
  return scratch((dir) => {
    writeFileSync(join(dir, `${name}.wat`), text);
    const run = spawnSync(assembler, [dir, ...(form ? [`--${form}`] : []), join(dir, `${name}.wat`)], { encoding: 'utf8' });
    if (run.status !== 0) throw Error(`${name} doesn't assemble: ${run.stderr}`);
    return readFileSync(join(dir, `${name}.wasm`));
  });
}

// ---- Bytes: a corridor graph, life.table@1 and the units block (LAYOUT.md).
function corridor(n) {
  const links = [];
  for (let x = 0; x < n; x++) { if (x > 0) links.push([x, x - 1]); if (x + 1 < n) links.push([x, x + 1]); }
  const h = Buffer.alloc(72);
  h.write('NAVG', 0, 'latin1'); h.writeUInt32LE(1, 4); h.writeUInt32LE(0, 8);
  [0.4, 1.8, 0.35, 45, 1].forEach((v, i) => h.writeFloatLE(v, 12 + 4 * i));
  h.write('life', 32, 'latin1'); h.writeUInt32LE(n, 64); h.writeUInt32LE(links.length, 68);
  const nodes = Buffer.alloc(12 * n);
  for (let x = 0; x < n; x++) nodes.writeInt32LE(x, 12 * x + 4);
  const body = Buffer.alloc(16 * links.length);
  links.forEach(([a, b], i) => { body.writeUInt32LE(a, 16 * i); body.writeUInt32LE(b, 16 * i + 4); body.writeFloatLE(1, 16 * i + 8); });
  return Buffer.concat([h, nodes, body]);
}
const ALL = 0xffffffff;
function tableBytes(t) {
  const head = Buffer.alloc(64);
  head.write('LIFT', 0, 'latin1'); head.writeUInt32LE(1, 4);
  [t.length, t.start, t.decay, t.reach].forEach((v, i) => head.writeDoubleLE(v, 8 + 8 * i));
  [t.needs.length, t.temperaments.length, t.offers.length, t.schedule.length].forEach((v, i) => head.writeUInt32LE(v, 40 + 4 * i));
  const needs = Buffer.alloc(24 * t.needs.length);
  t.needs.forEach((n, i) => [n.drift, n.low, n.met].forEach((v, j) => needs.writeDoubleLE(v, 24 * i + 8 * j)));
  const temps = Buffer.alloc(144 * t.temperaments.length);
  t.temperaments.forEach((m, i) => { m.weights.forEach((w, j) => temps.writeDoubleLE(w, 144 * i + 8 * j)); temps.writeDoubleLE(m.amplitude, 144 * i + 128); temps.writeDoubleLE(m.period, 144 * i + 136); });
  const offers = Buffer.alloc(80 * t.offers.length);
  t.offers.forEach((o, i) => {
    offers.writeUInt32LE(o.node, 80 * i); offers.writeUInt32LE(o.slots, 80 * i + 4); offers.writeUInt32LE(o.needs.length, 80 * i + 8);
    o.needs.forEach((n, j) => { offers.writeUInt32LE(n.need, 80 * i + 16 + 16 * j); offers.writeDoubleLE(n.gain, 80 * i + 24 + 16 * j); });
  });
  const blocks = Buffer.alloc(280 * t.schedule.length);
  t.schedule.forEach((b, i) => {
    blocks.writeUInt32LE(b.temperament === 'all' ? ALL : b.temperament, 280 * i); blocks.writeUInt32LE(b.offers.length, 280 * i + 4);
    blocks.writeDoubleLE(b.from, 280 * i + 8); blocks.writeDoubleLE(b.to, 280 * i + 16);
    b.offers.forEach((o, j) => blocks.writeUInt32LE(o, 280 * i + 24 + 4 * j));
  });
  return Buffer.concat([head, needs, temps, offers, blocks]);
}
function unitsBytes(us) {
  const b = Buffer.alloc(8 + 144 * us.length);
  b.writeUInt32LE(us.length, 0);
  us.forEach((u, i) => { b.writeUInt32LE(u.temperament, 8 + 144 * i); b.writeUInt32LE(u.home, 12 + 144 * i); u.start.forEach((v, j) => b.writeDoubleLE(v, 24 + 144 * i + 8 * j)); });
  return b;
}
const calm = (weights) => ({ weights, amplitude: 0, period: 6 });
const day = (t) => ({ length: 1440, start: 8, decay: 4, reach: 2, schedule: [], ...t });

// ---- The driver: life_init on assets 0 to 2 (table, graph, units), then each step the affinity
// events due, life_step, and each unit's choice, stamp and needs and the listed pairs' affinity.
const PAGES = 256, WRITES_AT = 65_536, DATA_AT = 1 << 20, ASSETS_AT = 4 << 20, STATE_AT = 8 << 20, FUEL = 10_000_000;
const i32 = (x) => `(i32.const ${x | 0})`;
const dataText = (b) => Array.from(b, (x) => `\\${x.toString(16).padStart(2, '0')}`).join('');
const SIZE = { i32: 4, f64: 8 };
function offsets(writes) {
  const at = {};
  let off = 0;
  for (const [name, w] of Object.entries(writes)) { at[name] = WRITES_AT + off; off = (off + SIZE[w.type] * (w.count ?? 1) + 7) & ~7; }
  return at;
}
function driver(name, module, level, { events = [], pairs = [] } = {}) {
  const U = level.units.length, N = level.table.needs.length;
  const lengths = [level.bytes.table.length, level.bytes.graph.length, level.bytes.units.length];
  const addr = []; let a = ASSETS_AT;
  for (const n of lengths) { addr.push(a + 4); a += 4 + n; }
  const writes = { need: { type: 'f64', count: U * N }, choice: { type: 'i32', count: U }, stamp: { type: 'i32', count: U }, ...(pairs.length ? { aff: { type: 'f64', count: pairs.length } } : {}), ret: { type: 'i32' } };
  const at = offsets(writes);
  const ev = Buffer.alloc(24 * Math.max(1, events.length));
  events.forEach((e, i) => { ev.writeInt32LE(e.step, 24 * i); ev.writeInt32LE(e.a, 24 * i + 4); ev.writeInt32LE(e.b, 24 * i + 8); ev.writeDoubleLE(e.by, 24 * i + 16); });
  const pr = Buffer.alloc(8 * Math.max(1, pairs.length));
  pairs.forEach(([p, q], i) => { pr.writeInt32LE(p, 8 * i); pr.writeInt32LE(q, 8 * i + 4); });
  const PAIRS = DATA_AT + ev.length;
  const text = `(module
  (import "env" "__linear_memory" (memory ${PAGES} ${PAGES}))
${NAMES.map((n) => `  (import "${module}" "${n}" (func $${n} ${WAT_SIG(n)}))`).join('\n')}
  (global (export "reads_at") i32 (i32.const 0))
  (global (export "writes_at") i32 (i32.const ${WRITES_AT}))
  (global (export "assets_at") i32 (i32.const ${ASSETS_AT}))
  (func (export "init") (param $seed i64)
    (i32.store ${i32(at.ret)} (call $life_init ${i32(STATE_AT)} ${i32(addr[0])} ${i32(addr[1])} ${i32(addr[2])} ${i32(level.rate)})))
  (func (export "step") (param $k64 i64) (local $k i32) (local $e i32) (local $p i32) (local $u i32) (local $n i32)
    (local.set $k (i32.wrap_i64 (local.get $k64)))
    (block $ed (loop $ee
      (br_if $ed (i32.ge_u (local.get $e) ${i32(events.length)}))
      (local.set $p (i32.add ${i32(DATA_AT)} (i32.mul (local.get $e) (i32.const 24))))
      (if (i32.eq (i32.load (local.get $p)) (local.get $k)) (then
        (drop (call $affinity_add ${i32(STATE_AT)} (i32.load offset=4 (local.get $p)) (i32.load offset=8 (local.get $p)) (f64.load offset=16 (local.get $p))))))
      (local.set $e (i32.add (local.get $e) (i32.const 1)))
      (br $ee)))
    (drop (call $life_step ${i32(STATE_AT)} (local.get $k)))
    (block $ud (loop $ue
      (br_if $ud (i32.ge_u (local.get $u) ${i32(U)}))
      (i32.store (i32.add ${i32(at.choice)} (i32.shl (local.get $u) (i32.const 2))) (call $choice ${i32(STATE_AT)} (local.get $u)))
      (i32.store (i32.add ${i32(at.stamp)} (i32.shl (local.get $u) (i32.const 2))) (i32.load (i32.add ${i32(STATE_AT + 64 + 12)} (i32.mul (local.get $u) (i32.const 256)))))
      (local.set $n (i32.const 0))
      (block $nd (loop $ne
        (br_if $nd (i32.ge_u (local.get $n) ${i32(N)}))
        (f64.store (i32.add ${i32(at.need)} (i32.shl (i32.add (i32.mul (local.get $u) ${i32(N)}) (local.get $n)) (i32.const 3)))
          (call $need ${i32(STATE_AT)} (local.get $u) (local.get $n)))
        (local.set $n (i32.add (local.get $n) (i32.const 1)))
        (br $ne)))
      (local.set $u (i32.add (local.get $u) (i32.const 1)))
      (br $ue)))
    (local.set $p (i32.const 0))
    (block $pd (loop $pe
      (br_if $pd (i32.ge_u (local.get $p) ${i32(pairs.length)}))
      (f64.store (i32.add ${i32(at.aff ?? 0)} (i32.shl (local.get $p) (i32.const 3)))
        (call $affinity ${i32(STATE_AT)} (i32.load (i32.add ${i32(PAIRS)} (i32.shl (local.get $p) (i32.const 3)))) (i32.load offset=4 (i32.add ${i32(PAIRS)} (i32.shl (local.get $p) (i32.const 3))))))
      (local.set $p (i32.add (local.get $p) (i32.const 1)))
      (br $pe))))
  (data (i32.const ${DATA_AT}) "${dataText(Buffer.concat([ev, pr]))}"))`;
  return { prog: put(`objects/${name}.wasm`, assemble(name, text, 'program')), writes };
}
function levelOf(name, table, graph, units, rate) {
  const bytes = { table: tableBytes(table), graph, units: unitsBytes(units) };
  const shas = [put(`data/${name}.table`, bytes.table), put(`data/${name}.navg`, bytes.graph), put(`data/${name}.units`, bytes.units)];
  return { table, units, rate, bytes, shas };
}
const item = (prog, writes, shas, rate, links) => ({
  kind: 'logic@1', params: { program: prog, writes, assets: shas, step_rate: rate, budget: { fuel: FUEL, memory: PAGES / 16 }, ...(links ? { links } : {}) },
});
const fixture = (name, f) => put(`fixtures/${name}.json`, Buffer.from(`${JSON.stringify({ name, ...f }, null, 2)}\n`));

// Game hours at step k: k ÷ rate × 24 ÷ day.length; a need is v0 + (gain − drift) × hours.
const hours = (k, rate) => k / rate * 24 / 1440;

// hunger: a corridor of 11 cells, the unit at x 5, a toy at x 6, far food at x 10, near food at x 2.
const G11 = corridor(11);
const hungerTable = day({
  needs: [{ drift: 25, low: 40, met: 90 }, { drift: 0, low: 10, met: 100 }], temperaments: [calm([1, 1])],
  offers: [{ node: 6, slots: 1, needs: [{ need: 1, gain: 1 }] }, { node: 10, slots: 1, needs: [{ need: 0, gain: 1 }] }, { node: 2, slots: 1, needs: [{ need: 0, gain: 1 }] }],
});
const hungerUnits = [{ temperament: 0, home: 5, start: [100, 30] }];
function hungerFixture(name, module, rate, links) {
  const level = levelOf(`hunger${rate}`, hungerTable, G11, hungerUnits, rate);
  const K = 2.4 * rate * 1440 / 24;
  must(100 - 25 * hours(K, rate) === 40 && 100 - 25 * hours(K - 1, rate) > 40, `hunger reads 40 first at step ${K} at ${rate} Hz`);
  const r = driver(name, module, level);
  return fixture(name, {
    item: item(r.prog, r.writes, level.shas, rate, links), track: [], steps: K + 1,
    expect: { arrays: { 0: { choice: [0] }, [K - 1]: { choice: [0] }, [K]: { need: [40, 30 + hours(K, rate)], choice: [2] } }, tolerance: { abs: 1e-9, rel: 0 }, names: { need: 'need', choice: 'unit' } },
    answer: `Hunger from 100 drifting 25 a game hour on a 1,440 s day: game hour 2.4 is step 2.4 × ${rate} × 1,440 ÷ 24 = ${K} at ${rate} Hz, where it reads 100 − 25 × 2.4 = 40, its low. Until then the toy (offer 0, play 30 → urgency 0.7) is the only offer that scores; at 40 only hunger counts, and the near food (offer 2, path cost 3) scores 0.6 × 1 ÷ 1.3 over the far one (offer 1, cost 5, 0.6 ÷ 1.5). Play gains 1 a game hour at the toy: ${30 + hours(K, rate)}.`,
  });
}

// weights: two units at rest 50 and play 50, weights (2, 1) and (1, 2); a bed at x 3, a toy at x 7.
const weightsTable = day({
  needs: [{ drift: 5, low: 10, met: 100 }, { drift: 5, low: 10, met: 100 }], temperaments: [calm([2, 1]), calm([1, 2])],
  offers: [{ node: 3, slots: 2, needs: [{ need: 0, gain: 10 }] }, { node: 7, slots: 2, needs: [{ need: 1, gain: 10 }] }],
});
const weightsLevel = levelOf('weights', weightsTable, G11, [{ temperament: 0, home: 5, start: [50, 50] }, { temperament: 1, home: 5, start: [50, 50] }], 60);
const weightsRun = driver('weights', `lib:${IFACE}`, weightsLevel);
const weightsFixture = fixture('weights', {
  item: item(weightsRun.prog, weightsRun.writes, weightsLevel.shas, 60), track: [], steps: 1,
  expect: { arrays: { 0: { choice: [0, 1] } }, tolerance: 'exact', names: { choice: 'unit' } },
  answer: 'Both needs at 50, so urgency is the weight × 0.5; bed and toy are each 2 m away with a gain of 10. Unit 0 (rest 2, play 1) scores the bed 2 × 0.5 × 10 ÷ 1.2 against the toy\'s 1 × 0.5 × 10 ÷ 1.2 and takes the bed (offer 0); unit 1 the reverse takes the toy (offer 1). Weights of 1 tie both, and the lower index sends both to the bed.',
});

// affinity: five +8 between units 0 and 1 and twenty between 1 and 2 at step 0, decay 4 a game hour.
const pairTable = day({ needs: [{ drift: 0, low: 10, met: 100 }], temperaments: [calm([1])], offers: [{ node: 1, slots: 3, needs: [{ need: 0, gain: 1 }] }] });
const pairLevel = levelOf('pairs', pairTable, corridor(3), [0, 1, 2].map((x) => ({ temperament: 0, home: x, start: [100] })), 60);
const adds = (a, b, n) => Array.from({ length: n }, () => ({ step: 0, a, b, by: 8 }));
const pairRun = driver('affinity', `lib:${IFACE}`, pairLevel, { events: [...adds(0, 1, 5), ...adds(1, 2, 20)], pairs: [[0, 1], [1, 0], [1, 2]] });
const affinityFixture = fixture('affinity', {
  item: item(pairRun.prog, pairRun.writes, pairLevel.shas, 60), track: [], steps: 3601,
  expect: { arrays: { 0: { aff: [40, 40, 100] }, 1800: { aff: [38, 38, 98] }, 3600: { aff: [36, 36, 96] } }, tolerance: { abs: 1e-9, rel: 0 }, names: { aff: 'pair' } },
  answer: 'Five interactions of +8 make 40; twenty make 160, held to 100. Each decays toward 0 by 4 a game hour: a game hour is 60 s, 3,600 steps at 60 Hz, so 38 and 98 at step 1,800 and 36 and 96 at step 3,600. A pair is one number, (1, 0) reading what (0, 1) does.',
});

// order: eight units, each stamped with the units visited before it.
const orderLevel = levelOf('order', pairTable, corridor(3), Array.from({ length: 8 }, () => ({ temperament: 0, home: 0, start: [100] })), 60);
const orderRun = driver('order', `lib:${IFACE}`, orderLevel);
const ids = (from) => Array.from({ length: 8 }, (_, u) => from + u);
const orderFixture = fixture('order', {
  item: item(orderRun.prog, orderRun.writes, orderLevel.shas, 60), track: [], steps: 2,
  expect: { arrays: { 0: { stamp: ids(0) }, 1: { stamp: ids(8) } }, tolerance: 'exact', names: { stamp: 'unit' } },
  answer: 'Eight units visited in ID order: each unit\'s stamp is the count of units visited before it, so step 0 stamps 0 to 7 and step 1 stamps 8 to 15 in unit order; any other visiting order stamps them otherwise.',
});

const hungerIface = hungerFixture('hunger', `lib:${IFACE}`, 30);
const own = {};
const linkOf = (name, asset) => [{ name: `${name}@1.0.0`, asset }];
own['life.ref'] = hungerFixture('life_ref_own', 'lib:life.ref', 60, linkOf('life.ref', refAsset));
for (const p of PLANTS) own[p] = hungerFixture(`${p}_own`, `lib:${p}`, 60, linkOf(p, plantAsset[p]));

// ---- life.table@1: the validator and its twins.
const validator = put('objects/life_table.wasm', scratch((dir) => {
  writeFileSync(join(dir, 'life_table.wat'), readFileSync(join(OUT, 'src', 'life_table.wat')));
  const run = spawnSync(assembler, [dir, join(dir, 'life_table.wat')], { encoding: 'utf8' });
  if (run.status !== 0) throw Error(`life_table doesn't assemble: ${run.stderr}`);
  return readFileSync(join(dir, 'life_table.wasm'));
}));
const seventeen = put('data/seventeen_needs.table', tableBytes(day({ needs: Array.from({ length: 17 }, () => ({ drift: 1, low: 10, met: 90 })), temperaments: [calm([1])], offers: [{ node: 0, slots: 1, needs: [{ need: 0, gain: 1 }] }] })));
const pastCount = put('data/need_past_count.table', tableBytes(day({ needs: [{ drift: 1, low: 10, met: 90 }], temperaments: [calm([1])], offers: [{ node: 0, slots: 1, needs: [{ need: 1, gain: 1 }] }] })));
const MAX_TABLE = 64 + 24 * 16 + 144 * 16 + 80 * 1024 + 280 * 32;
const TABLE_DOC = 'The data a life.lib@1 library reads (#6005), little-endian. Header (64 bytes): magic `LIFT` at 0, version u32 = 1 at 4, day.length f64 at 8 (s, above 0), day.start f64 at 16 (h, 0 to below 24), affinity.decay f64 at 24 (per game h, 0 or more), affinity.reach f64 at 32 (m, 0 or more), counts u32 at 40 (needs, 1 to 16), 44 (temperaments, 1 to 16), 48 (offers, 1 to 1,024) and 52 (schedule blocks, 0 to 32), 8 bytes 0 at 56. Then needs[i] of 24 bytes (drift per game h, 0 or more; low and met, 0 to 100, f64), temperaments[i] of 144 bytes (16 weights f64, 0 or more, one a need; mood.amplitude f64 at 128, 0 to 1; mood.period f64 at 136, game h above 0), offers[i] of 80 bytes (node u32; slots u32 at 4, 1 to 255; need count u32 at 8, 1 to 4; u32 0 at 12; then 4 × {need u32 below the need count, u32 0, gain f64 per game h, 0 or more} from 16) and schedule[i] of 280 bytes (temperament u32 below the count or 0xFFFFFFFF for all; offer count u32 at 4, at most 64; from and to f64 at 8 and 16, hours 0 to 24; then 64 u32 offer indices from 24, each of the first count below the offer count). The bytes end there: exactly 64 + 24 needs + 144 temperaments + 80 offers + 280 blocks long.';

const iface = {
  exports: EXPORTS, layout: STATE_LAYOUT, fixtures: [hungerIface, weightsFixture, affinityFixture, orderFixture],
  planted: PLANTS.map((p) => plantAsset[p]), plants: Object.fromEntries(PLANTS.map((p) => [p, plantAsset[p]])),
};
iface.digest = sha256(canonical({ exports: iface.exports, layout: iface.layout, fixtures: iface.fixtures }));
const libs = { 'life.ref@1.0.0': { asset: refAsset, exports: NAMES, fixtures: [own['life.ref']], needs: NEEDS, implements: [IFACE] } };
for (const p of PLANTS) libs[`${p}@1.0.0`] = { asset: plantAsset[p], exports: NAMES, fixtures: [own[p]], needs: NEEDS };

const manifest = {
  name: 'life', version: '1.0.0', license: 'Apache-2.0',
  description: 'Needs for simulated residents (#6005): life.lib@1, needs that drift 0 to 100 by game time, which comes from steps alone; urgency weighed by temperament and a mood that moves in slow waves of the closed function list\'s noise; offers on the navigation graph chosen by score over a least-cost search from each unit\'s home, their slots held through behave.claim; pairwise affinity that decays toward 0; and a day\'s schedule. Its reference library is life.ref; its fixtures are worked here from the rules, and every planted library fails one. The table is life.table@1. Written by scripts/life-pack.mjs; the library is src/life.rs and each program\'s text is in src/.',
  requires: { core: '>=0.0.0', modules: { logic: '>=0.0.0', sandbox: '>=0.0.0' } },
  interfaces: { [IFACE]: iface },
  layouts: { [TABLE_LAYOUT]: { validator, max_bytes: MAX_TABLE, twins: [seventeen, pastCount], doc: TABLE_DOC } },
  libs,
  assets,
};
writeFileSync(join(OUT, 'pack.json'), `${JSON.stringify(manifest, null, 2)}\n`);
console.log(`wrote ${OUT}: ${assets.length} assets; ${IFACE} ${iface.digest}`);
