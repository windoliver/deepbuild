import { spawnSync } from 'node:child_process';
import { copyFileSync, statSync } from 'node:fs';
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

const build = spawnSync('cargo', ['rustc', '--locked', '--profile', 'dist', '-p', 'deep-shading-job', '--lib', '--crate-type', 'cdylib', '--target', TARGET, '--', '-C', 'strip=symbols'], {
  cwd: root, env, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024,
});
if (build.status !== 0) {
  console.error(`cargo rustc for ${TARGET} failed:\n${(build.error?.message ?? build.stderr).slice(-4000)}`);
  process.exit(1);
}
for (const plugin of ['engine', 'asset-tools', 'unwrap']) {
  const dir = join(root, 'packages/jobs', plugin, 'check');
  copyFileSync(join(target, TARGET, 'dist', 'deep_shading_job.wasm'), join(dir, 'shading.wasm'));
  for (const f of ['shading.mjs', 'shading.d.mts']) copyFileSync(join(root, 'scripts/shading-wasm', f), join(dir, f));
  console.log(`${join(dir, 'shading.wasm')} ${statSync(join(dir, 'shading.wasm')).size} bytes`);
}
