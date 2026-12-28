import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const [show, dir, logic, baseShow] = process.argv.slice(2);
const root = join(fileURLToPath(new URL('.', import.meta.url)), '..', '..', '..');
const ev = join(dir, 'evidence');
mkdirSync(ev, { recursive: true });
const sha256 = (b) => createHash('sha256').update(b).digest('hex');
const LICENSE = { id: 'CC0-1.0', terms: 'Public domain dedication.', shareable: true, credit: 'The #212 evidence film.' };
const SEED = 212;
const SPAN = 3;
const STEPS = SPAN * 60;
const BLOCKS = 8;
const PER_BLOCK = 1000;
const AGENTS = BLOCKS * PER_BLOCK;
const AT = { table: 512, radii: 640, centre: 896, scale: 912, live: 1024, gen: 5024, out: 9024, spread: 201024 };
const STRIDE = PER_BLOCK * 24;
const TURN = Array.from({ length: BLOCKS }, (_, b) => (b % 2 ? -1 : 1) * (0.03 - 0.003 * b));
const RADIUS = Array.from({ length: BLOCKS }, (_, b) => 1.6 + 1.25 * b);
const escaped = (floats) => [...new Uint8Array(new Float64Array(floats).buffer)].map((x) => `\\${x.toString(16).padStart(2, '0')}`).join('');

const flock = `(module (memory (export "memory") 4 4)
  (global (export "reads_at") i32 (i32.const 0)) (global (export "writes_at") i32 (i32.const ${AT.live}))
  (global (export "out_at") i32 (i32.const ${AT.out}))
  (global $rng (mut i64) (i64.const 1))
  (data (i32.const ${AT.table}) "${escaped(TURN.flatMap((w) => [Math.cos(w), Math.sin(w)]))}")
  (data (i32.const ${AT.radii}) "${escaped(RADIUS)}")
  (func $rand (result f64)
    (global.set $rng (i64.add (i64.mul (global.get $rng) (i64.const 6364136223846793005)) (i64.const 1442695040888963407)))
    (f64.mul (f64.convert_i64_u (i64.shr_u (global.get $rng) (i64.const 11))) (f64.const 0x1p-53)))
  (func (export "init") (param $seed i64) (local $i i32) (local $p i32) (local $u f64) (local $v f64) (local $s f64) (local $r f64)
    (global.set $rng (i64.or (local.get $seed) (i64.const 1)))
    (loop $each
      (if (i32.lt_u (local.get $i) (i32.const ${PER_BLOCK})) (then
        (i32.store (i32.add (i32.const ${AT.live}) (i32.shl (local.get $i) (i32.const 2))) (i32.const 1))
        (i32.store (i32.add (i32.const ${AT.gen}) (i32.shl (local.get $i) (i32.const 2))) (i32.const 1))))
      (loop $pick
        (local.set $u (f64.sub (f64.mul (call $rand) (f64.const 2)) (f64.const 1)))
        (local.set $v (f64.sub (f64.mul (call $rand) (f64.const 2)) (f64.const 1)))
        (local.set $s (f64.add (f64.mul (local.get $u) (local.get $u)) (f64.mul (local.get $v) (local.get $v))))
        (br_if $pick (i32.or (f64.gt (local.get $s) (f64.const 1)) (f64.lt (local.get $s) (f64.const 0.01)))))
      (local.set $r (f64.div
        (f64.add (f64.load (i32.add (i32.const ${AT.radii}) (i32.shl (i32.div_u (local.get $i) (i32.const ${PER_BLOCK})) (i32.const 3))))
                 (f64.mul (f64.sub (call $rand) (f64.const 0.5)) (f64.const 0.9)))
        (f64.sqrt (local.get $s))))
      (local.set $p (i32.add (i32.const ${AT.out}) (i32.mul (local.get $i) (i32.const 24))))
      (f64.store (local.get $p) (f64.mul (local.get $u) (local.get $r)))
      (f64.store (i32.add (local.get $p) (i32.const 16)) (f64.mul (local.get $v) (local.get $r)))
      (local.set $i (i32.add (local.get $i) (i32.const 1)))
      (br_if $each (i32.lt_u (local.get $i) (i32.const ${AGENTS})))))
  (func (export "step") (param $k i64) (local $i i32) (local $p i32) (local $x f64) (local $z f64)
    (loop $each
      (local.set $p (i32.add (i32.const ${AT.out}) (i32.mul (local.get $i) (i32.const 24))))
      (local.set $x (f64.add (local.get $x) (f64.load (local.get $p))))
      (local.set $z (f64.add (local.get $z) (f64.load (i32.add (local.get $p) (i32.const 16)))))
      (local.set $i (i32.add (local.get $i) (i32.const 1)))
      (br_if $each (i32.lt_u (local.get $i) (i32.const ${AGENTS}))))
    (f64.store (i32.const ${AT.centre}) (f64.div (local.get $x) (f64.const ${AGENTS})))
    (f64.store (i32.const ${AT.centre + 8}) (f64.div (local.get $z) (f64.const ${AGENTS})))
    (f64.store (i32.const ${AT.scale}) (select (f64.const 0.84) (f64.const 1)
      (i32.wrap_i64 (i64.and (i64.div_u (local.get $k) (i64.const 60)) (i64.const 1))))))
  (func (export "block") (param $k i64) (param $b i32)
    (local $j i32) (local $p i32) (local $q i32) (local $cx f64) (local $cz f64) (local $c f64) (local $s f64) (local $t f64)
    (local $x f64) (local $z f64) (local $dx f64) (local $dz f64) (local $f f64) (local $nx f64) (local $nz f64) (local $ex f64) (local $ez f64)
    (local.set $cx (f64.load (i32.const ${AT.centre})))
    (local.set $cz (f64.load (i32.const ${AT.centre + 8})))
    (local.set $c (f64.load (i32.add (i32.const ${AT.table}) (i32.shl (local.get $b) (i32.const 4)))))
    (local.set $s (f64.load (i32.add (i32.const ${AT.table + 8}) (i32.shl (local.get $b) (i32.const 4)))))
    (local.set $t (f64.mul (f64.load (i32.add (i32.const ${AT.radii}) (i32.shl (local.get $b) (i32.const 3)))) (f64.load (i32.const ${AT.scale}))))
    (loop $each
      (local.set $p (i32.add (i32.add (i32.const ${AT.out}) (i32.mul (local.get $b) (i32.const ${STRIDE}))) (i32.mul (local.get $j) (i32.const 24))))
      (local.set $q (i32.add (i32.add (i32.const ${AT.out}) (i32.mul (i32.and (i32.add (local.get $b) (i32.const 1)) (i32.const 7)) (i32.const ${STRIDE}))) (i32.mul (local.get $j) (i32.const 24))))
      (local.set $x (f64.load (local.get $p)))
      (local.set $z (f64.load (i32.add (local.get $p) (i32.const 16))))
      (local.set $dx (f64.sub (local.get $x) (local.get $cx)))
      (local.set $dz (f64.sub (local.get $z) (local.get $cz)))
      (local.set $f (f64.add (f64.const 1) (f64.mul (f64.const 0.05) (f64.sub
        (f64.div (local.get $t) (f64.max (f64.sqrt (f64.add (f64.mul (local.get $dx) (local.get $dx)) (f64.mul (local.get $dz) (local.get $dz)))) (f64.const 0.001)))
        (f64.const 1)))))
      (local.set $nx (f64.mul (local.get $f) (f64.sub (f64.mul (local.get $c) (local.get $dx)) (f64.mul (local.get $s) (local.get $dz)))))
      (local.set $nz (f64.mul (local.get $f) (f64.add (f64.mul (local.get $s) (local.get $dx)) (f64.mul (local.get $c) (local.get $dz)))))
      (local.set $ex (f64.sub (local.get $x) (f64.load (local.get $q))))
      (local.set $ez (f64.sub (local.get $z) (f64.load (i32.add (local.get $q) (i32.const 16)))))
      (if (f64.lt (f64.add (f64.mul (local.get $ex) (local.get $ex)) (f64.mul (local.get $ez) (local.get $ez))) (f64.const 1)) (then
        (local.set $nx (f64.add (local.get $nx) (f64.mul (f64.const 0.04) (local.get $ex))))
        (local.set $nz (f64.add (local.get $nz) (f64.mul (f64.const 0.04) (local.get $ez))))))
      (f64.store (local.get $p) (f64.add (local.get $cx) (local.get $nx)))
      (f64.store (i32.add (local.get $p) (i32.const 16)) (f64.add (local.get $cz) (local.get $nz)))
      (local.set $j (i32.add (local.get $j) (i32.const 1)))
      (br_if $each (i32.lt_u (local.get $j) (i32.const ${PER_BLOCK})))))
  (func (export "join") (param $k i64) (local $i i32) (local $p i32) (local $sum f64) (local $dx f64) (local $dz f64)
    (loop $each
      (local.set $p (i32.add (i32.const ${AT.out}) (i32.mul (local.get $i) (i32.const 24))))
      (local.set $dx (f64.sub (f64.load (local.get $p)) (f64.load (i32.const ${AT.centre}))))
      (local.set $dz (f64.sub (f64.load (i32.add (local.get $p) (i32.const 16))) (f64.load (i32.const ${AT.centre + 8}))))
      (local.set $sum (f64.add (local.get $sum) (f64.sqrt (f64.add (f64.mul (local.get $dx) (local.get $dx)) (f64.mul (local.get $dz) (local.get $dz))))))
      (local.set $i (i32.add (local.get $i) (i32.const 1)))
      (br_if $each (i32.lt_u (local.get $i) (i32.const ${AGENTS}))))
    (f64.store (i32.const ${AT.spread}) (f64.div (local.get $sum) (f64.const ${AGENTS})))))`;

function assembled(name, text) {
  const target = join(root, 'target', 'bench-212-wat');
  const outside = mkdtempSync(join(tmpdir(), 'deep-212-wat-'));
  cpSync(join(root, 'tests', 'acceptance', '544', 'wat'), outside, { recursive: true });
  const built = spawnSync('cargo', ['build', '--release', '--manifest-path', join(outside, 'Cargo.toml')], { cwd: outside, env: { ...process.env, CARGO_TARGET_DIR: target }, stdio: ['ignore', 'ignore', 'inherit'] });
  rmSync(outside, { recursive: true, force: true });
  if (built.status !== 0) throw Error(`#544's assembler didn't build (exit ${built.status})`);
  const file = join(dir, `${name}.wat`);
  writeFileSync(file, text);
  const run = spawnSync(join(target, 'release', 'acceptance-544-wat'), [dir, file], { encoding: 'utf8' });
  if (run.status !== 0) throw Error(`the assembler refused ${name}: ${run.stderr}`);
  const bytes = readFileSync(join(dir, `${name}.wasm`));
  const hash = sha256(bytes);
  mkdirSync(join(ev, hash.slice(0, 2)), { recursive: true });
  writeFileSync(join(ev, hash.slice(0, 2), hash.slice(2)), bytes);
  return { bytes, hash };
}
const program = assembled('flock', flock);

const WRITES = { live: { type: 'bool', count: PER_BLOCK }, gen: { type: 'i32', count: PER_BLOCK },
  ...Object.fromEntries(Array.from({ length: BLOCKS }, (_, b) => [`p${b}`, { type: 'vec3', count: PER_BLOCK }])), spread: { type: 'f64' } };
const PARAMS = { program: program.hash, step_rate: 60, budget: { fuel: 3_000_000 }, writes: WRITES,
  parallel: { blocks: BLOCKS, out: [{ at: 'out_at', stride: STRIDE }], scratch: [], fuel: 500_000 } };
const COLOURS = [[0.1, 0.7, 0.75], [1, 0.25, 0.15], [0.95, 0.75, 0.1], [0.3, 0.45, 0.95], [0.35, 0.75, 0.3], [0.8, 0.35, 0.8], [0.95, 0.5, 0.1], [0.25, 0.25, 0.3]];
const col = (array, as) => ({ array, as });
const items = {
  cam: { kind: 'camera@1', params: { projection: 'perspective', position: [0, 30, 19], target: [0, 0, 0.6], fov: 45, near: 0.1, far: 200 } },
  sky: { kind: 'sky@1', params: { top: [0.75, 0.82, 0.92, 1], low: [0.95, 0.95, 0.97, 1], ambient_top: [0.45, 0.47, 0.52], ambient_low: [0.3, 0.3, 0.3] } },
  sun: { kind: 'light.sun@1', params: { illuminance: 3, color: [1, 1, 1], shadow: false }, at: { rot: [-55, -60, 0] } },
  flock: { kind: 'logic@1', params: PARAMS },
};
for (let b = 0; b < BLOCKS; b++) {
  items[`paint${b}`] = { kind: 'material@1', params: { base_color: [...COLOURS[b], 1], unlit: true, roughness: 0.8 } };
  items[`dot${b}`] = { kind: 'mark.sphere@1', params: { size: [0.2, 0.2, 0.2] }, material: `paint${b}`, visible: false };
  items[`ring${b}`] = { kind: 'instance@1', params: { of: [`dot${b}`], live: col('flock.live', 'bool'), gen: col('flock.gen', 'u32'), pos: col(`flock.p${b}`, 'f32') } };
}
let order = 0;
const document = { format: 1, profile: 'film', title: 'Step blocks', description: 'Issue #212: a logic item whose step splits into 8 blocks of 1,000 agents each, drawn by 8 instancers, one colour a block.',
  size: [1280, 720], camera: 'cam', seed: SEED, transport: { span: `${SPAN}s`, frame_rate: [60, 1] }, requires: { modules: { scene3d: '^1', logic: '^1' } },
  items: Object.fromEntries(Object.entries(items).map(([id, i]) => [id, { id, name: id, order: `a${String(order++).padStart(3, '0')}`, ...i }])),
  assets: { flock_program: { sha256: program.hash, license: LICENSE } } };
writeFileSync(join(dir, 'flock.json'), JSON.stringify(document, null, 1));

const DOC = '01JB212F1LM00000000000000A';
function shown(bin, calls) {
  const scenario = { evidence: ev, sessions: { 'sess-212': { thread: 'thread-212', name: '#212 film', process: { pid: 4100, start: 1000 } } },
    processes: [{ pid: 1, ppid: 0, start: 0 }, { pid: 3001, ppid: 1, start: 110 }, { pid: 4100, ppid: 3001, start: 1000 }],
    panels: { main: { rect: [0, 0, 1280, 720] } }, docs: { [DOC]: { panel: 'main' } }, calls };
  const r = spawnSync(bin, ['run'], { input: `${JSON.stringify(scenario)}\n`, encoding: 'utf8', maxBuffer: 1 << 30 });
  if (r.stderr) console.error(r.stderr.slice(-1500));
  return JSON.parse((r.stdout ?? '').trim().split('\n')[0] || '{}');
}
const present = { call: 'deep_show', session: 'sess-212', doc: DOC, document, include: ['issues'] };
const film = shown(show, [present, { call: 'export', doc: DOC, out: join(dir, 'flock.mov'), video: { codec: 'h264' } }, { call: 'logic', doc: DOC, steps: STEPS }]);
const [presented, exported, ran] = film.replies ?? [];
console.log(JSON.stringify({ ok: film.ok, code: film.code, what: film.what, presented: presented?.outcome, issues: (presented?.issues ?? []).slice(0, 6), export: exported?.outcome ?? exported, frames: exported?.receipt?.frames }).slice(0, 3000));

function seedOfStepZero() {
  const le = Buffer.alloc(8);
  le.writeBigInt64LE(BigInt(SEED));
  const digest = createHash('sha256').update(Buffer.concat([le, Buffer.from('flock'), Buffer.from([0]), Buffer.alloc(8)])).digest();
  return BigInt.asIntN(64, digest.readBigUInt64BE(0));
}
function blockByBlockInNode() {
  const exports = new WebAssembly.Instance(new WebAssembly.Module(Uint8Array.from(program.bytes)), {}).exports;
  const memory = () => new Uint8Array(exports.memory.buffer);
  exports.init(seedOfStepZero());
  const out = [];
  for (let k = 0; k < STEPS; k++) {
    exports.step(BigInt(k));
    const left = memory().slice();
    const slices = [];
    for (let b = 0; b < BLOCKS; b++) {
      memory().set(left);
      exports.block(BigInt(k), b);
      slices.push(memory().slice(AT.out + b * STRIDE, AT.out + (b + 1) * STRIDE));
    }
    memory().set(left);
    slices.forEach((bytes, b) => memory().set(bytes, AT.out + b * STRIDE));
    exports.join(BigInt(k));
    out.push({ positions: new Float64Array(memory().slice(AT.out, AT.out + BLOCKS * STRIDE).buffer), spread: new Float64Array(memory().slice(AT.spread, AT.spread + 8).buffer)[0] });
  }
  return out;
}

const checks = { document: { agents: AGENTS, blocks: BLOCKS, steps: STEPS, program: program.hash } };
if (ran?.steps) {
  const model = blockByBlockInNode();
  let compared = 0, differing = 0, spreads = 0;
  ran.steps.forEach((step, k) => {
    for (let b = 0; b < BLOCKS; b++) {
      step.arrays[`flock.p${b}`].forEach((p, j) => p.forEach((value, axis) => { compared++; if (!Object.is(value, model[k].positions[(b * PER_BLOCK + j) * 3 + axis])) differing++; }));
    }
    if (!Object.is(step.arrays['flock.spread'][0], model[k].spread)) spreads++;
  });
  checks.film = { presented: presented?.outcome, export: exported?.outcome, frames: exported?.receipt?.frames, steps: ran.steps.length, traps: ran.traps,
    elements_compared: compared, elements_differing: differing, spreads_differing: spreads,
    spread_first: ran.steps[0].arrays['flock.spread'][0], spread_last: ran.steps.at(-1).arrays['flock.spread'][0] };
}
if (logic) {
  const piece = { seed: SEED, class: 'showpiece', assets: { [program.hash]: program.bytes.toString('base64') }, items: { flock: { kind: 'logic@1', params: { ...PARAMS, checkpoint: { every: 30 } } } } };
  const bake = (host) => ({ call: 'bake', piece, track: [], steps: STEPS, arrays: [], ...host });
  const hosts = { one_instance: [{ threads: 1 }, { threads: 1, block_order: 'descending' }, { threads: 1, block_order: { shuffle: 212 } }],
    copy_on_write: [{ threads: 1 }, { threads: 4 }, { threads: 4, block_order: 'descending' }, { threads: 4, block_order: { shuffle: 212 } }] };
  const runs = [];
  for (const [verdict, list] of Object.entries(hosts)) {
    const r = spawnSync(logic, ['--verdict', verdict], { input: `${list.map((h) => JSON.stringify(bake(h))).join('\n')}\n`, encoding: 'utf8', maxBuffer: 1 << 30 });
    (r.stdout ?? '').split('\n').filter(Boolean).map((l) => JSON.parse(l)).forEach((reply, i) => runs.push({ verdict, host: list[i], reply }));
  }
  const hashes = (reply) => JSON.stringify([reply.steps?.map((s) => s.items.flock.hash), reply.checkpoints?.flock?.map((c) => c.deep_hash)]);
  const first = runs[0].reply;
  const rows = first.steps.map((s) => s.items.flock);
  const threads = 4;
  const path = (row) => row.fuel - row.blocks.reduce((a, n) => a + n, 0) + Math.max(...Array.from({ length: threads }, (_, t) => row.blocks.filter((_, b) => b % threads === t).reduce((a, n) => a + n, 0)));
  checks.forms = { runs: runs.map((r) => ({ verdict: r.verdict, ...r.host, ok: r.reply.ok === true, traps: r.reply.traps?.length, same_bits: hashes(r.reply) === hashes(first) })),
    step_hashes_each: first.steps.length, deep_hashes_each: first.checkpoints.flock.length,
    fuel_a_step_most: Math.max(...rows.map((r) => r.fuel)), block_fuel_most: Math.max(...rows.flatMap((r) => r.blocks)), critical_path_4_threads_most: Math.max(...rows.map(path)) };
}
if (baseShow) {
  const before = shown(baseShow, [present]);
  const reply = before.replies?.[0] ?? before;
  checks.before = { outcome: reply.outcome ?? reply.code, issues: (reply.issues ?? []).slice(0, 3).map((i) => ({ code: i.code, path: i.path, what: i.what ?? i.message })) };
}
writeFileSync(join(dir, 'checks.json'), `${JSON.stringify(checks, null, 1)}\n`);
console.log(JSON.stringify(checks, null, 1).slice(0, 4000));
