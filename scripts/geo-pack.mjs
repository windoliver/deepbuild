import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const assembler = process.argv[2];
if (!assembler) throw Error('usage: node scripts/geo-pack.mjs <assembler>');
const REPO = join(dirname(fileURLToPath(import.meta.url)), '..');
const OUT = join(REPO, 'packs', 'geo-1.0.0');
const WORK = join(REPO, 'target', 'geo-pack');
mkdirSync(WORK, { recursive: true });

const read = (path) => readFileSync(join(REPO, path), 'utf8');
const channel = /channel\s*=\s*"([^"]+)"/.exec(read('rust-toolchain.toml'))[1];
const libm = /name = "libm"\nversion = "([^"]+)"/.exec(read('Cargo.lock'))[1];

const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex');
const assets = [];
function put(path, bytes) {
  mkdirSync(dirname(join(OUT, path)), { recursive: true });
  writeFileSync(join(OUT, path), bytes);
  const sha = sha256(bytes);
  assets.push({ path, sha256: sha, size: bytes.length });
  return sha;
}
function run(command, args, what) {
  const done = spawnSync(command, args, { encoding: 'utf8', env: { ...process.env, RUSTUP_TOOLCHAIN: channel } });
  if (done.status !== 0) throw Error(`${what}: ${done.stderr || done.error}`);
}

function pinnedMath() {
  const registry = join(process.env.CARGO_HOME ?? join(homedir(), '.cargo'), 'registry', 'src');
  const at = readdirSync(registry).map((index) => join(registry, index, `libm-${libm}`, 'src', 'math')).find(existsSync);
  if (!at) throw Error(`libm ${libm}, which Cargo.lock pins, isn't in the cargo registry: run cargo fetch`);
  return at;
}

mkdirSync(join(WORK, 'libm'), { recursive: true });
for (const name of ['asin', 'atan', 'atan2', 'cos', 'k_cos', 'k_sin', 'sin']) cpSync(join(pinnedMath(), `${name}.rs`), join(WORK, 'libm', `${name}.rs`));
const pinned = readFileSync(join(pinnedMath(), 'rem_pio2.rs'), 'utf8');
const stackless = pinned
  .replace('use super::rem_pio2_large;\n', '')
  .replace(/^ *\/\* set z = scalbn[^]*?^}$/m, '    (0, f64::NAN, f64::NAN)\n}')
  .replace(/^( *)((?:pub\(crate\) )?fn (?:rem_pio2|medium)\()/gm, '$1#[inline(always)]\n$1$2');
if (stackless.includes('= rem_pio2_large(') || !stackless.includes('(0, f64::NAN, f64::NAN)')) throw Error(`libm ${libm}'s rem_pio2 isn't the one this script cuts`);
writeFileSync(join(WORK, 'libm', 'rem_pio2.rs'), stackless);
cpSync(join(OUT, 'src', 'sphere.rs'), join(WORK, 'sphere.rs'));
run('rustc', [
  '--target', 'wasm32-unknown-unknown', '--crate-type=lib', '--crate-name', 'sphere', '--edition', '2021', '--emit=obj',
  '-C', 'opt-level=3', '-C', 'panic=abort', '-C', 'target-cpu=mvp', '-C', 'debuginfo=0', '-C', 'codegen-units=1',
  '-C', 'target-feature=+bulk-memory,+sign-ext,+nontrapping-fptoint', '--remap-path-prefix', `${WORK}=sphere`,
  '-o', join(WORK, 'sphere.o'), join(WORK, 'sphere.rs'),
], 'the sphere library does not build');
const library = readFileSync(join(WORK, 'sphere.o'));
const imports = WebAssembly.Module.imports(new WebAssembly.Module(library));
if (JSON.stringify(imports) !== JSON.stringify([{ module: 'env', name: '__linear_memory', kind: 'memory' }])) {
  throw Error(`the sphere library imports ${JSON.stringify(imports)}: a library imports only the caller's memory`);
}
const asset = put('objects/sphere.wasm', library);

const REF = 'geo.sphere@1.0.0';
const WRITES_AT = 4096;
const RADIUS_KM = 6371.0088;
const DISTANCES = [
  [[0, 0, 90, 0], (Math.PI / 2) * RADIUS_KM],
  [[0, 0, 180, 0], Math.PI * RADIUS_KM],
  [[30, 10, 30, 11], (Math.PI / 180) * RADIUS_KM],
  [[12.5, -40, 12.5, -40], 0],
];
const BEARINGS = [[[0, 0, 0, 10], 0], [[0, 0, 10, 0], 90], [[0, 0, 0, -10], 180], [[0, 0, -10, 0], 270]];
const WITHIN = 1e-9;
const given = (place) => place.map((v) => `(f64.const ${v})`).join(' ');
const holds = (name, rows, at) => rows.map(([place, want], i) => `    (f64.store (i32.const ${at + 8 * i}) (f64.convert_i32_u (f64.le (f64.abs (f64.sub (call $${name} ${given(place)}) (f64.const ${want}))) (f64.const ${WITHIN}))))`).join('\n');
const text = `(module
  (import "env" "__linear_memory" (memory 1 1))
  (import "lib:geo.sphere" "geo_km" (func $km (param f64 f64 f64 f64) (result f64)))
  (import "lib:geo.sphere" "geo_bearing" (func $bearing (param f64 f64 f64 f64) (result f64)))
  (global (export "reads_at") i32 (i32.const 0))
  (global (export "writes_at") i32 (i32.const ${WRITES_AT}))
  (func (export "init") (param $seed i64))
  (func (export "step") (param $k i64)
${holds('bearing', BEARINGS, WRITES_AT)}
${holds('km', DISTANCES, WRITES_AT + 8 * BEARINGS.length)})
  (data (i32.const 8192) "\\00"))
`;
writeFileSync(join(OUT, 'src', 'measured.wat'), text);
run(assembler, [WORK, '--program', join(OUT, 'src', 'measured.wat')], 'the fixture program does not assemble');
const program = put('objects/measured.wasm', readFileSync(join(WORK, 'measured.wasm')));
const doubles = (rows) => ({ type: 'f64', count: rows.length });
const fixture = put('fixtures/measured.json', Buffer.from(`${JSON.stringify({
  name: 'measured',
  item: {
    kind: 'logic@1',
    params: { program, step_rate: 1, writes: { bearing: doubles(BEARINGS), km: doubles(DISTANCES) }, links: [{ name: REF, asset }] },
  },
  track: [], steps: 1,
  expect: { arrays: { 0: { bearing: BEARINGS.map(() => 1), km: DISTANCES.map(() => 1) } } },
  answer: 'Each row is 1 where the library is within 1e-9 of its closed form, in km or degrees. On a sphere of radius 6,371.0088 km a quarter of the equator is π/2 radii, half of it π radii, one degree of a meridian π/180 radii, and a place is 0 km from itself. Seen from (0°, 0°), a place due north bears 0°, east 90°, south 180° and west 270°.',
}, null, 2)}\n`));

writeFileSync(join(OUT, 'pack.json'), `${JSON.stringify({
  name: 'geo', version: '1.0.0', license: 'Apache-2.0',
  description: `geo.sphere@1.0.0 (#898): geo_km(lon1, lat1, lon2, lat2), the great-circle distance in km on a sphere of radius 6,371.0088 km, and geo_bearing, its first bearing in degrees clockwise from north. Each computes the closed function of the same name operation for operation over the sin, cos, asin and atan2 of libm ${libm}, the math the expressions are evaluated with, so the two give the same bits for any place; an angle past 90 million degrees gives no number. Written by scripts/geo-pack.mjs from src/sphere.rs; libm is used under the MIT license, its trigonometry from FreeBSD\'s msun.`,
  requires: { core: '>=0.0.0', modules: { logic: '>=0.0.0', sandbox: '>=0.0.0' } },
  interfaces: {},
  libs: { [REF]: { asset, exports: ['geo_km', 'geo_bearing'], fixtures: [fixture] } },
  assets,
}, null, 2)}\n`);
console.log(`wrote ${OUT}: ${assets.length} assets, the library ${library.length} bytes`);
