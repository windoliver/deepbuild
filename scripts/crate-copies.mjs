import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const LIST = 'scripts/crate-copies.json';
const MAC = 'aarch64-apple-darwin';
const PLATFORMS = [MAC, 'x86_64-unknown-linux-gnu', 'aarch64-unknown-linux-gnu', 'x86_64-pc-windows-msvc', 'wasm32-unknown-unknown'];
const FIX = {
  copy: `Bring the manifest that asks for the second copy to the version the rest of the build holds; a copy no manifest of ours can drop goes on ${LIST} with its reason, in the change that brings it.`,
  stale: `Remove the entry from ${LIST}: the list only shrinks.`,
  grown: `Remove the entry from ${LIST} and bring the manifest that asks for the copy to the version the rest of the build holds: the list only shrinks.`,
};

const findings = [];
const say = (state, message, fix) => findings.push(fix ? `${state} crate-copies: ${message}\n  Fix: ${fix}` : `${state} crate-copies: ${message}`);
const run = (command, args) => spawnSync(command, args, { cwd: root, encoding: 'utf8', maxBuffer: 512 * 1024 * 1024 });

function parseList(text, where) {
  const list = JSON.parse(text);
  if (!list || typeof list !== 'object' || Array.isArray(list)) throw Error(`${where} is not an object of crate names`);
  const bad = Object.entries(list).find(([, why]) => typeof why !== 'string' || !why.trim());
  if (bad) throw Error(`${where} gives ${bad[0]} no reason`);
  return list;
}

function baseList() {
  const base = run('git', ['merge-base', 'HEAD', 'origin/main']);
  if (base.status !== 0) throw Error(`git merge-base HEAD origin/main failed: ${base.stderr.trim() || base.error?.message}`);
  const sha = base.stdout.trim();
  const shown = run('git', ['show', `${sha}:${LIST}`]);
  return { sha: sha.slice(0, 9), list: shown.status === 0 ? parseList(shown.stdout, `${LIST} at ${sha.slice(0, 9)}`) : null };
}

function read(platform) {
  const r = run('cargo', ['metadata', '--locked', '--offline', '--format-version', '1', '--filter-platform', platform]);
  if (r.status !== 0) throw Error(`cargo metadata --filter-platform ${platform} failed: ${(r.error?.message ?? r.stderr.split('\n').find((l) => l.startsWith('error')) ?? `exit ${r.status}`).trim()}`);
  const meta = JSON.parse(r.stdout);
  const byId = new Map(meta.packages.map((p) => [p.id, p]));
  const nodes = new Map(meta.resolve.nodes.map((n) => [n.id, n]));
  const members = new Set(meta.workspace_members);
  const vendor = `${join(meta.workspace_root, 'vendor')}${sep}`;
  const ours = (p) => members.has(p.id) || (!p.source && p.manifest_path.startsWith(vendor));
  const asker = (p) => (ours(p) ? relative(meta.workspace_root, p.manifest_path).split(sep).join('/') : `${p.name} ${p.version}`);
  const seen = new Set();
  const askers = new Map();
  const stack = [...members];
  while (stack.length) {
    const id = stack.pop();
    if (seen.has(id)) continue;
    seen.add(id);
    for (const dep of nodes.get(id)?.deps ?? []) {
      if (!dep.dep_kinds.some((k) => k.kind === null || k.kind === 'build')) continue;
      if (!askers.has(dep.pkg)) askers.set(dep.pkg, new Set());
      askers.get(dep.pkg).add(byId.get(id));
      stack.push(dep.pkg);
    }
  }
  const copies = new Map();
  for (const id of seen) {
    const p = byId.get(id);
    if (!copies.has(p.name)) copies.set(p.name, []);
    copies.get(p.name).push(p);
  }
  const doubled = new Map();
  for (const [name, held] of copies) {
    if (held.length < 2 || !held.some((p) => [...askers.get(p.id)].some(ours))) continue;
    doubled.set(name, held.map((p) => ({ version: p.version, from: p.source ? 'registry' : asker(p), askers: [...askers.get(p.id)].map(asker).sort() })));
  }
  return { count: [...seen].filter((id) => !members.has(id)).length, doubled };
}

const describe = (held) => held.map((c) => `${c.version}${c.from === 'registry' ? '' : ` (${c.from})`} asked by ${c.askers.join(', ')}`).join('; ');

let list;
try {
  list = parseList(readFileSync(join(root, LIST), 'utf8'), LIST);
} catch (error) {
  say('INVALID', error.code === 'ENOENT' ? `${LIST} is missing` : error.message, `Keep ${LIST} an object of crate names, each with its reason.`);
}

const doubled = new Map();
const counts = new Map();
if (list) {
  for (const platform of PLATFORMS) {
    try {
      const reading = read(platform);
      counts.set(platform, reading.count);
      for (const [name, held] of reading.doubled) {
        if (!doubled.has(name)) doubled.set(name, { held, platforms: [] });
        doubled.get(name).platforms.push(platform);
      }
    } catch (error) {
      say('BLOCKED', error.message, 'Run cargo fetch --locked once with the network, from a checkout whose Cargo.lock matches its manifests.');
    }
  }
  if (counts.size === PLATFORMS.length) {
    for (const [name, { held, platforms }] of [...doubled].sort(([a], [b]) => a.localeCompare(b)))
      if (!(name in list)) say('FAIL', `${name} is built in ${held.length} copies for ${platforms.join(', ')}: ${describe(held)}; ${LIST} doesn't list it`, FIX.copy);
    for (const name of Object.keys(list).sort())
      if (!doubled.has(name)) say('FAIL', `${name} is on ${LIST}, but no platform builds it in more than one copy that a crate of ours or under vendor/ asks for`, FIX.stale);
  }
  try {
    const base = baseList();
    if (base.list) for (const name of Object.keys(list).sort()) if (!(name in base.list)) say('FAIL', `${name} is on ${LIST}, but the merge base ${base.sha}'s list lacks it`, FIX.grown);
  } catch (error) {
    say('BLOCKED', error.message, 'Run this from a git checkout with origin/main fetched.');
  }
}

if (list && !findings.length) say('PASS', `${MAC} builds ${counts.get(MAC)} crates from outside crates/; ${doubled.size} names in more than one copy across ${PLATFORMS.length} platforms, each on ${LIST}`);
else if (counts.has(MAC)) findings.push(`NOTE crate-copies: ${MAC} builds ${counts.get(MAC)} crates from outside crates/`);
for (const line of findings) console.log(line);
if (findings.some((line) => /^(?:FAIL|INVALID|BLOCKED) /.test(line))) process.exitCode = 1;
