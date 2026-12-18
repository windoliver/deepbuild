#!/usr/bin/env node
import { spawnSync } from 'node:child_process';
import { chmodSync, copyFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { LINUX, muslTarget } from './linux-musl.mjs';
import { sha256 } from './release-artifacts.mjs';

const fail = (message) => {
  console.error(`release-relay: ${message}`);
  process.exit(1);
};
const at = process.argv.indexOf('--out');
if (at < 0 || !process.argv[at + 1]) fail('usage: release-relay.mjs --out <dir>');
const out = resolve(process.argv[at + 1]);
const repo = fileURLToPath(new URL('../', import.meta.url));
const target = process.env.CARGO_TARGET_DIR ? resolve(repo, process.env.CARGO_TARGET_DIR) : join(repo, 'target');

mkdirSync(out, { recursive: true });
const files = Object.keys(LINUX).map((arch) => {
  const { triple, env } = (() => { try { return muslTarget(arch, join(target, 'linux-musl')); } catch (error) { return fail(error.message); } })();
  const built = spawnSync('cargo', ['build', '--profile', 'dist', '--locked', '-q', '-p', 'deep-relay', '--bin', 'deep-relay', '--target', triple], { cwd: repo, env: { ...process.env, RUSTC_WRAPPER: '', ...env }, encoding: 'utf8', maxBuffer: 1 << 28 });
  if (built.status !== 0) fail(`deep-relay didn't build for ${triple}: ${(built.stderr || String(built.error)).slice(-4000)}`);
  const path = `deep-relay-linux-${arch}`;
  copyFileSync(join(target, triple, 'dist', 'deep-relay'), join(out, path));
  chmodSync(join(out, path), 0o755);
  return { path, sha256: sha256(join(out, path)) };
});
writeFileSync(join(out, 'listing.json'), `${JSON.stringify({ files }, null, 2)}\n`);
console.log(`release-relay: ${files.map((f) => f.path).join(' and ')} and their listing in ${out}`);
