// The typeset job's tool built to WebAssembly (issue #220; canvas primitives: "Asset job: typeset"): deep-typeset's
// library for wasm32-unknown-unknown in release from its own workspace and lockfile (#4370), with the checkout's
// flags (the caller's *RUSTFLAGS cleared), copied into the typeset plug-in's tool folder, where its Node entry loads
// it. One module is one build, so it gives the same bytes on every target triple and in every checkout folder (#4458);
// it is rebuilt only when the crate changes, and the plug-in's digest changes with it.
//
// Usage: node scripts/typeset-wasm.mjs [--check]
import { spawnSync } from 'node:child_process';
import { copyFileSync, cpSync, mkdirSync, readFileSync, realpathSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = realpathSync(fileURLToPath(new URL('../', import.meta.url)));
const TARGET = 'wasm32-unknown-unknown';
const target = process.env.CARGO_TARGET_DIR ? resolve(root, process.env.CARGO_TARGET_DIR) : join(root, 'target');
const cargoHome = resolve(process.env.CARGO_HOME ?? join(homedir(), '.cargo'));
const stage = join(target, 'typeset-stage');
const crate = join(stage, 'crates/deep-typeset');
rmSync(stage, { recursive: true, force: true });
mkdirSync(join(crate, '.cargo'), { recursive: true });
cpSync(join(root, 'crates/deep-typeset'), crate, { recursive: true, preserveTimestamps: true });
cpSync(join(root, 'crates/deep-math-layout'), join(crate, 'deep-math-layout'), { recursive: true, preserveTimestamps: true });
const manifest = join(crate, 'Cargo.toml');
const staged = readFileSync(manifest, 'utf8').replace('path = "../deep-math-layout"', 'path = "deep-math-layout"');
if (!staged.includes('path = "deep-math-layout"')) throw new Error('crates/deep-typeset/Cargo.toml no longer names ../deep-math-layout');
writeFileSync(manifest, staged);
cpSync(join(root, 'vendor'), join(crate, 'vendor'), { recursive: true, preserveTimestamps: true });
cpSync(join(root, 'rust-toolchain.toml'), join(crate, 'rust-toolchain.toml'));
cpSync(join(root, '.cargo/config.toml'), join(crate, '.cargo/config.toml'));
cpSync(join(root, 'packages/jobs/typeset/tool/fonts'), join(stage, 'packages/jobs/typeset/tool/fonts'), { recursive: true, preserveTimestamps: true });
const remaps = [[target, '/target'], [cargoHome, '/cargo-home'], [stage, '/checkout']];
const env = { ...process.env, CARGO_INCREMENTAL: '0', RUSTC_WRAPPER: join(root, 'scripts/rustc-pinned-metadata.mjs') };
for (const k of Object.keys(env)) if (/^(RUSTFLAGS|CARGO_ENCODED_RUSTFLAGS|CARGO_BUILD_RUSTFLAGS|CARGO_TARGET_\w+_RUSTFLAGS)$/.test(k)) delete env[k];
env.CARGO_ENCODED_RUSTFLAGS = remaps.map(([from, to]) => `--remap-path-prefix=${from}=${to}`).join('\x1f');

const build = spawnSync('cargo', ['rustc', '--locked', '--release', '--manifest-path', join(crate, 'Cargo.toml'), '--target-dir', target, '--lib', '--crate-type', 'cdylib', '--target', TARGET, '--', '-C', 'strip=symbols'], {
  cwd: crate, env, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024,
});
if (build.status !== 0) {
  console.error(`cargo rustc for ${TARGET} failed:\n${(build.error?.message ?? build.stderr).slice(-4000)}`);
  process.exit(1);
}
const out = join(root, 'packages/jobs/typeset/tool/typeset.wasm');
const built = join(target, TARGET, 'release', 'deep_typeset.wasm');
if (process.argv.includes('--check')) {
  const sha = (path) => createHash('sha256').update(readFileSync(path)).digest('hex');
  if (sha(built) !== sha(out)) {
    console.error(`${out} is not what the build writes: committed sha256 ${sha(out)}, built sha256 ${sha(built)}; run node scripts/typeset-wasm.mjs and commit typeset.wasm with the plug-in's digest`);
    process.exit(1);
  }
  console.log(`${out} is what the build writes, sha256 ${sha(out)}`);
  process.exit(0);
}
copyFileSync(built, out);
console.log(`${out} ${statSync(out).size} bytes`);
