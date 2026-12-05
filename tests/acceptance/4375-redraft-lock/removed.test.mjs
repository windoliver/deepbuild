import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../../../', import.meta.url));
const BASE = '5aee255928bfdc3877e68fb932d04ccb0f208dc9';
const PINNED_TOOLCHAIN_BIN = join(homedir(), '.rustup/toolchains/1.99.1-aarch64-apple-darwin/bin');

function lockPackages(text) {
  return text.split('[[package]]').slice(1).map((block) => ({
    name: block.match(/^name = "([^"]+)"/m)?.[1],
    version: block.match(/^version = "([^"]+)"/m)?.[1],
    dependencies: [...(block.match(/^dependencies = \[([\s\S]*?)^\]/m)?.[1] ?? '').matchAll(/"([^" ]+)[^"]*"/g)].map(([, name]) => name),
  }));
}

function retiredLockPackages(packages) {
  return packages.filter(({ name, version }) => name === 'gpui-shell' || name.startsWith('quickjs-jit')
    || name.startsWith('rquickjs') || name.startsWith('llrt_') || (name === 'cranelift-codegen' && version === '0.116.1'))
    .map(({ name, version }) => `${name}@${version}`);
}

function retiredVendorFolders(names) {
  return names.filter((name) => /^(?:quickjs-jit|rquickjs|llrt_|gpui-shell|gpui-component)/.test(name));
}

function dependentsOtherThanGpuiKit(packages, dependency) {
  return packages.filter(({ name, dependencies }) => name !== 'gpui-kit' && dependencies.includes(dependency))
    .map(({ name, version }) => `${name}@${version}`);
}

function cargoEnv() {
  const onPath = (process.env.PATH ?? '').split(delimiter).some((dir) => dir && existsSync(join(dir, 'cargo')));
  return onPath ? process.env : { ...process.env, PATH: `${PINNED_TOOLCHAIN_BIN}${delimiter}${process.env.PATH ?? ''}` };
}

function gpuiComponentBuildTree(cwd) {
  const run = spawnSync('nice', ['-n', '15', 'cargo', 'tree', '-i', 'gpui-component', '--workspace', '--all-features',
    '--target', 'all', '-e', 'all', '--locked'], { cwd, env: cargoEnv(), encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  const tree = /^gpui-component v/m.test(run.stdout ?? '') ? run.stdout : null;
  if (tree) return { found: true, tree };
  if (run.status === 0) return { found: false };
  if (/package ID specification `gpui-component` did not match any packages/.test(run.stderr ?? '')) return { found: false };
  assert.fail(`BLOCKED: cargo tree failed (status ${run.status}, ${run.error?.message ?? 'no spawn error'}): ${(run.stderr ?? '').trim()}`);
}

function baseFile(path) {
  return execFileSync('git', ['show', `${BASE}:${path}`], { cwd: root, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
}

function baseVendorFolders() {
  return execFileSync('git', ['ls-tree', '--name-only', `${BASE}:vendor`], { cwd: root, encoding: 'utf8' }).split('\n').filter(Boolean);
}

function withBaseWorkspace(read) {
  const dir = mkdtempSync(join(tmpdir(), 'deep-4375-base-'));
  try {
    execFileSync('sh', ['-c', `git archive ${BASE} Cargo.toml Cargo.lock .cargo rust-toolchain.toml crates vendor | tar -x -C "$1"`, 'sh', dir],
      { cwd: root, stdio: ['ignore', 'ignore', 'pipe'] });
    return read(dir);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

test('#4375.20ae6c75 Cargo.lock holds no gpui-shell, quickjs-jit-*, rquickjs*, llrt_* or cranelift-codegen@0.116.1', () => {
  assert.deepEqual(retiredLockPackages(lockPackages(readFileSync(join(root, 'Cargo.lock'), 'utf8'))), []);
});

test('#4375.20ae6c75 vendor/ holds no quickjs-jit-*, rquickjs*, llrt_*, gpui-shell or gpui-component folder', () => {
  assert.deepEqual(retiredVendorFolders(readdirSync(join(root, 'vendor'))), []);
});

test('#4375.20ae6c75 cargo tree -i gpui-component over the whole workspace, all features and all targets prints no tree', () => {
  const result = gpuiComponentBuildTree(root);
  assert.equal(result.found, false, `gpui-component is in the workspace's build:\n${result.tree}`);
});

test('#4375.20ae6c75 no Cargo.lock package but gpui-kit lists gpui-component among its dependencies', () => {
  assert.deepEqual(dependentsOtherThanGpuiKit(lockPackages(readFileSync(join(root, 'Cargo.lock'), 'utf8')), 'gpui-component'), []);
});

test("#4375.20ae6c75 planted: the base commit's Cargo.lock is found holding gpui-shell, quickjs-jit-runtime, quickjs-jit-stdlib and cranelift-codegen@0.116.1, not 0.136.5", () => {
  const found = retiredLockPackages(lockPackages(baseFile('Cargo.lock')));
  for (const id of ['gpui-shell@0.11.0', 'quickjs-jit-runtime@0.14.1', 'quickjs-jit-stdlib@0.14.1', 'cranelift-codegen@0.116.1']) {
    assert.ok(found.includes(id), `${id} not found in ${found.join(', ')}`);
  }
  assert.ok(!found.includes('cranelift-codegen@0.136.5'));
});

test("#4375.20ae6c75 planted: the base commit's vendor/ is found holding quickjs-jit-runtime and quickjs-jit-stdlib", () => {
  assert.deepEqual(retiredVendorFolders(baseVendorFolders()).sort(), ['quickjs-jit-runtime', 'quickjs-jit-stdlib']);
});

test("#4375.20ae6c75 planted: cargo tree -i gpui-component finds gpui-component in the base commit's workspace build", () => {
  const result = withBaseWorkspace(gpuiComponentBuildTree);
  assert.equal(result.found, true);
  assert.match(result.tree, /gpui-kit v0\.11\.0/);
});

test('#4375.20ae6c75 planted: a cargo tree that fails, in a folder with no Cargo.toml, is BLOCKED and never read as gpui-component absent', () => {
  const dir = mkdtempSync(join(tmpdir(), 'deep-4375-empty-'));
  try {
    assert.throws(() => gpuiComponentBuildTree(dir), /BLOCKED: cargo tree failed/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("#4375.20ae6c75 planted: the base commit's Cargo.lock is found with gpui-shell listing gpui-component", () => {
  assert.deepEqual(dependentsOtherThanGpuiKit(lockPackages(baseFile('Cargo.lock')), 'gpui-component'), ['gpui-shell@0.11.0']);
});
