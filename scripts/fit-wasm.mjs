import { spawnSync } from 'node:child_process';
import { readFileSync, statSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const TARGET = 'wasm32-unknown-unknown';
const target = process.env.CARGO_TARGET_DIR ? resolve(root, process.env.CARGO_TARGET_DIR) : join(root, 'target');
const out = join(root, 'packages/jobs/fit/tool/physics.wasm');
const env = { ...process.env, CARGO_INCREMENTAL: '0' };
for (const k of Object.keys(env)) if (/^(RUSTFLAGS|CARGO_ENCODED_RUSTFLAGS|CARGO_BUILD_RUSTFLAGS|CARGO_TARGET_\w+_RUSTFLAGS)$/.test(k)) delete env[k];

const run = (cmd, args) => {
  const r = spawnSync(cmd, args, { cwd: root, env, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024 });
  if (r.status !== 0) {
    console.error(`${cmd} ${args.join(' ')} failed:\n${(r.error?.message ?? r.stderr).slice(-4000)}`);
    process.exit(1);
  }
  return r.stdout;
};

const sysroot = run('rustc', ['--print', 'sysroot']).trim();
const remap = [[root.replace(/\/$/, ''), '.'], [process.env.CARGO_HOME ?? join(homedir(), '.cargo'), '/cargo'], [sysroot, '/rustc']];
env.CARGO_ENCODED_RUSTFLAGS = remap.map(([from, to]) => `--remap-path-prefix=${from}=${to}`).join('\x1f');
run('cargo', ['rustc', '--locked', '--profile', 'dist', '-p', 'deep-physics-rapier', '--lib', '--crate-type', 'cdylib', '--target', TARGET, '--', '-C', 'strip=symbols']);
writeFileSync(out, readFileSync(join(target, TARGET, 'dist', 'deep_physics_rapier.wasm')));
console.log(`${out} ${statSync(out).size} bytes`);
