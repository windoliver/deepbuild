import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const assembler = process.argv[2];
if (!assembler) throw Error('usage: node scripts/behave-pack.mjs <assembler>');
const REPO = join(dirname(fileURLToPath(import.meta.url)), '..');
const OUT = join(REPO, 'packs', 'behave-1.0.0');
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
  const dir = mkdtempSync(join(tmpdir(), 'behave-pack-'));
  try { return f(dir); } finally { rmSync(dir, { recursive: true, force: true }); }
}
const must = (ok, what) => { if (!ok) throw Error(`a fixture's answer doesn't hold: ${what}`); };

const BT = 'bt@1', PERCEIVE = 'perceive.lib@1', TREE_LAYOUT = 'bt.tree@1';
const sig = (params, results = ['i32']) => ({ params, results });
const SIGS = {
  bt_init: sig(['i32', 'i32', 'i32', 'i32']), bt_step: sig(['i32', 'i32', 'i32']),
  sense_init: sig(['i32', 'i32', 'i32', 'i32', 'i32', 'i32']), sense_step: sig(['i32', 'i32', 'i32', 'i32', 'i32', 'i32']),
  sense_seen: sig(['i32', 'i32', 'i32']), sense_memory: sig(['i32', 'i32', 'i32', 'i32']), sense_heard: sig(['i32', 'i32', 'i32']),
  pick: sig(['i32', 'i32', 'i32', 'i32']), claim_init: sig(['i32', 'i32', 'i32']), claim_step: sig(['i32', 'i32', 'i32', 'i32', 'i32']),
};
const exportsOf = (names) => names.map((name) => ({ name, ...SIGS[name] }));
const BT_EXPORTS = exportsOf(['bt_init', 'bt_step']);
const SENSE_EXPORTS = exportsOf(['sense_init', 'sense_step', 'sense_seen', 'sense_memory', 'sense_heard']);
const WAT_SIG = (n) => `(param ${SIGS[n].params.join(' ')}) (result ${SIGS[n].results.join(' ')})`;

const LIBS = {
  tree: { name: 'behave.tree', cfg: 'lib_tree', exports: ['bt_init', 'bt_step'] },
  sense: { name: 'behave.sense', cfg: 'lib_sense', exports: ['sense_init', 'sense_step', 'sense_seen', 'sense_memory', 'sense_heard'] },
  pick: { name: 'behave.pick', cfg: 'lib_pick', exports: ['pick'] },
  claim: { name: 'behave.claim', cfg: 'lib_claim', exports: ['claim_init', 'claim_step'] },
};
const PLANTS = {
  bt_guards_on_leaf_end: 'tree', bt_counts_frames: 'tree', bt_hash_order: 'tree',
  sense_lose_is_radius: 'sense', sense_asks_all: 'sense', pick_skips_unseen: 'pick', claim_read_order: 'claim',
};
const CFGS = [...Object.values(LIBS).map((l) => l.cfg), ...Object.keys(PLANTS)];

const channel = /channel\s*=\s*"([^"]+)"/.exec(readFileSync(join(REPO, 'rust-toolchain.toml'), 'utf8'))[1];
function library(file, cfgs) {
  const bytes = scratch((dir) => {
    const out = join(dir, `${file}.o`);
    const run = spawnSync('rustc', [
      '--target', 'wasm32-unknown-unknown', '--crate-type=lib', '--crate-name', 'behave', '--edition', '2021', '--emit=obj',
      '-C', 'opt-level=3', '-C', 'panic=abort', '-C', 'target-cpu=mvp', '-C', 'debuginfo=0',
      '-C', 'target-feature=+bulk-memory,+sign-ext,+nontrapping-fptoint', '--check-cfg', `cfg(${CFGS.join(',')})`,
      ...cfgs.flatMap((c) => ['--cfg', c]), '-o', out, join(OUT, 'src', 'behave.rs'),
    ], { encoding: 'utf8', env: { ...process.env, RUSTUP_TOOLCHAIN: channel } });
    if (run.status !== 0) throw Error(`${file} doesn't build: ${run.stderr}`);
    return readFileSync(out);
  });
  const imports = WebAssembly.Module.imports(new WebAssembly.Module(bytes));
  if (JSON.stringify(imports) !== JSON.stringify([{ module: 'env', name: '__linear_memory', kind: 'memory' }])) {
    throw Error(`${file} imports ${JSON.stringify(imports)}: a library imports only the caller's memory`);
  }
  return put(`objects/${file}.wasm`, bytes);
}
const libAsset = Object.fromEntries(Object.entries(LIBS).map(([k, l]) => [k, library(l.name.replace('.', '_'), [l.cfg])]));
const plantAsset = Object.fromEntries(Object.entries(PLANTS).map(([p, k]) => [p, library(p, [LIBS[k].cfg, p])]));

const PAGES = 256, WRITES_AT = 65_536, DATA_AT = 1 << 20, RECORDS_AT = 2 << 20, SERVICES_AT = 3 << 20, ASSETS_AT = 4 << 20, STATE_AT = 8 << 20;
const BOARDS_AT = RECORDS_AT + 4096, BOARD = 256;
const FUEL = 10_000_000;
const i32 = (x) => `(i32.const ${x | 0})`;
const dataText = (b) => Array.from(b, (x) => `\\${x.toString(16).padStart(2, '0')}`).join('');
const SIZE = { i32: 4, f64: 8, vec3: 24 };
function offsets(writes) {
  const at = {};
  let off = 0;
  for (const [name, w] of Object.entries(writes)) { at[name] = WRITES_AT + off; off = (off + SIZE[w.type] * (w.count ?? 1) + 7) & ~7; }
  return at;
}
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
const head = (module, uses, services = false) => `
(module
  (import "env" "__linear_memory" (memory ${PAGES} ${PAGES}))
${uses.map((n) => `  (import "${module}" "${n}" (func $${n} ${WAT_SIG(n)}))`).join('\n')}
  (global (export "reads_at") i32 (i32.const 0))
  (global (export "writes_at") i32 (i32.const ${WRITES_AT}))
  (global (export "assets_at") i32 (i32.const ${ASSETS_AT}))${services ? `
  (global (export "services_at") i32 (i32.const ${SERVICES_AT}))` : ''}`;
const fixture = (name, f) => put(`fixtures/${name}.json`, Buffer.from(`${JSON.stringify({ name, ...f }, null, 2)}\n`));
const item = (prog, writes, data, rate, links) => ({
  kind: 'logic@1', params: { program: prog, writes, ...(data.length ? { assets: data } : {}), step_rate: rate, budget: { fuel: FUEL, memory: PAGES / 16 }, ...(links ? { links } : {}) },
});

const KIND = { selector: 0, sequence: 1, parallel: 2, guard: 3, cooldown: 4, wait: 5, leaf: 6 };
const leaf = (id, seen = false) => ({ kind: 'leaf', arg: id, seen });
const guard = (flag, child) => ({ kind: 'guard', arg: flag, children: [child] });
const cooldown = (seconds, child) => ({ kind: 'cooldown', seconds, children: [child] });
const selector = (...children) => ({ kind: 'selector', children });
const sequence = (...children) => ({ kind: 'sequence', children });
function treeBytes(root) {
  const order = [root];
  const first = new Map();
  for (let i = 0; i < order.length; i++) { first.set(order[i], order.length); order.push(...(order[i].children ?? [])); }
  const b = Buffer.alloc(16 + 32 * order.length);
  b.write('BTR1', 0, 'latin1'); b.writeUInt32LE(1, 4); b.writeUInt32LE(order.length, 8);
  order.forEach((s, i) => {
    const at = 16 + 32 * i;
    b.writeUInt32LE(KIND[s.kind], at); b.writeUInt32LE(s.children?.length ? first.get(s) : 0, at + 4);
    b.writeUInt32LE(s.children?.length ?? 0, at + 8); b.writeUInt32LE(s.arg ?? 0, at + 12);
    b.writeDoubleLE(s.seconds ?? 0, at + 16); b.writeUInt32LE(s.seen ? 1 : 0, at + 24);
  });
  return b;
}
const guardTree = treeBytes(selector(guard(0, leaf(2)), sequence(leaf(0), leaf(1))));
const GUARD_NODES = { chase: 3, a: 4, b: 5 };
const cooldownTree = treeBytes(cooldown(2.0, leaf(0)));
const guardSha = put('data/guard.btr', guardTree);
const cooldownSha = put('data/cooldown.btr', cooldownTree);
function treeDriver(name, module, d) {
  const writes = { leaf: { type: 'i32', count: d.agents }, ret: { type: 'i32' }, ...(d.stamps ? { stamp: { type: 'i32', count: d.agents } } : {}) };
  const at = offsets(writes);
  const modes = Buffer.alloc(128);
  d.answers.forEach((m, j) => modes.writeInt32LE(m, 4 * j));
  const events = Buffer.alloc(12 * Math.max(1, d.events.length));
  d.events.forEach((e, i) => { events.writeInt32LE(e.step, 12 * i); events.writeInt32LE(e.flag, 12 * i + 4); events.writeInt32LE(e.value, 12 * i + 8); });
  const MODES = DATA_AT, EVENTS = DATA_AT + 128;
  const stamps = d.stamps ? `
    (local.set $a (i32.const 0))
    (loop $copy
      (i32.store (i32.add ${i32(at.stamp)} (i32.shl (local.get $a) (i32.const 2))) (i32.load (i32.add ${i32(STATE_AT + 288 + 4)} (i32.mul (local.get $a) (i32.const 2064)))))
      (local.set $a (i32.add (local.get $a) (i32.const 1)))
      (br_if $copy (i32.lt_u (local.get $a) ${i32(d.agents)})))` : '';
  const text = `${head(module, ['bt_init', 'bt_step'])}
  (func (export "init") (param $seed i64)
    (i32.store ${i32(at.ret)} (call $bt_init ${i32(STATE_AT)} ${i32(ASSETS_AT + 4)} ${i32(d.agents)} ${i32(d.rate)})))
  (func (export "step") (param $k64 i64) (local $k i32) (local $a i32) (local $j i32) (local $e i32) (local $ev i32) (local $m i32) (local $v i32) (local $b i32)
    (local.set $k (i32.wrap_i64 (local.get $k64)))
    (block $evdone (loop $evs
      (br_if $evdone (i32.ge_u (local.get $e) ${i32(d.events.length)}))
      (local.set $ev (i32.add ${i32(EVENTS)} (i32.mul (local.get $e) (i32.const 12))))
      (if (i32.eq (i32.load (local.get $ev)) (local.get $k)) (then
        (local.set $a (i32.const 0))
        (loop $each
          (i32.store (i32.add (i32.add ${i32(BOARDS_AT)} (i32.mul (local.get $a) ${i32(BOARD)})) (i32.shl (i32.load offset=4 (local.get $ev)) (i32.const 2))) (i32.load offset=8 (local.get $ev)))
          (local.set $a (i32.add (local.get $a) (i32.const 1)))
          (br_if $each (i32.lt_u (local.get $a) ${i32(d.agents)})))))
      (local.set $e (i32.add (local.get $e) (i32.const 1)))
      (br $evs)))
    (local.set $a (i32.const 0))
    (loop $agents
      (local.set $b (i32.add ${i32(BOARDS_AT)} (i32.mul (local.get $a) ${i32(BOARD)})))
      (local.set $j (i32.const 0))
      (loop $leaves
        (local.set $m (i32.load (i32.add ${i32(MODES)} (i32.shl (local.get $j) (i32.const 2)))))
        (local.set $v (local.get $m))
        (if (i32.ge_u (local.get $m) (i32.const 4)) (then
          (local.set $v (i32.eqz (i32.rem_u (i32.add (local.get $k) (i32.const 1)) (local.get $m))))))
        (i32.store (i32.add (local.get $b) (i32.shl (i32.add (local.get $j) (i32.const 32)) (i32.const 2))) (local.get $v))
        (local.set $j (i32.add (local.get $j) (i32.const 1)))
        (br_if $leaves (i32.lt_u (local.get $j) (i32.const 32))))
      (local.set $a (i32.add (local.get $a) (i32.const 1)))
      (br_if $agents (i32.lt_u (local.get $a) ${i32(d.agents)})))
    (drop (call $bt_step ${i32(STATE_AT)} ${i32(BOARDS_AT)} ${i32(at.leaf)}))${stamps})
  (data (i32.const ${DATA_AT}) "${dataText(Buffer.concat([modes, events]))}"))`;
  return { prog: program(name, text), writes };
}
const answers = (set) => { const a = Array(32).fill(0); for (const [k, v] of Object.entries(set)) a[k] = v; return a; };

const guardRun = treeDriver('guard', `lib:${BT}`, { agents: 1, rate: 60, answers: answers({ 0: 90, 1: 90 }), events: [{ step: 60, flag: 0, value: 1 }, { step: 240, flag: 0, value: 0 }] });
const guardFixture = fixture('guard', {
  item: item(guardRun.prog, guardRun.writes, [guardSha], 60), track: [], steps: 241,
  expect: { arrays: { 59: { leaf: [GUARD_NODES.a] }, 60: { leaf: [GUARD_NODES.chase] }, 239: { leaf: [GUARD_NODES.chase] }, 240: { leaf: [GUARD_NODES.a] } }, tolerance: 'exact', names: { leaf: 'agent' } },
  answer: 'A selector over guard(seen) → chase and a sequence of two patrol leaves that each succeed every 1.5 s, at 60 Hz, with seen raised at step 60 (1.0 s) and cleared at step 240 (4.0 s): the tick starts at the root each step, so the guard that turns true at step 60 ends the running patrol leaf at that step and chase (node 3) runs from 60 to 239; at 240 the guard fails and the sequence, ended while it wasn\'t reached, starts over at its first leaf (node 4).',
});
const cooldownRun = treeDriver('cooldown', `lib:${BT}`, { agents: 1, rate: 120, answers: answers({ 0: 1 }), events: [] });
const cooldownFixture = fixture('cooldown', {
  item: item(cooldownRun.prog, cooldownRun.writes, [cooldownSha], 120), track: [], steps: 481,
  expect: { arrays: { 0: { leaf: [1] }, 1: { leaf: [-1] }, 120: { leaf: [-1] }, 239: { leaf: [-1] }, 240: { leaf: [1] }, 480: { leaf: [1] } }, tolerance: 'exact', names: { leaf: 'agent' } },
  answer: 'A 2.0 s cooldown over a leaf that always succeeds, at 120 Hz: round(2.0 × 120) = 240 steps, so the leaf (node 1) runs at steps 0, 240 and 480 and nothing runs between; a cooldown counted as 60 steps a second would run it at step 120.',
});
const ORDER_AGENTS = 8;
const orderRun = treeDriver('order', `lib:${BT}`, { agents: ORDER_AGENTS, rate: 60, answers: answers({ 0: 1 }), events: [], stamps: true });
const ids = (from) => Array.from({ length: ORDER_AGENTS }, (_, a) => from + a);
const orderFixture = fixture('order', {
  item: item(orderRun.prog, orderRun.writes, [cooldownSha], 60), track: [], steps: 2,
  expect: { arrays: { 0: { stamp: ids(0) }, 1: { stamp: ids(ORDER_AGENTS) } }, tolerance: 'exact', names: { stamp: 'agent' } },
  answer: 'Eight agents ticked in agent ID order: each agent\'s stamp is the count of agents ticked before it, so step 0 stamps 0 to 7 and step 1 stamps 8 to 15 in agent order; any other visiting order stamps them otherwise.',
});

const REQUEST = 160;
function formBytes(f) {
  const b = Buffer.alloc(40);
  b.writeDoubleLE(f.radius, 0); b.writeDoubleLE(f.lose, 8); b.writeDoubleLE(f.halfAngle, 16);
  b.writeInt32LE(f.maxAge, 24); b.writeUInt32LE(0xffffffff, 28); b.writeDoubleLE(0, 32);
  return b;
}
const FORM = { radius: 10, lose: 12, halfAngle: 45, maxAge: 180 };
function senseDriver(name, module, frames, cap) {
  const n = frames[0].agents.length, m = frames[0].targets.length, F = frames.length;
  const writes = { seen: { type: 'i32', count: n * m }, age: { type: 'i32', count: n * m }, mem: { type: 'f64', count: 3 * n * m }, count: { type: 'i32' }, flips: { type: 'i32' }, ret: { type: 'i32' } };
  const at = offsets(writes);
  const FB = 48 * n + 24 * m;
  const frameBytes = Buffer.concat(frames.map((f) => {
    const b = Buffer.alloc(FB);
    f.agents.forEach((a, i) => [...a.pos, ...a.facing].forEach((v, j) => b.writeDoubleLE(v, 48 * i + 8 * j)));
    f.targets.forEach((t, i) => t.forEach((v, j) => b.writeDoubleLE(v, 48 * n + 24 * i + 8 * j)));
    return b;
  }));
  const FORM_AT = DATA_AT, FRAMES = DATA_AT + 64, AGENTS = RECORDS_AT, TARGETS = RECORDS_AT + 48 * n, LAST = RECORDS_AT - 8;
  const RESULTS = SERVICES_AT + 8 + REQUEST * cap;
  const text = `${head(module, ['sense_init', 'sense_step', 'sense_seen', 'sense_memory'])}
  (func (export "init") (param $seed i64)
    (i32.store ${i32(at.ret)} (call $sense_init ${i32(STATE_AT)} ${i32(n)} ${i32(m)} (i32.const 1) ${i32(cap)} ${i32(FORM_AT)})))
  (func (export "step") (param $k64 i64) (local $f i32) (local $src i32) (local $p i32) (local $s i32)
    (local.set $f (i32.wrap_i64 (local.get $k64)))
    (if (i32.gt_u (local.get $f) ${i32(F - 1)}) (then (local.set $f ${i32(F - 1)})))
    (local.set $src (i32.add ${i32(FRAMES)} (i32.mul (local.get $f) ${i32(FB)})))
    (memory.copy ${i32(AGENTS)} (local.get $src) ${i32(48 * n)})
    (memory.copy ${i32(TARGETS)} (i32.add (local.get $src) ${i32(48 * n)}) ${i32(24 * m)})
    (i32.store ${i32(RESULTS)} (i32.load ${i32(SERVICES_AT)}))
    (i32.store ${i32(at.count)} (call $sense_step ${i32(STATE_AT)} ${i32(AGENTS)} ${i32(TARGETS)} ${i32(SERVICES_AT)} (i32.const 0) (i32.const 0)))
    (local.set $s (call $sense_seen ${i32(STATE_AT)} (i32.const 0) (i32.const 0)))
    (if (i32.and (i32.ne (local.get $s) (i32.load ${i32(LAST)})) (i32.gt_u (local.get $f) (i32.const 0))) (then
      (i32.store ${i32(at.flips)} (i32.add (i32.load ${i32(at.flips)}) (i32.const 1)))))
    (i32.store ${i32(LAST)} (local.get $s))
    (loop $pairs
      (i32.store (i32.add ${i32(at.seen)} (i32.shl (local.get $p) (i32.const 2)))
        (call $sense_seen ${i32(STATE_AT)} (i32.div_u (local.get $p) ${i32(m)}) (i32.rem_u (local.get $p) ${i32(m)})))
      (i32.store (i32.add ${i32(at.age)} (i32.shl (local.get $p) (i32.const 2)))
        (call $sense_memory ${i32(STATE_AT)} (i32.div_u (local.get $p) ${i32(m)}) (i32.rem_u (local.get $p) ${i32(m)}) (i32.add ${i32(at.mem)} (i32.mul (local.get $p) (i32.const 24)))))
      (local.set $p (i32.add (local.get $p) (i32.const 1)))
      (br_if $pairs (i32.lt_u (local.get $p) ${i32(n * m)}))))
  (data (i32.const ${DATA_AT}) "${dataText(Buffer.concat([formBytes(FORM), Buffer.alloc(24), frameBytes]))}"))`;
  return { prog: program(name, text), writes };
}
const EYE = [0, 1, 0], FACING = [1, 0, 0];
const one = (targets) => targets.map((t) => ({ agents: [{ pos: EYE, facing: FACING }], targets: [t] }));
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
function sightRule(path) {
  const seen = [false];
  for (let k = 0; k < path.length - 1; k++) seen.push(dist(EYE, path[k]) <= (seen[k] ? FORM.lose : FORM.radius));
  return seen;
}
const TRIPS = 8;
const pace = Array.from({ length: 120 * TRIPS + 1 }, (_, k) => { const d = k % 120; return [d <= 60 ? 10.5037 - d / 60 : 9.5037 + (d - 60) / 60, 1, 0]; });
const paceSeen = sightRule(pace);
const paceFlips = paceSeen.reduce((n, x, i) => n + (i > 0 && x !== paceSeen[i - 1] ? 1 : 0), 0);
must(paceFlips === 1, 'pacing ±0.5 m across 10 m changes seen once under the lose radius');
const paceRun = senseDriver('pace', `lib:${PERCEIVE}`, one(pace), 4);
const paceFixture = fixture('pace', {
  item: item(paceRun.prog, paceRun.writes, [], 60), track: [], steps: pace.length,
  expect: { arrays: { [pace.length - 1]: { flips: [paceFlips] } }, tolerance: 'exact' },
  answer: 'One agent at (0, 1, 0) facing +x, radius 10 m, lose_radius 12 m, half_angle 45°, and a target pacing between 9.5037 m and 10.5037 m for 8 round trips in an open world: it is first seen the step after it reads 10 m or less and then stays within 12 m, so seen changes once; with a lose radius of 10 m it would change at every crossing, 16 times.',
});
const LOST = 600;
const memPath = Array.from({ length: LOST + FORM.maxAge + 2 }, (_, k) => (k < LOST - 1 ? [5, 1, 0] : [20, 1, 0]));
const memRun = senseDriver('memory', `lib:${PERCEIVE}`, one(memPath), 4);
const memFixture = fixture('memory', {
  item: item(memRun.prog, memRun.writes, [], 60), track: [], steps: memPath.length,
  expect: {
    arrays: { [LOST - 1]: { seen: [1], age: [0] }, [LOST]: { seen: [0], age: [0], mem: [5, 1, 0] }, [LOST + FORM.maxAge - 1]: { age: [FORM.maxAge - 1], mem: [5, 1, 0] }, [LOST + FORM.maxAge]: { age: [-1] } },
    tolerance: 'exact', names: { age: 'pair' },
  },
  answer: 'A target at (5, 1, 0) steps to (20, 1, 0) at step 599: seen reads true at 599 from step 598\'s ray and false at 600; its last seen point (5, 1, 0) holds with age k − 600 through step 779 and, at max_age 180 steps, is gone at step 780.',
});
const CROWD = { agents: 64, targets: 4, cap: 32 };
const crowdFrame = { agents: Array.from({ length: CROWD.agents }, (_, a) => ({ pos: [0, 1, -2 + (4 * a) / (CROWD.agents - 1)], facing: FACING })), targets: Array.from({ length: CROWD.targets }, (_, t) => [6, 1, -1.5 + t]) };
const capRun = senseDriver('cap', `lib:${PERCEIVE}`, [crowdFrame], CROWD.cap);
const capFixture = fixture('cap', {
  item: item(capRun.prog, capRun.writes, [], 60), track: [], steps: 8,
  expect: { arrays: Object.fromEntries(Array.from({ length: 8 }, (_, k) => [k, { count: [CROWD.cap] }])), tolerance: 'exact' },
  answer: '64 agents and 4 targets, every pair in range and cone, under a cap of 32 rays a step: each step asks exactly 32, never all 256 at once.',
});

function claimDriver(name, module, agents, slots, steps) {
  const writes = { held: { type: 'i32', count: agents }, granted: { type: 'i32' }, ret: { type: 'i32' } };
  const at = offsets(writes);
  const index = Buffer.alloc(8 * steps.length);
  const asks = [];
  let off = 16 + index.length;
  steps.forEach((s, k) => { index.writeInt32LE(DATA_AT + off, 8 * k); index.writeInt32LE(s.length, 8 * k + 4); const b = Buffer.alloc(8 * s.length); s.forEach((x, i) => { b.writeInt32LE(x.agent, 8 * i); b.writeInt32LE(x.slot, 8 * i + 4); }); asks.push(b); off += b.length; });
  const ALIVE = RECORDS_AT;
  const text = `${head(module, ['claim_init', 'claim_step'])}
  (func (export "init") (param $seed i64) (local $a i32)
    (loop $each
      (i32.store (i32.add ${i32(ALIVE)} (i32.shl (local.get $a) (i32.const 2))) (i32.const 1))
      (local.set $a (i32.add (local.get $a) (i32.const 1)))
      (br_if $each (i32.lt_u (local.get $a) ${i32(agents)})))
    (i32.store ${i32(at.ret)} (call $claim_init ${i32(STATE_AT)} ${i32(slots)} ${i32(agents)})))
  (func (export "step") (param $k64 i64) (local $k i32)
    (local.set $k (i32.wrap_i64 (local.get $k64)))
    (if (i32.ge_u (local.get $k) ${i32(steps.length)}) (then (return)))
    (i32.store ${i32(at.granted)} (call $claim_step ${i32(STATE_AT)}
      (i32.load (i32.add ${i32(DATA_AT + 16)} (i32.shl (local.get $k) (i32.const 3))))
      (i32.load offset=4 (i32.add ${i32(DATA_AT + 16)} (i32.shl (local.get $k) (i32.const 3))))
      ${i32(ALIVE)} ${i32(at.held)})))
  (data (i32.const ${DATA_AT}) "${dataText(Buffer.concat([Buffer.alloc(16), index, ...asks]))}"))`;
  return { prog: program(name, text), writes };
}
const SHUFFLED = [5, 2, 7, 0, 3, 6, 1, 4];

function gridGraph(cell, cells) {
  const sorted = [...cells].sort((p, q) => p[1] - q[1] || p[0] - q[0]);
  const index = new Map(sorted.map((c, i) => [`${c[0]},${c[1]}`, i]));
  const links = [];
  sorted.forEach(([x, z], a) => {
    for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
      if (!dx && !dz) continue;
      const b = index.get(`${x + dx},${z + dz}`);
      if (b === undefined || (dx && dz && (index.get(`${x + dx},${z}`) === undefined || index.get(`${x},${z + dz}`) === undefined))) continue;
      links.push({ a, b, cost: Math.fround(Math.hypot(dx, dz) * cell) });
    }
  });
  links.sort((p, q) => p.a - q.a || p.b - q.b);
  const h = Buffer.alloc(72);
  h.write('NAVG', 0, 'latin1'); h.writeUInt32LE(1, 4); h.writeUInt32LE(0, 8);
  [0.3, 1.8, 0.35, 45, cell].forEach((v, i) => h.writeFloatLE(v, 12 + 4 * i));
  h.write('pick', 32, 'latin1'); h.writeUInt32LE(sorted.length, 64); h.writeUInt32LE(links.length, 68);
  const nodes = Buffer.alloc(12 * sorted.length);
  sorted.forEach(([x, z], i) => { nodes.writeFloatLE(0, 12 * i); nodes.writeInt32LE(x, 12 * i + 4); nodes.writeInt32LE(z, 12 * i + 8); });
  const body = Buffer.alloc(16 * links.length);
  links.forEach((l, i) => { body.writeUInt32LE(l.a, 16 * i); body.writeUInt32LE(l.b, 16 * i + 4); body.writeFloatLE(l.cost, 16 * i + 8); });
  return { bytes: Buffer.concat([h, nodes, body]), sorted, links, index };
}
const PICK = { cell: 1, size: 12, wall: 6, centre: [3.5, 0, 6.5], radius: 3, maxCost: 6, away: [0.5, 0, 6.5] };
const pickCells = [];
for (let z = 0; z < PICK.size; z++) for (let x = 0; x < PICK.size; x++) if (!(x === PICK.wall && z !== 0)) pickCells.push([x, z]);
const pg = gridGraph(PICK.cell, pickCells);
const pickSha = put('data/pick.navg', pg.bytes);
function leastFrom(from) {
  const d = pg.sorted.map(() => Infinity);
  const out = pg.sorted.map(() => []);
  for (const l of pg.links) out[l.a].push(l);
  d[from] = 0;
  const done = new Set();
  for (;;) {
    let u = -1;
    d.forEach((c, i) => { if (!done.has(i) && c < Infinity && (u < 0 || c < d[u])) u = i; });
    if (u < 0) return d;
    done.add(u);
    for (const l of out[u]) if (d[u] + l.cost < d[l.b]) d[l.b] = d[u] + l.cost;
  }
}
const nodeAt = (p) => pg.index.get(`${Math.floor(p[0] / PICK.cell)},${Math.floor(p[2] / PICK.cell)}`) ?? -1;
const RING = 8;
const ring = Array.from({ length: RING }, (_, i) => { const t = (2 * Math.PI * i) / RING; return [PICK.centre[0] + PICK.radius * Math.cos(t), 0, PICK.centre[2] + PICK.radius * Math.sin(t)]; });
const costs = leastFrom(nodeAt(PICK.centre));
const reach = ring.map((p, i) => ({ i, p, n: nodeAt(p) })).filter((c) => c.n >= 0 && costs[c.n] <= PICK.maxCost);
must(reach.length > 0 && reach.length < RING, 'the wall leaves some ring points unreachable within the cost');
const chosen = [...reach].sort((a, b) => dist(b.p, PICK.away) - dist(a.p, PICK.away) || a.i - b.i)[0];
const ASK = 304;
function askBytes() {
  const b = Buffer.alloc(ASK);
  b.writeInt32LE(1, 0); b.writeInt32LE(0, 4); b.writeInt32LE(RING, 8); b.writeInt32LE(1 | 4, 12);
  PICK.centre.forEach((v, j) => b.writeDoubleLE(v, 16 + 8 * j)); b.writeDoubleLE(PICK.radius, 40);
  PICK.centre.forEach((v, j) => b.writeDoubleLE(v, 48 + 8 * j)); b.writeDoubleLE(PICK.maxCost, 72);
  b.writeInt32LE(1, 120); b.writeInt32LE(DATA_AT + 16 + ASK, 124); b.writeDoubleLE(0, 128);
  b.writeInt32LE(1, 136); b.writeInt32LE(2, 144); b.writeDoubleLE(1, 152); b.writeInt32LE(-1, 272);
  return b;
}
function pickDriver(name, module) {
  const writes = { index: { type: 'i32' }, reason: { type: 'i32' }, point: { type: 'vec3' }, done: { type: 'i32' } };
  const at = offsets(writes);
  const away = Buffer.alloc(24);
  PICK.away.forEach((v, j) => away.writeDoubleLE(v, 8 * j));
  const text = `${head(module, ['pick'], true)}
  (func (export "init") (param $seed i64)
    (memory.copy ${i32(RECORDS_AT)} ${i32(DATA_AT + 16)} ${i32(ASK)}))
  (func (export "step") (param $k64 i64) (local $r i32)
    (if (i32.load ${i32(at.done)}) (then (return)))
    (local.set $r (call $pick ${i32(STATE_AT)} ${i32(ASSETS_AT + 4)} ${i32(RECORDS_AT)} ${i32(SERVICES_AT)}))
    (if (i32.eqz (local.get $r)) (then (return)))
    (i32.store ${i32(at.index)} (i32.load offset=272 ${i32(RECORDS_AT)}))
    (i32.store ${i32(at.reason)} (i32.load offset=276 ${i32(RECORDS_AT)}))
    (memory.copy ${i32(at.point)} ${i32(RECORDS_AT + 280)} (i32.const 24))
    (i32.store ${i32(at.done)} (local.get $r)))
  (data (i32.const ${DATA_AT}) "${dataText(Buffer.concat([Buffer.alloc(16), askBytes(), away]))}"))`;
  return { prog: program(name, text), writes };
}

const own = {};
const assetOf = (lib) => plantAsset[lib] ?? libAsset[Object.keys(LIBS).find((k) => LIBS[k].name === lib)];
const linkOf = (lib) => [{ name: `${lib}@1.0.0`, asset: assetOf(lib) }];
function ownTree(lib) {
  const r = treeDriver(`${lib.replace('.', '_')}_own`, `lib:${lib}`, { agents: 1, rate: 60, answers: answers({ 0: 1 }), events: [] });
  return fixture(`${lib.replace('.', '_')}_own`, {
    item: item(r.prog, r.writes, [cooldownSha], 60, linkOf(lib)), track: [], steps: 121,
    expect: { arrays: { 0: { leaf: [1] }, 60: { leaf: [-1] }, 120: { leaf: [1] } }, tolerance: 'exact' },
    answer: `${lib} by its own name: a 2.0 s cooldown over a leaf that always succeeds, at 60 Hz, runs it at steps 0 and 120 and nothing at 60.`,
  });
}
function ownSense(lib) {
  const walk = Array.from({ length: 300 }, (_, k) => [13.005 - k / 60, 1, 0]);
  const seen = sightRule(walk);
  const first = seen.indexOf(true);
  const r = senseDriver(`${lib.replace('.', '_')}_own`, `lib:${lib}`, one(walk), 4);
  return fixture(`${lib.replace('.', '_')}_own`, {
    item: item(r.prog, r.writes, [], 60, linkOf(lib)), track: [], steps: walk.length,
    expect: { arrays: { [first - 1]: { seen: [0] }, [first]: { seen: [1] } }, tolerance: 'exact' },
    answer: `${lib} by its own name: a target walking in at 1 m/s from 13.005 m is first seen at step ${first}, the step after it first reads 10 m or less.`,
  });
}
function ownClaim(lib, order) {
  const r = claimDriver(`${lib.replace('.', '_')}_own`, `lib:${lib}`, 8, 3, [order.map((agent) => ({ agent, slot: -1 }))]);
  return fixture(`${lib.replace('.', '_')}_own`, {
    item: item(r.prog, r.writes, [], 60, linkOf(lib)), track: [], steps: 1,
    expect: { arrays: { 0: { held: [0, 1, 2, -1, -1, -1, -1, -1], granted: [3] } }, tolerance: 'exact', names: { held: 'agent' } },
    answer: `${lib} by its own name: 8 agents each asking for any of 3 slots in one step, read in the order ${order.join(', ')}: the 3 lowest IDs hold slots 0, 1 and 2.`,
  });
}
function ownPick(lib) {
  const r = pickDriver(`${lib.replace('.', '_')}_own`, `lib:${lib}`);
  return fixture(`${lib.replace('.', '_')}_own`, {
    item: item(r.prog, r.writes, [pickSha], 60, linkOf(lib)), track: [], steps: 8,
    expect: { arrays: { 7: { index: [chosen.i], reason: [0], point: [chosen.p], done: [1] } }, tolerance: { abs: 1e-9, rel: 0 } },
    answer: `${lib} by its own name: on a 12 × 12 grid of 1 m cells with a wall along x = 6 open only at z = 0, 8 points on a 3 m ring around (3.5, 0, 6.5), kept where a Dijkstra search over the links reaches their cell within 6 m, scored by distance from (0.5, 0, 6.5): point ${chosen.i}.`,
  });
}
own[LIBS.tree.name] = ownTree(LIBS.tree.name);
own[LIBS.sense.name] = ownSense(LIBS.sense.name);
own[LIBS.claim.name] = ownClaim(LIBS.claim.name, SHUFFLED);
own[LIBS.pick.name] = ownPick(LIBS.pick.name);
for (const [p, k] of Object.entries(PLANTS)) {
  own[p] = k === 'tree' ? ownTree(p) : k === 'sense' ? ownSense(p) : k === 'claim' ? ownClaim(p, ids(0)) : ownPick(p);
}

const btFixtures = [guardFixture, cooldownFixture, orderFixture];
const senseFixtures = [paceFixture, memFixture, capFixture];
const plantsOf = (kind) => Object.fromEntries(Object.entries(PLANTS).filter(([, k]) => k === kind).map(([p]) => [p, plantAsset[p]]));
const iface = (exports, fixtures, plants, layout) => ({
  exports, ...(layout ? { layout } : {}), fixtures, planted: Object.values(plants), plants,
  digest: sha256(canonical({ exports, layout: layout ?? null, fixtures })),
});
const libs = {};
for (const [k, l] of Object.entries(LIBS)) {
  libs[`${l.name}@1.0.0`] = { asset: libAsset[k], exports: l.exports, fixtures: [own[l.name]], ...(k === 'tree' ? { implements: [BT] } : k === 'sense' ? { implements: [PERCEIVE] } : {}) };
}
for (const [p, k] of Object.entries(PLANTS)) libs[`${p}@1.0.0`] = { asset: plantAsset[p], exports: LIBS[k].exports, fixtures: [own[p]] };

const manifest = {
  name: 'behave', version: '1.0.0', license: 'Apache-2.0',
  description: 'The behaviour kit (#1805): bt@1, a decision tree in the bt.tree@1 layout stepped once a logic step for each agent in agent ID order (behave.tree), with guards checked from the root every tick, cooldowns and waits counted in steps from seconds at the item\'s rate, and each agent\'s running node and timers in bt.state@1; perceive.lib@1, sight through physics.cast@1 with a lose radius, a cap shared in agent ID order, hearing and a memory per agent and target (behave.sense); behave.pick, a place chosen from a ring, a grid or the graph\'s nodes by reachability within a path cost over a nav.graph, rays and distances, split across steps; and behave.claim, slots with one holder each, granted lowest agent ID first. Fixtures are worked here from the rules; every planted library fails one. Written by scripts/behave-pack.mjs; the libraries are src/behave.rs and each program\'s text is in src/.',
  requires: { core: '>=0.0.0', modules: { logic: '>=0.0.0', sandbox: '>=0.0.0' } },
  interfaces: {
    [BT]: iface(BT_EXPORTS, btFixtures, plantsOf('tree'), TREE_LAYOUT),
    [PERCEIVE]: iface(SENSE_EXPORTS, senseFixtures, plantsOf('sense')),
  },
  libs,
  assets,
};
writeFileSync(join(OUT, 'pack.json'), `${JSON.stringify(manifest, null, 2)}\n`);
console.log(`wrote ${OUT}: ${assets.length} assets; ${BT} ${manifest.interfaces[BT].digest}; ${PERCEIVE} ${manifest.interfaces[PERCEIVE].digest}`);
