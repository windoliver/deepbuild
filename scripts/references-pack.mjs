import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const assembler = process.argv[2];
if (!assembler) throw Error('usage: node scripts/references-pack.mjs <assembler>');
const REPO = join(dirname(fileURLToPath(import.meta.url)), '..');
const OUT = join(REPO, 'packs', 'references-1.0.0');
const INTERFACES = join(REPO, 'packs', 'interfaces-1.0.0');
const LIBRARIES = ['physics2d_ref', 'physics2d2_ref', 'fsm_ref', 'mlp_ref'];
for (const folder of ['objects', 'fixtures', 'data']) rmSync(join(OUT, folder), { recursive: true, force: true });
for (const file of readdirSync(join(OUT, 'src'))) if (!LIBRARIES.includes(file.replace(/\.wat$/, ''))) rmSync(join(OUT, 'src', file));

const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex');
const assets = [];
function put(path, bytes) {
  mkdirSync(dirname(join(OUT, path)), { recursive: true });
  writeFileSync(join(OUT, path), bytes);
  const sha = sha256(bytes);
  assets.push({ path, sha256: sha, size: bytes.length });
  return sha;
}
function assembled(file, form) {
  const dir = mkdtempSync(join(tmpdir(), 'references-pack-'));
  try {
    const run = spawnSync(assembler, [dir, `--${form}`, file], { encoding: 'utf8' });
    if (run.status !== 0) throw Error(`${file} doesn't assemble: ${run.stderr}`);
    return readFileSync(join(dir, file.replace(/^.*\//, '').replace(/\.wat$/, '.wasm')));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}
const library = (name) => put(`objects/${name}.wasm`, assembled(join(OUT, 'src', `${name}.wat`), 'library'));
function program(name, text) {
  const file = join(OUT, 'src', `${name}.wat`);
  writeFileSync(file, text.trimStart());
  return put(`objects/${name}.wasm`, assembled(file, 'program'));
}
const fixture = (name, body) => put(`fixtures/${name}.json`, Buffer.from(`${JSON.stringify({ name, ...body }, null, 2)}\n`));
const PHYSICS2D_2 = join(REPO, 'packs', 'physics2d-2.0.0');
const exportsOf = (name) => JSON.parse(readFileSync(join(name === 'physics2d.lib@2' ? PHYSICS2D_2 : INTERFACES, 'pack.json'), 'utf8')).interfaces[name].exports;
const signature = (e) => `${e.params.length ? `(param ${e.params.join(' ')})` : ''}${e.results.length ? ` (result ${e.results.join(' ')})` : ''}`;
const imports = (library_, interface_) => exportsOf(interface_).map((e) => `  (import "lib:${library_}" "${e.name}" (func $${e.name.replace('.', '_')} ${signature(e)}))`).join('\n');
const linked = (name, asset) => [{ name: `${name}@1.0.0`, asset }];

const physics = library('physics2d_ref');
const rest = program('rest_own', `
(module
  (import "env" "__linear_memory" (memory 1 1))
${imports('physics2d_ref', 'physics2d.lib@1')}
  (global (export "reads_at") i32 (i32.const 0))
  (global (export "writes_at") i32 (i32.const 4096))
  (func (export "init") (param $seed i64)
    (call $world (i32.const 16384) (f64.const 9.81) (i32.const 4) (f64.const 0.8))
    (drop (call $body (i32.const 16384) (f64.const 2) (f64.const 0.5) (f64.const 0.5) (f64.const 0.5)
      (f64.const 0) (f64.const 0) (f64.const 0.2))))
  (func (export "step") (param $k i64)
    (call $step (i32.const 16384) (f64.div (f64.const 1) (f64.const 120)))
    (f64.store (i32.const 4096) (call $x (i32.const 16384) (i32.const 0)))
    (f64.store (i32.const 4104) (call $y (i32.const 16384) (i32.const 0))))
  (data (i32.const 8192) "\\00"))
`);
const restFixture = fixture('rest_own', {
  item: { kind: 'logic@1', params: { program: rest, step_rate: 120, writes: { at: { type: 'f64', count: 2 } }, links: linked('physics2d_ref', physics) } },
  track: [], steps: 120,
  expect: { arrays: { 0: { at: [2, 0.5] }, 119: { at: [2, 0.5] } }, tolerance: 'exact' },
  answer: 'physics2d.lib@1\'s rule on a box at rest on the ground, importing physics2d_ref by its own name: the ground takes the downward speed gravity gives it in each substep and friction has no sideways speed to take, so its centre stays at (2, 0.5) exactly.',
});

const physics2 = library('physics2d2_ref');
const rest2 = program('rest2_own', `
(module
  (import "env" "__linear_memory" (memory 1 1))
${imports('physics2d2_ref', 'physics2d.lib@2')}
  (global (export "reads_at") i32 (i32.const 0))
  (global (export "writes_at") i32 (i32.const 4096))
  (func (export "init") (param $seed i64)
    (call $world (i32.const 16384) (f64.const 9.81) (i32.const 4) (f64.const 0.8))
    (drop (call $body (i32.const 16384) (f64.const 2) (f64.const 0.5) (f64.const 0.5) (f64.const 0.5)
      (f64.const 0) (f64.const 0) (f64.const 0.2))))
  (func (export "step") (param $k i64)
    (call $step (i32.const 16384) (f64.div (f64.const 1) (f64.const 120)))
    (f64.store (i32.const 4096) (call $x (i32.const 16384) (i32.const 0)))
    (f64.store (i32.const 4104) (call $y (i32.const 16384) (i32.const 0))))
  (data (i32.const 8192) "\\00"))
`);
const rest2Fixture = fixture('rest2_own', {
  item: { kind: 'logic@1', params: { program: rest2, step_rate: 120, writes: { at: { type: 'f64', count: 2 } }, links: linked('physics2d2_ref', physics2) } },
  track: [], steps: 120,
  expect: { arrays: { 0: { at: [2, 0.5] }, 119: { at: [2, 0.5] } }, tolerance: 'exact' },
  answer: 'physics2d.lib@2\'s rule, as physics2d.lib@1\'s, on a box at rest on the ground, importing physics2d2_ref by its own name: the ground takes the downward speed gravity gives it in each substep, so its centre stays at (2, 0.5) exactly.',
});

const machine = library('fsm_ref');
const i32s = (values) => values.map((value) => { const b = Buffer.alloc(4); b.writeInt32LE(value); return [...b].map((byte) => `\\${byte.toString(16).padStart(2, '0')}`).join(''); }).join('');
const lampTable = [2, 1, 1, -1, 0, 0, 20, 0];
const lamp = program('lamp_own', `
(module
  (import "env" "__linear_memory" (memory 1 1))
${imports('fsm_ref', 'fsm@1')}
  (global (export "reads_at") i32 (i32.const 0))
  (global (export "writes_at") i32 (i32.const 4096))
  (func (export "init") (param $seed i64)
    (call $start (i32.const 16384) (i32.const 8192) (i32.const 0) (i64.const 0)))
  (func (export "step") (param $k i64)
    (i32.store (i32.const 4096) (call $step (i32.const 16384) (i32.const 8192) (local.get $k)
      (select (i32.const 0) (i32.const -1) (i64.eq (local.get $k) (i64.const 5))))))
  (data (i32.const 8192) "${i32s(lampTable)}"))
`);
const lampStates = Array.from({ length: 40 }, (_, k) => (k >= 5 && k < 25 ? 1 : 0));
const lampFixture = fixture('lamp_own', {
  item: { kind: 'logic@1', params: { program: lamp, writes: { state: { type: 'i32' } }, links: linked('fsm_ref', machine) } },
  track: [], steps: 40,
  expect: { arrays: Object.fromEntries(lampStates.map((state, k) => [k, { state: [state] }])), tolerance: 'exact' },
  answer: 'fsm@1\'s rule on a lamp, importing fsm_ref by its own name: off at step 0; the press at step 5 turns it on, entered at step 5; its 20-step timer is due at 5 + 20, so it is on from step 5 to 24 and off from step 25.',
});

const network = library('mlp_ref');
const table = JSON.parse(readFileSync(join(INTERFACES, 'fixtures', '4-8-2.json'), 'utf8'));
const netAsset = put('data/net-4-8-2.bin', readFileSync(join(INTERFACES, 'data', 'net-4-8-2.bin')));
const inputAsset = put('data/input-4.bin', readFileSync(join(INTERFACES, 'data', 'input-4.bin')));
const forward = program('forward_own', `
(module
  (import "env" "__linear_memory" (memory 1 1))
${imports('mlp_ref', 'nn.mlp@1')}
  (global (export "reads_at") i32 (i32.const 0))
  (global (export "writes_at") i32 (i32.const 4096))
  (global (export "assets_at") i32 (i32.const 32768))
  (func (export "init") (param $seed i64))
  (func (export "step") (param $k i64)
    (call $forward (i32.const 32772) (i32.add (i32.const 32776) (i32.load (i32.const 32768))) (i32.const 16384) (i32.const 20480))
    (f64.store (i32.const 4096) (f64.promote_f32 (f32.load (i32.const 16384))))
    (f64.store (i32.const 4104) (f64.promote_f32 (f32.load (i32.const 16388)))))
  (data (i32.const 8192) "\\00"))
`);
const forwardFixture = fixture('forward_own', {
  item: { kind: 'logic@1', params: { program: forward, writes: { out: { type: 'f64', count: 2 } }, assets: [netAsset, inputAsset], links: linked('mlp_ref', network) } },
  track: [], steps: 1,
  expect: { arrays: { 0: { out: table.expect.arrays[0].out } }, tolerance: 'exact' },
  answer: 'nn.mlp@1\'s table for its 4-8-2 network and input, worked by hand in binary32 in scripts/interfaces-pack.mjs, importing mlp_ref by its own name.',
});

const entry = (asset, interface_, own) => ({ asset, exports: exportsOf(interface_).map((e) => e.name), fixtures: [own], implements: [interface_] });
const manifest = {
  name: 'references', version: '1.0.0', license: 'Apache-2.0',
  description: 'Reference libraries (#945) for the first-party interfaces physics2d.lib@1, physics2d.lib@2, fsm@1 and nn.mlp@1: physics2d_ref, physics2d2_ref, fsm_ref and mlp_ref, each WebAssembly text in src/ that follows its interface\'s rule, with a fixture of its own. Written by scripts/references-pack.mjs.',
  requires: { core: '>=0.0.0', modules: { logic: '>=0.0.0', sandbox: '>=0.0.0' } },
  interfaces: {},
  libs: {
    'physics2d_ref@1.0.0': entry(physics, 'physics2d.lib@1', restFixture),
    'physics2d2_ref@1.0.0': entry(physics2, 'physics2d.lib@2', rest2Fixture),
    'fsm_ref@1.0.0': entry(machine, 'fsm@1', lampFixture),
    'mlp_ref@1.0.0': entry(network, 'nn.mlp@1', forwardFixture),
  },
  assets,
};
writeFileSync(join(OUT, 'pack.json'), `${JSON.stringify(manifest, null, 2)}\n`);
console.log(`wrote ${OUT}: ${assets.length} assets`);
