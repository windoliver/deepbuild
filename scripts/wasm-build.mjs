import { spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, readFileSync, statSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { sha256, sourceDigest } from './built-record.mjs';

export const root = fileURLToPath(new URL('../', import.meta.url));
export const TARGET = 'wasm32-unknown-unknown';
export const target = process.env.CARGO_TARGET_DIR ? resolve(root, process.env.CARGO_TARGET_DIR) : join(root, 'target');
export const env = { ...process.env, CARGO_INCREMENTAL: '0' };
for (const k of Object.keys(env)) if (/^(RUSTFLAGS|CARGO_ENCODED_RUSTFLAGS|CARGO_BUILD_RUSTFLAGS|CARGO_TARGET_\w+_RUSTFLAGS)$/.test(k)) delete env[k];

const TEXT = { encoding: 'utf8', maxBuffer: 256 * 1024 * 1024 };

const stdoutOf = (r, what, said) => {
  if (r.status !== 0) {
    console.error(`${what} failed:\n${(r.error?.message ?? said).slice(-4000)}`);
    process.exit(1);
  }
  return r.stdout;
};

export const run = (cmd, args, cwd) => {
  const r = spawnSync(cmd, args, { cwd, ...TEXT });
  return stdoutOf(r, `${cmd} ${args.join(' ')}`, `${r.stdout}\n${r.stderr}`).trim();
};

export const runInCheckout = (cmd, args) => {
  const r = spawnSync(cmd, args, { cwd: root, env, ...TEXT });
  return stdoutOf(r, `${cmd} ${args.join(' ')}`, r.stderr);
};

export const remapPaths = (pairs) => {
  env.CARGO_ENCODED_RUSTFLAGS = pairs.map(([from, to]) => `--remap-path-prefix=${from}=${to}`).join('\x1f');
};

const remapMachinePaths = () => {
  const cargoHome = process.env.CARGO_HOME ? resolve(process.env.CARGO_HOME) : join(homedir(), '.cargo');
  remapPaths([[target, '/target'], [cargoHome, '/cargo-home'], [root.replace(/\/$/, ''), '/checkout']]);
};

export const useCompilerForC = () => {
  const sysroot = runInCheckout('rustc', ['--print', 'sysroot']).trim();
  const host = runInCheckout('rustc', ['-vV']).match(/^host: (.+)$/m)[1];
  const ar = join(sysroot, 'lib/rustlib', host, 'bin/llvm-ar');
  if (!existsSync(ar)) {
    console.error(`BLOCKED: no llvm-ar at ${ar}. Unblock: rustup component add llvm-tools --toolchain ${sysroot.split('/').pop()}`);
    process.exit(2);
  }
  env.AR_wasm32_unknown_unknown = ar;
  const remap = [[root.replace(/\/$/, ''), '.'], [process.env.CARGO_HOME ?? join(homedir(), '.cargo'), '/cargo'], [sysroot, '/rustc']];
  remapPaths(remap);
  env.CFLAGS_wasm32_unknown_unknown = env.CXXFLAGS_wasm32_unknown_unknown = remap.map(([from, to]) => `-ffile-prefix-map=${from}=${to}`).join(' ');
};

export const buildModule = (crate, profile = 'dist') => {
  remapMachinePaths();
  const r = spawnSync('cargo', ['rustc', '--locked', '--profile', profile, '-p', crate, '--lib', '--crate-type', 'cdylib', '--target', TARGET, '--', '-C', 'strip=symbols'], { cwd: root, env, ...TEXT });
  stdoutOf(r, `cargo rustc for ${TARGET}`, r.stderr);
  return join(target, TARGET, profile, `${crate.replaceAll('-', '_')}.wasm`);
};

export const place = (built, path) => {
  const out = join(root, path);
  copyFileSync(built, out);
  console.log(`${out} ${statSync(out).size} bytes`);
};

const manifestOf = (path) => (existsSync(join(root, dirname(path), 'Cargo.toml')) ? join(dirname(path), 'Cargo.toml') : manifestOf(dirname(path)));
const inside = (folder, path) => !relative(folder, path).startsWith('..');
const filesOf = (path) => (statSync(join(root, path)).isDirectory() ? runInCheckout('git', ['ls-files', '-co', '--exclude-standard', '--', path]).trim().split('\n') : [path]);

export const linkedInto = (crate, module) => {
  const listed = readFileSync(join(target, TARGET, 'dist', `${crate.replaceAll('-', '_')}.d`), 'utf8');
  const sources = listed.slice(listed.indexOf(': ') + 2).trim().split(/(?<!\\) /).map((path) => path.replaceAll('\\ ', ' '))
    .filter((path) => inside(root, path) && !inside(target, path)).flatMap((path) => filesOf(relative(root, path)));
  const tree = runInCheckout('cargo', ['tree', '--locked', '-p', crate, '-e', 'normal,build', '--target', TARGET, '--prefix', 'none', '-f', '{p}']);
  const crates = [...new Set([...tree.matchAll(/^(\S+) v(\S+)/gm)].map(([, name, version]) => `${name} ${version}`))].sort();
  const files = Object.fromEntries([...new Set([...sources, ...sources.map(manifestOf)])].sort().map((path) => [path, sourceDigest(root, path, crates)]));
  return { wasm: sha256(readFileSync(join(root, module))), crates, files };
};
