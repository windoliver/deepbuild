import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { REPO, git, granted, lastJson, mergeBase, tail } from '../4402/helpers.mjs';

export const ID = '#4402.81bf0b35';
const HERE = fileURLToPath(new URL('.', import.meta.url));
const FIRST_DRAFT = fileURLToPath(new URL('../4402/', import.meta.url));
const LEASE = join(REPO, 'scripts', 'lease');

const targetDir = () => process.env.CARGO_TARGET_DIR ?? join(REPO, 'target');
const probeRoot = () => join(targetDir(), 'acceptance-4402-redraft-overhead');

function exportedBaseTree(base) {
  const dir = join(probeRoot(), `base-${base.slice(0, 12)}`);
  const complete = join(dir, '.exported');
  if (existsSync(complete)) return dir;
  rmSync(dir, { recursive: true, force: true });
  mkdirSync(dir, { recursive: true });
  const archive = git(['archive', '--format=tar', base, '--', '.', ':(exclude)docs']);
  const untar = spawnSync('tar', ['-x', '-C', dir], { input: archive, maxBuffer: 1 << 30 });
  if (untar.status !== 0) assert.fail(`BLOCKED: the merge base's tree did not unpack: ${tail(String(untar.stderr))}`);
  writeFileSync(complete, `${base}\n`);
  return dir;
}

function patchesOf(root) {
  const manifest = readFileSync(join(root, 'Cargo.toml'), 'utf8');
  const table = /^\[patch\.crates-io\][^\n]*\n([\s\S]*?)(?=^\[|(?![\s\S]))/m.exec(manifest)?.[1] ?? '';
  return table.replace(/path\s*=\s*"([^"]+)"/g, (_, path) => `path = ${JSON.stringify(join(root, path))}`);
}

function probeManifest(root) {
  return [
    '[package]', 'name = "probe-4402-overhead"', 'version = "0.0.0"', 'edition = "2021"', 'publish = false', '',
    '[[bin]]', 'name = "probe-4402-overhead"', 'path = "main.rs"', '',
    '[dependencies]',
    `deep-canvas-scene3d = { path = ${JSON.stringify(join(root, 'crates', 'deep-canvas-scene3d'))} }`,
    'serde_json = "1"', 'libc = "0.2"', '',
    '[profile.release]', 'opt-level = 3', 'debug = false', '',
    '[patch.crates-io]', patchesOf(root), '',
    '[workspace]', '',
  ].join('\n');
}

export function builtProbe(side) {
  const root = side === 'base' ? exportedBaseTree(mergeBase()) : REPO;
  const dir = join(probeRoot(), `probe-${side}`);
  mkdirSync(dir, { recursive: true });
  copyFileSync(join(HERE, 'probe', 'main.rs'), join(dir, 'main.rs'));
  copyFileSync(join(FIRST_DRAFT, 'glb.rs'), join(dir, 'glb.rs'));
  copyFileSync(join(root, 'Cargo.lock'), join(dir, 'Cargo.lock'));
  writeFileSync(join(dir, 'Cargo.toml'), probeManifest(root));
  const target = join(dir, 'target');
  const run = granted('build', ['sh', LEASE, 'cargo', 'build', '--release', '--offline', '--manifest-path', join(dir, 'Cargo.toml')], { env: { CARGO_TARGET_DIR: target } });
  if (run.status !== 0) assert.fail(`BLOCKED: the ${side} probe (deep_canvas_scene3d::gltf from ${relative(REPO, root) || 'this checkout'}) does not build: ${tail(run.stderr)}`);
  return join(target, 'release', 'probe-4402-overhead');
}

export function measured(args) {
  const run = granted('timed', [process.execPath, join(HERE, 'measure.mjs'), ...args]);
  const reading = lastJson(run.stdout);
  if (run.status !== 0 || !reading) assert.fail(`BLOCKED: measure.mjs exited ${run.status}: ${tail(run.stderr)}\n${tail(run.stdout)}`);
  return reading;
}
