import { spawnSync } from 'node:child_process';
import { mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { brotliCompressSync, constants } from 'node:zlib';

const root = fileURLToPath(new URL('../../', import.meta.url));
const TARGET = 'wasm32-unknown-unknown';
const target = process.env.CARGO_TARGET_DIR ? resolve(root, process.env.CARGO_TARGET_DIR) : join(root, 'target');
const builds = join(target, 'spike-5997');
const recordFile = join(root, 'docs/spikes/5997/record.json');
const GATE = 0.25;

const env = { ...process.env, CARGO_INCREMENTAL: '0' };
for (const k of Object.keys(env)) if (/^(RUSTFLAGS|CARGO_ENCODED_RUSTFLAGS|CARGO_BUILD_RUSTFLAGS|CARGO_TARGET_\w+_RUSTFLAGS)$/.test(k)) delete env[k];
const run = (cmd, args, opts = {}) => {
  const r = spawnSync(cmd, args, { cwd: root, env, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024, ...opts });
  if (r.status !== 0) {
    console.error(`${cmd} ${args.join(' ')} failed:\n${(r.error?.message ?? r.stderr).slice(-4000)}`);
    process.exit(1);
  }
  return r.stdout;
};
const locked = readFileSync(join(root, 'Cargo.lock'), 'utf8').match(/name = "wasm-bindgen"\nversion = "([^"]+)"/)[1];

const OWNERS = Object.entries({
  text: ['deep_text'],
  look: ['deep_canvas_marks::look'],
  data: ['deep_canvas_marks::data'],
  marks2d: ['deep_canvas_marks', 'deep_marks_raster'],
  geo: ['deep_canvas_geo'],
  graph: ['deep_canvas_graph'],
  record: ['deep_canvas_record'],
  sheet: ['deep_canvas_sheet'],
  motion: ['deep_canvas_motion'],
  cells: ['deep_canvas_cells'],
  scene3d: ['deep_canvas_scene3d', 'deep_scene3d_render', 'deep_codecs', /meshopt/],
  building: ['deep_canvas_scene3d::building'],
  effects: ['deep_canvas_effects', 'deep_effects_render', 'deep_effects_source'],
  vector: ['deep_canvas_vector'],
  loop: ['deep_canvas_loop'],
  media: ['deep_canvas_media'],
  input: ['deep_canvas_input'],
  physics: ['deep_canvas_physics', 'deep_physics_rapier', 'rapier2d', 'rapier3d', 'parry2d', 'parry3d'],
  net: ['deep_net', 'deep_relay'],
  popup: ['deep_canvas_popup'],
  sandbox: ['deep_canvas_sandbox'],
  logic: ['deep_logic'],
}).flatMap(([module, crates]) => crates.map((crate) => (crate instanceof RegExp ? [crate, 0, module] : [new RegExp(`(?<![A-Za-z0-9_])${crate}::`), crate.length, module])));

function functionsOf(bytes) {
  const module = new WebAssembly.Module(bytes);
  const imported = WebAssembly.Module.imports(module).filter((i) => i.kind === 'function').length;
  const reader = (buffer, at = 0) => {
    const leb = () => {
      let value = 0;
      for (let shift = 0; ; shift += 7) {
        const byte = buffer[at++];
        value += (byte & 0x7f) * 2 ** shift;
        if (!(byte & 0x80)) return value;
      }
    };
    const take = (length) => buffer.subarray(at, (at += length));
    return { leb, take, more: () => at < buffer.length };
  };
  const sizes = [];
  const sections = reader(bytes, 8);
  while (sections.more()) {
    const id = sections.leb();
    const body = sections.take(sections.leb());
    if (id !== 10) continue;
    const code = reader(body);
    for (let n = code.leb(); n > 0; n--) {
      const size = code.leb();
      code.take(size);
      sizes.push(size);
    }
  }
  const names = new Map();
  for (const section of WebAssembly.Module.customSections(module, 'name')) {
    const parts = reader(Buffer.from(section));
    while (parts.more()) {
      const id = parts.leb();
      const body = parts.take(parts.leb());
      if (id !== 1) continue;
      const entries = reader(body);
      for (let n = entries.leb(); n > 0; n--) {
        const index = entries.leb();
        names.set(index, entries.take(entries.leb()).toString());
      }
    }
  }
  return sizes.map((size, i) => ({ size, name: names.get(imported + i) ?? '' }));
}

const largestFirst = (bytes) => Object.fromEntries(Object.entries(bytes).sort(([, a], [, b]) => b - a));

function ownerOf(name) {
  const path = name.replace(/\[[0-9a-f]+\]/g, '');
  let first = null;
  for (const [pattern, length, module] of OWNERS) {
    const at = path.search(pattern);
    if (at >= 0 && (!first || at < first.at || (at === first.at && length > first.length))) first = { at, length, module };
  }
  return first?.module;
}

function codeByModule(named, modules) {
  const held = Object.fromEntries([...modules, 'core'].map((m) => [m, 0]));
  const unheld = {};
  for (const { size, name } of functionsOf(named)) {
    const owner = ownerOf(name) ?? 'core';
    if (!(owner in held)) unheld[owner] = (unheld[owner] ?? 0) + size;
    held[owner in held ? owner : 'core'] += size;
  }
  return { held: largestFirst(held), unheld: largestFirst(unheld) };
}

function build(set) {
  const sysroot = run('rustc', ['--print', 'sysroot']).trim();
  const host = run('rustc', ['-vV']).match(/^host: (.+)$/m)[1];
  env.AR_wasm32_unknown_unknown = join(sysroot, 'lib/rustlib', host, 'bin/llvm-ar');
  const cargoHome = process.env.CARGO_HOME ?? join(homedir(), '.cargo');
  const remap = [[root.replace(/\/$/, ''), '.'], [cargoHome, '/cargo'], [sysroot, '/rustc']];
  env.CARGO_ENCODED_RUSTFLAGS = remap.map(([from, to]) => `--remap-path-prefix=${from}=${to}`).join('\x1f');
  env.CFLAGS_wasm32_unknown_unknown = env.CXXFLAGS_wasm32_unknown_unknown = remap.map(([from, to]) => `-ffile-prefix-map=${from}=${to}`).join(' ');
  const floats = ['floorf', 'ceilf', 'roundf', 'truncf', 'sqrtf', 'log2f', 'logf', 'expf', 'exp2f', 'powf', 'ldexpf', 'frexpf', 'fmodf', 'sinf', 'cosf', 'tanf', 'asinf', 'acosf', 'atanf', 'atan2f'].map((f) => `-D${f}=__builtin_${f}`).join(' ');
  const cc = join(target, 'player-wasm-cc.sh');
  mkdirSync(target, { recursive: true });
  writeFileSync(cc, `#!/bin/sh\ncase "$*" in\n  */build/meshopt-*) exec clang "$@" ${floats} ;;\n  *) exec clang "$@" ;;\nesac\n`, { mode: 0o755 });
  env.CC_wasm32_unknown_unknown = cc;
  for (const [kind, flags] of [['named', []], ['stripped', ['--', '-C', 'strip=symbols']]]) {
    run('cargo', ['rustc', '--locked', '--profile', 'player', '-p', 'deep-player', '--lib', '--crate-type', 'cdylib', '--target', TARGET, '--no-default-features', '--features', set, ...flags], { stdio: ['ignore', 'pipe', 'pipe'] });
    const out = join(builds, set, kind);
    rmSync(out, { recursive: true, force: true });
    run('wasm-bindgen', ['--target', 'web', '--no-typescript', '--out-name', 'player', '--out-dir', out, join(target, TARGET, 'player', 'deep_player.wasm')]);
    const glue = join(out, 'player.js');
    writeFileSync(glue, `// @generated by wasm-bindgen ${locked} through scripts/player-wasm.mjs: rebuild it, don't edit it.\n${readFileSync(glue, 'utf8')}`);
    console.log(`${set} ${kind}: ${out}`);
  }
}

const brotli = (b) => brotliCompressSync(b, { params: { [constants.BROTLI_PARAM_QUALITY]: 11, [constants.BROTLI_PARAM_SIZE_HINT]: b.length } }).length;
const codeOf = (bytes) => functionsOf(bytes).reduce((sum, f) => sum + f.size, 0);

async function measured(set) {
  const stripped = join(builds, set, 'stripped');
  const wasm = readFileSync(join(stripped, 'player_bg.wasm'));
  const js = readFileSync(join(stripped, 'player.js'));
  const named = readFileSync(join(builds, set, 'named', 'player_bg.wasm'));
  const glue = await import(pathToFileURL(join(stripped, 'player.js')).href);
  await glue.default({ module_or_path: wasm });
  const fonts = join(root, 'crates/deep-text/fonts');
  for (const f of readdirSync(fonts).filter((n) => /\.(ttf|otf)$/.test(n))) glue.provide_font(f, readFileSync(join(fonts, f)));
  const about = JSON.parse(glue.about());
  const { held, unheld } = codeByModule(named, about.modules);
  return {
    modules: about.modules,
    module_set_digest: about.set_digest,
    wasm_bytes: wasm.length,
    glue_bytes: js.length,
    compressed: brotli(wasm) + brotli(js),
    code_bytes: codeOf(wasm),
    named_code_bytes: codeOf(named),
    code_by_module: held,
    still_linked: unheld,
  };
}

const [step, ...sets] = process.argv.slice(2);
if (step === 'build') for (const set of sets) build(set);
else if (step === 'record') {
  const measuredSets = {};
  for (const set of ['figure', 'game2d', 'game3d', 'full']) measuredSets[set] = await measured(set);
  const { game3d, full } = measuredSets;
  const under = 1 - game3d.compressed / full.compressed;
  const left = full.modules.filter((m) => !game3d.modules.includes(m));
  const record = {
    commit: run('git', ['rev-parse', 'HEAD']).trim(),
    compression: 'brotli-11',
    gate: { needed_under_full: GATE, game3d: game3d.compressed, full: full.compressed, under_full: Number(under.toFixed(4)), passes: under >= GATE },
    left_out: largestFirst(Object.fromEntries(left.map((m) => [m, full.code_by_module[m]]))),
    sets: measuredSets,
  };
  mkdirSync(join(root, 'docs/spikes/5997'), { recursive: true });
  writeFileSync(recordFile, `${JSON.stringify(record, null, 2)}\n`);
  console.log(`game3d ${game3d.compressed} B, full ${full.compressed} B: ${(under * 100).toFixed(1)}% under full, ${under >= GATE ? 'at least' : 'short of'} the ${GATE * 100}% the set needs`);
} else {
  console.error('Usage: node spikes/5997/measure.mjs build <set>... | record');
  process.exit(2);
}
