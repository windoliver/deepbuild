// The physics build's preflight (issue #2010; canvas primitives, World and backend: Rapier pinned at 0.36.1 with
// enhanced-determinism and serde-serialize, never simd8 or parallel, built "for the target's baseline features, never
// target-cpu=native or +fma", and it "can never build with fast math or features that change results"). It judges the
// build `cargo build --locked -p deep-physics-rapier --bin deep-physics <cargo arguments>` would make on this checkout
// and machine, without building it: the features cargo resolves for it, and every rustflags the environment or cargo's
// merged configuration gives its rustc runs. #2434: and the math functions the host's built binary imports.
//
// Usage: node scripts/physics-build.mjs [--undefined <file>] [--allow <file>] [<cargo argument> …]   (as
//        `--features rapier3d/simd8` or `--config 'build.rustflags=["-C", "target-cpu=native"]'`)
// Prints `PASS physics-build: …` and exits 0, or a `FAIL <flag or function>: <why>` line for each refused and exits 1.
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
// #2098: rapier2d, a 2D world's backend, is held to the same pin, feature and refusals as rapier3d.
const PINS = { rapier3d: '0.36.1', parry3d: '0.31.1', rapier2d: '0.36.1', parry2d: '0.31.1' };
const REQUIRED = { rapier3d: ['enhanced-determinism'], rapier2d: ['enhanced-determinism'] };
// Features that change results or the cross-platform promise, by crate.
const REFUSED = {
  rapier3d: ['simd8', 'parallel', 'block-solver', 'fem', 'unsync-callbacks'],
  parry3d: ['simd8', 'parallel'],
  rapier2d: ['simd8', 'parallel', 'block-solver', 'fem', 'unsync-callbacks'],
  parry2d: ['simd8', 'parallel'],
  glam: ['fast-math'],
};
const FLAGS = [
  ['target-cpu=native', /target-cpu\s*=\s*native\b/],
  ['+fma', /target-feature\s*=\s*\S*\+fma\b/],
];

const NEVER_IMPORTED = ['acos', 'asin', 'atan', 'atan2', 'cos', 'sin', 'tan', 'exp', 'exp2', 'expm1', 'log', 'log10', 'log1p', 'log2', 'pow'];
const IMPORTED_BY_ROW = ['acosh', 'asinh', 'atanh', 'cosh', 'sinh', 'tanh', 'cbrt', 'hypot', 'remainder', 'remquo', 'erf', 'erfc', 'lgamma', 'tgamma'];
const FLOAT_REMAINDER = 'float-remainder';
const FLOAT_REMAINDER_IN_C = ['f', 'mod'].join('');
const NAMED_APART = { __sincos_stret: ['cos', 'sin'], __sincosf_stret: ['cosf', 'sinf'], sincos: ['cos', 'sin'], sincosf: ['cosf', 'sinf'], [FLOAT_REMAINDER_IN_C]: [FLOAT_REMAINDER] };
const bothWidths = (names) => names.flatMap((name) => [name, `${name}f`]);

const args = process.argv.slice(2);
const valueOf = (flag) => (args.includes(flag) ? args.splice(args.indexOf(flag), 2)[1] ?? '' : null);
const [undefinedFile, allowFile] = [valueOf('--undefined'), valueOf('--allow')];
// `--config` is cargo's own and reaches `cargo config get` too; every argument reaches `cargo tree`.
const configArgs = args.flatMap((a, i) => (a === '--config' ? ['--config', args[i + 1]] : a.startsWith('--config=') ? [a] : []));
const fails = [];
const fail = (flag, why) => fails.push(`FAIL ${flag}: ${why}`);
const cargo = (cargoArgs, env = {}) => spawnSync('cargo', cargoArgs, { cwd: root, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024, env: { ...process.env, ...env } });

const tree = cargo(['tree', '--locked', '-p', 'deep-physics-rapier', '-e', 'normal', '--prefix', 'none', '-f', '{p}|{f}', ...args]);
if (tree.error || tree.status !== 0) {
  console.log(`FAIL cargo: cargo tree can't resolve the physics build: ${(tree.error?.message ?? tree.stderr).trim().split('\n').slice(-3).join(' ')}`);
  process.exit(1);
}
const resolved = new Map();
for (const line of tree.stdout.split('\n')) {
  const m = /^(\S+) v(\S+)[^|]*\|(\S*)/.exec(line.trim());
  if (m) resolved.set(`${m[1]}@${m[2]}`, { name: m[1], version: m[2], features: m[3] ? m[3].split(',') : [] });
}
const of = (name) => [...resolved.values()].filter((p) => p.name === name);
for (const [name, version] of Object.entries(PINS)) {
  const got = of(name).map((p) => p.version);
  if (got.length !== 1 || got[0] !== version) fail(name, `deep-physics-rapier resolves ${name} ${got.join(', ') || 'nowhere'}; the build pins ${version}`);
}
for (const [name, features] of Object.entries(REQUIRED)) {
  for (const p of of(name)) for (const f of features) if (!p.features.includes(f)) fail(f, `${name} ${p.version} resolves without ${f}, so its results aren't the pinned build's`);
}
for (const [name, features] of Object.entries(REFUSED)) {
  for (const p of of(name)) for (const f of features) if (p.features.includes(f)) fail(f, `${name} ${p.version} resolves ${f}, a feature that changes the physics build's results`);
}

// The rustflags each source would give the build's rustc: the environment's, then cargo's merged configuration's.
const flags = [];
for (const [k, v] of Object.entries(process.env)) {
  if (k === 'CARGO_ENCODED_RUSTFLAGS' && v) flags.push([k, v.split('\x1f').join(' ')]);
  else if (/^(RUSTFLAGS|CARGO_BUILD_RUSTFLAGS|CARGO_TARGET_\w+_RUSTFLAGS)$/.test(k) && v) flags.push([k, v]);
}
const conf = cargo([...configArgs, '-Zunstable-options', 'config', 'get', '--format', 'json'], { RUSTC_BOOTSTRAP: '1' });
if (conf.error || conf.status !== 0) {
  console.log(`FAIL cargo: cargo config get can't read the build's configuration: ${(conf.error?.message ?? conf.stderr).trim().split('\n').slice(-3).join(' ')}`);
  process.exit(1);
}
const walk = (v, path) => {
  if (path.endsWith('.rustflags') || path === 'rustflags') flags.push([path, Array.isArray(v) ? v.join(' ') : String(v)]);
  else if (v && typeof v === 'object' && !Array.isArray(v)) for (const [k, x] of Object.entries(v)) walk(x, path ? `${path}.${k}` : k);
};
walk(JSON.parse(conf.stdout.trim() || '{}'), '');
for (const [source, value] of flags) for (const [flag, re] of FLAGS) if (re.test(value)) fail(flag, `${source} gives the physics build's rustc ${value}; it builds for the target's baseline features`);

const binary = join(process.env.CARGO_TARGET_DIR ? resolve(root, process.env.CARGO_TARGET_DIR) : join(root, 'target'), 'debug', process.platform === 'win32' ? 'deep-physics.exe' : 'deep-physics');
const named = (file) => (relative(root, file).startsWith('..') ? file : relative(root, file));
const read = (file, encoding = 'utf8') => { try { return readFileSync(file, encoding); } catch { return null; } };
const pdbPublics = (pdb, guid) => {
  if (pdb?.toString('latin1', 0, 24) !== 'Microsoft C/C++ MSF 7.00') return null;
  const size = pdb.readUInt32LE(32);
  const words = (buffer, at, count) => Array.from({ length: count }, (_, i) => buffer.readUInt32LE(at + i * 4));
  const blocks = (list, bytes) => Buffer.concat(list.map((b) => pdb.subarray(b * size, (b + 1) * size))).subarray(0, bytes);
  const directory = blocks(words(pdb, pdb.readUInt32LE(52) * size, Math.ceil(pdb.readUInt32LE(44) / size)), pdb.readUInt32LE(44));
  let next = 4 + directory.readUInt32LE(0) * 4;
  const streams = words(directory, 4, directory.readUInt32LE(0)).map((bytes) => {
    const list = words(directory, next, bytes === 0xffffffff ? 0 : Math.ceil(bytes / size));
    next += list.length * 4;
    return blocks(list, bytes);
  });
  if (!streams[1].subarray(12, 28).equals(guid)) return null;
  const records = streams[streams[3].readUInt16LE(20)];
  const names = [];
  for (let i = 0; i + 4 <= records.length; i += 2 + records.readUInt16LE(i)) if (records.readUInt16LE(i + 2) === 0x110e) names.push(records.toString('latin1', i + 14, records.indexOf(0, i + 14)));
  return names;
};
const windowsBuild = (image, pdb) => {
  try {
    const pe = image.readUInt32LE(0x3c);
    if (image.readUInt32LE(pe) !== 0x4550 || image.readUInt16LE(pe + 24) !== 0x20b) return null;
    const sections = Array.from({ length: image.readUInt16LE(pe + 6) }, (_, i) => pe + 24 + image.readUInt16LE(pe + 20) + i * 40);
    const offset = (rva) => {
      const at = sections.find((s) => rva >= image.readUInt32LE(s + 12) && rva < image.readUInt32LE(s + 12) + (image.readUInt32LE(s + 8) || image.readUInt32LE(s + 16)));
      if (at === undefined) throw new RangeError(`RVA ${rva} is in no section`);
      return image.readUInt32LE(at + 20) + rva - image.readUInt32LE(at + 12);
    };
    const names = [];
    for (let d = offset(image.readUInt32LE(pe + 144)); image.readUInt32LE(d + 12) !== 0; d += 20) {
      for (let t = offset(image.readUInt32LE(d) || image.readUInt32LE(d + 16)); image.readBigUInt64LE(t) !== 0n; t += 8) {
        if (image.readBigUInt64LE(t) >> 63n) continue;
        const at = offset(Number(image.readBigUInt64LE(t))) + 2;
        names.push(image.toString('latin1', at, image.indexOf(0, at)));
      }
    }
    const codeView = Array.from({ length: image.readUInt32LE(pe + 188) / 28 }, (_, i) => offset(image.readUInt32LE(pe + 184)) + i * 28).find((e) => image.readUInt32LE(e + 12) === 2);
    const record = codeView === undefined ? -1 : image.readUInt32LE(codeView + 24);
    if (record < 0 || image.toString('latin1', record, record + 4) !== 'RSDS') return null;
    const linked = pdbPublics(pdb, image.subarray(record + 4, record + 20));
    return linked && [...names, ...linked].join('\n');
  } catch { return null; }
};
const undefinedOf = (file) => {
  const image = read(file, null);
  if (image?.toString('latin1', 0, 2) === 'MZ') return windowsBuild(image, read(join(dirname(file), 'deep_physics.pdb'), null));
  const nm = spawnSync('nm', ['-u', file], { encoding: 'utf8', maxBuffer: 256 * 1024 * 1024 });
  return nm.status === 0 ? nm.stdout : null;
};
const [read_from, symbols] = undefinedFile === null ? [named(binary), undefinedOf(binary)] : [undefinedFile, read(undefinedFile)];
const rowsFile = allowFile ?? join(root, 'scripts', 'physics-imports.json');
const rows = JSON.parse(read(rowsFile) ?? '[]');
const blocked = symbols === null
  ? `BLOCKED physics-build: ${read_from} can't be read for the math functions it imports${undefinedFile === null ? ', and this never builds it: cargo build --locked --bin deep-physics' : ''}`
  : null;
const imported = new Set((symbols ?? '').split('\n').flatMap((line) => {
  const symbol = line.trim().split(/\s+/).pop().replace(/^_/, '').replace(/@.*$/, '');
  return NAMED_APART[symbol] ?? [symbol];
}));
const [never, byRow] = [new Set(bothWidths(NEVER_IMPORTED)), new Set([...bothWidths(IMPORTED_BY_ROW), FLOAT_REMAINDER, `${FLOAT_REMAINDER_IN_C}f`])];
const referenceMac = process.platform === 'darwin' && process.arch === 'arm64';
const unjudged = [];
const says = (name) => rows.some((row) => row.function === name && String(row.why ?? '').trim());
for (const name of [...new Set([...imported, ...rows.map((row) => row.function)])].sort()) {
  if (blocked) break;
  if (imported.has(name) && never.has(name)) fail(name, `${read_from} imports ${name} from the system's math library; a trigonometric, exponential, logarithm or power function goes through the pinned libm, and no row allows one`);
  else if (imported.has(name) && byRow.has(name) && !says(name)) fail(name, `${read_from} imports ${name} from the system's math library, and no row of ${named(rowsFile)} says why it may`);
  else if (!imported.has(name) && !referenceMac) unjudged.push(name);
  else if (!imported.has(name)) fail(name, `its row in ${named(rowsFile)} is stale: ${read_from} doesn't import ${name}`);
}

if (fails.length || blocked) {
  console.log([...fails, ...(blocked ? [blocked] : [])].join('\n'));
  process.exit(fails.length ? 1 : 2);
}
const allowed = [...imported].filter((name) => byRow.has(name)).sort();
const [rapier, flat] = [of('rapier3d')[0], of('rapier2d')[0]];
console.log(`PASS physics-build: rapier3d ${rapier.version} [${rapier.features.join(', ')}], parry3d ${of('parry3d')[0].version}, rapier2d ${flat.version} [${flat.features.join(', ')}], parry2d ${of('parry2d')[0].version}, none of ${[...new Set(Object.values(REFUSED).flat())].join(', ')}, and no rustflags with target-cpu=native or +fma; ${read_from} imports no trigonometric, exponential, logarithm or power function of the system's math library${allowed.length ? `, and ${allowed.join(', ')} by ${allowed.length === 1 ? 'its row' : 'their rows'}` : ''}${unjudged.length ? `; NOT JUDGED on ${process.platform} ${process.arch}, which is not the arm64 reference Mac: whether the ${unjudged.length === 1 ? 'row' : 'rows'} for ${unjudged.join(', ')} in ${named(rowsFile)} ${unjudged.length === 1 ? 'is' : 'are'} stale` : ''}`);
