import { spawnSync } from 'node:child_process';
import { copyFileSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const TARGET = 'wasm32-unknown-unknown';
const target = process.env.CARGO_TARGET_DIR ? resolve(root, process.env.CARGO_TARGET_DIR) : join(root, 'target');
const cargoHome = process.env.CARGO_HOME ? resolve(process.env.CARGO_HOME) : join(homedir(), '.cargo');
const env = { ...process.env, CARGO_INCREMENTAL: '0' };
for (const k of Object.keys(env)) if (/^(RUSTFLAGS|CARGO_ENCODED_RUSTFLAGS|CARGO_BUILD_RUSTFLAGS|CARGO_TARGET_\w+_RUSTFLAGS)$/.test(k)) delete env[k];
env.CARGO_ENCODED_RUSTFLAGS = [[target, '/target'], [cargoHome, '/cargo-home'], [root.replace(/\/$/, ''), '/checkout']].map(([from, to]) => `--remap-path-prefix=${from}=${to}`).join('\x1f');

const build = spawnSync('cargo', ['rustc', '--locked', '--profile', 'dist', '-p', 'deep-tangents', '--lib', '--crate-type', 'cdylib', '--target', TARGET, '--', '-C', 'strip=symbols'], {
  cwd: root, env, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024,
});
if (build.status !== 0) {
  console.error(`cargo rustc for ${TARGET} failed:\n${(build.error?.message ?? build.stderr).slice(-4000)}`);
  process.exit(1);
}
const out = join(root, 'packages/jobs/engine/tangents/mikktspace.wasm');
copyFileSync(join(target, TARGET, 'dist', 'deep_tangents.wasm'), out);
const metadata = spawnSync('cargo', ['metadata', '--locked', '--format-version', '1', '--filter-platform', TARGET], { cwd: root, env, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024 });
if (metadata.status !== 0) {
  console.error(`cargo metadata failed:\n${metadata.stderr.slice(-4000)}`);
  process.exit(1);
}
const licensed = ['mikktspace', 'glam'].map((name) => {
  const crate = JSON.parse(metadata.stdout).packages.find((p) => p.name === name && (name !== 'glam' || p.version.startsWith('0.33.')));
  return `${name} ${crate.version} (${crate.repository}), under ${crate.license}; its MIT license:\n\n${readFileSync(join(crate.manifest_path, '..', 'LICENSE-MIT'), 'utf8')}`;
});
writeFileSync(join(root, 'packages/jobs/engine/tangents/mikktspace-NOTICE.txt'), `mikktspace.wasm is crates/deep-tangents built to WebAssembly by scripts/tangents-wasm.mjs, with the crates below linked in.\n\n${licensed.join('\n\n')}`);
console.log(`${out} ${statSync(out).size} bytes`);
