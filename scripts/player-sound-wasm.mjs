import { spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, statSync } from 'node:fs';
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const TARGET = 'wasm32-unknown-unknown';
const target = process.env.CARGO_TARGET_DIR ? resolve(root, process.env.CARGO_TARGET_DIR) : join(root, 'target');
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
const host = run('rustc', ['-vV']).match(/^host: (.+)$/m)[1];
const ar = join(sysroot, 'lib/rustlib', host, 'bin/llvm-ar');
if (!existsSync(ar)) {
  console.error(`BLOCKED: no llvm-ar at ${ar}. Unblock: rustup component add llvm-tools --toolchain ${sysroot.split('/').pop()}`);
  process.exit(2);
}
env.AR_wasm32_unknown_unknown = ar;
const remap = [[root.replace(/\/$/, ''), '.'], [process.env.CARGO_HOME ?? join(homedir(), '.cargo'), '/cargo'], [sysroot, '/rustc']];
env.CARGO_ENCODED_RUSTFLAGS = remap.map(([from, to]) => `--remap-path-prefix=${from}=${to}`).join('\x1f');
env.CFLAGS_wasm32_unknown_unknown = env.CXXFLAGS_wasm32_unknown_unknown = remap.map(([from, to]) => `-ffile-prefix-map=${from}=${to}`).join(' ');

run('cargo', ['rustc', '--locked', '--profile', 'dist', '-p', 'deep-player-sound', '--lib', '--crate-type', 'cdylib', '--target', TARGET, '--', '-C', 'strip=symbols']);
const out = join(root, 'crates/deep-player/web/sound.wasm');
copyFileSync(join(target, TARGET, 'dist', 'deep_player_sound.wasm'), out);
console.log(`${out} ${statSync(out).size} bytes`);
