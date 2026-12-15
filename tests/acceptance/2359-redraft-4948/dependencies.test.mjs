import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';

const ROOT = fileURLToPath(new URL('../../../', import.meta.url));
const TYPESET = join(ROOT, 'crates', 'deep-typeset');
const AC1 = 'AC1 #2359.74e0b9bf';
const AC3 = 'AC3 #2359.4f887837';
const RULES = [
  { crate: 'rsa', old: '0.10.0-rc.18', floor: '0.10.0', advisories: ['RUSTSEC-2023-0071'], workspace: ROOT },
  { crate: 'quick-xml', old: '0.38.4', floor: '0.41.0', advisories: ['RUSTSEC-2026-0194', 'RUSTSEC-2026-0195'],
    workspace: TYPESET, root: 'deep-typeset', via: { name: 'citationberg', version: '0.7.0' } },
  { crate: 'rkyv', old: '0.7.46', floor: '0.8.17', advisories: ['RUSTSEC-2026-0235'],
    workspace: TYPESET, root: 'deep-typeset', via: { name: 'mitex-spec', version: '0.2.7' } },
];
const WORKSPACES = [ROOT, TYPESET];
const STRING = /"(?:[^"\\]|\\.)*"/g;

const label = (rule) => `${rule.crate}: ${rule.advisories.join(', ')}`;
const chain = (rule) => [rule.root, rule.via.name, rule.crate].join(' -> ');
const redact = (text) => String(text).replaceAll(ROOT.replace(/\/$/, ''), '<repo>').replaceAll(homedir(), '~');
const readLock = (dir) => lockGraph(readFileSync(join(dir, 'Cargo.lock'), 'utf8'));

function lockGraph(text) {
  const packages = text.split(/^\[\[package\]\]\s*$/m).slice(1).map((block) => {
    const field = (name) => {
      const value = block.match(new RegExp(`^${name} = (".*")$`, 'm'))?.[1];
      return value === undefined ? undefined : JSON.parse(value);
    };
    const list = block.match(/^dependencies = \[([\s\S]*?)\]/m)?.[1] ?? '';
    assert.equal(list.replace(STRING, '').replace(/[\s,]/g, ''), '', 'unreadable Cargo.lock dependency list');
    const p = { name: field('name'), version: field('version'), source: field('source'),
      refs: [...list.matchAll(STRING)].map(([value]) => JSON.parse(value)) };
    assert.ok(p.name && p.version, 'Cargo.lock package without name or version');
    return p;
  });
  assert.ok(packages.length, 'Cargo.lock lists no packages');
  return packages.map(({ name, version, refs }) => ({ name, version, deps: refs.map((ref) => {
    const match = ref.match(/^(\S+)(?: ([^\s(]+))?(?: \((.+)\))?$/);
    assert.ok(match, `unreadable Cargo.lock edge: ${ref}`);
    const [, depName, depVersion, depSource] = match;
    const matching = packages.flatMap((q, id) => q.name === depName && (!depVersion || q.version === depVersion)
      && (!depSource || q.source === depSource) ? [id] : []);
    const ids = !depSource && matching.length > 1 ? matching.filter((id) => !packages[id].source) : matching;
    assert.equal(ids.length, 1, `Cargo.lock edge ${name} -> ${ref} must name one package`);
    return ids[0];
  }) }));
}

function metadataGraph(metadata) {
  assert.ok(metadata.resolve?.nodes?.length, 'BLOCKED: cargo metadata returned no resolution');
  const ids = new Map(metadata.packages.map((p, id) => [p.id, id]));
  const nodes = new Map(metadata.resolve.nodes.map((node) => [node.id, node]));
  return metadata.packages.map((p) => {
    const node = nodes.get(p.id);
    assert.ok(node, `cargo metadata has no resolve node for ${p.name}`);
    return { name: p.name, version: p.version, deps: node.deps
      .filter((dep) => dep.dep_kinds.some((kind) => kind.kind !== 'dev'))
      .map((dep) => {
        assert.ok(ids.has(dep.pkg), `cargo metadata omits package ${dep.name}`);
        return ids.get(dep.pkg);
      }) };
  });
}

function routesTo(graph, names) {
  const queue = graph.flatMap((p, id) => p.name === names[0] ? [{ id, matched: 1, route: [id] }] : []);
  const seen = new Set();
  const ends = new Map();
  while (queue.length) {
    const { id, matched, route } = queue.shift();
    if (matched === names.length) {
      if (!ends.has(id)) ends.set(id, route);
      continue;
    }
    for (const dep of graph[id].deps) {
      const next = matched + Number(graph[dep].name === names[matched]);
      const key = `${dep}:${next}`;
      if (seen.has(key)) continue;
      seen.add(key);
      queue.push({ id: dep, matched: next, route: [...route, dep] });
    }
  }
  return [...ends.values()];
}

function atLeast(version, floor) {
  const parts = version.match(/^(\d+)\.(\d+)\.(\d+)(-[0-9A-Za-z.-]+)?(?:\+[0-9A-Za-z.-]+)?$/);
  assert.ok(parts, `unreadable Cargo version: ${version}`);
  const want = floor.split('.').map(Number);
  for (let i = 0; i < 3; i++) {
    if (Number(parts[i + 1]) !== want[i]) return Number(parts[i + 1]) > want[i];
  }
  return !parts[4];
}

const named = (graph, route) => route.map((id) => `${graph[id].name}@${graph[id].version}`).join(' -> ');

function affected(graph, rule) {
  if (!rule.root) return graph.filter((p) => p.name === rule.crate).map((p) => ({ version: p.version, route: `${p.name}@${p.version}` }));
  assert.ok(graph.some((p) => p.name === rule.root), `INVALID: ${rule.root} is not in the graph read for ${label(rule)}`);
  return routesTo(graph, [rule.root, rule.via.name, rule.crate])
    .map((route) => ({ version: graph[route.at(-1)].version, route: named(graph, route) }));
}

const problems = (graph, rule) => affected(graph, rule).filter(({ version }) => !atLeast(version, rule.floor))
  .map(({ version, route }) => `${label(rule)}: locked ${version}, requires >= ${rule.floor}; ${route}`);

function plant(graph, rule, version) {
  const copy = structuredClone(graph);
  const crate = copy.push({ name: rule.crate, version, deps: [] }) - 1;
  if (!rule.root) return copy;
  const via = copy.push({ name: rule.via.name, version: rule.via.version, deps: [crate] }) - 1;
  const root = copy.findIndex((p) => p.name === rule.root);
  assert.ok(root >= 0, `cannot plant ${chain(rule)}: ${rule.root} is not in the lock`);
  copy[root].deps.push(via);
  return copy;
}

for (const rule of RULES) {
  const scope = rule.root
    ? `${rule.crate} on every locked ${chain(rule)} path is at least ${rule.floor}, and a path the lock no longer holds passes`
    : `every ${rule.crate} in the root lock is at least ${rule.floor}, and none locked passes`;
  test(`${AC1}: ${scope}`, (t) => {
    const graph = readLock(rule.workspace);
    assert.deepEqual(problems(graph, rule), [], 'locked affected paths must use the fixed release');
    const found = affected(graph, rule).map(({ route }) => route);
    t.diagnostic(`${relative(ROOT, join(rule.workspace, 'Cargo.lock'))}: ${found.join('; ') || `no ${rule.root ? chain(rule) : rule.crate} locked`}`);
  });

  const planted = rule.root ? `${chain(rule)} ${rule.old} path` : `${rule.crate} ${rule.old}`;
  test(`${AC1}: a planted ${planted} fails naming ${rule.crate} and ${rule.advisories.join(', ')}`, (t) => {
    const graph = readLock(rule.workspace);
    assert.deepEqual(problems(plant(graph, rule, rule.floor), rule), [], `a planted ${rule.crate} ${rule.floor} must pass`);
    const errors = problems(plant(graph, rule, rule.old), rule);
    assert.equal(errors.length, 1, `planted ${rule.crate} ${rule.old} was not reported exactly once: ${errors.join('; ')}`);
    assert.ok(errors[0].startsWith(`${label(rule)}: locked ${rule.old}, requires >= ${rule.floor};`), errors[0]);
    for (const advisory of rule.advisories) assert.ok(errors[0].includes(advisory), errors[0]);
    t.diagnostic(errors[0]);
  });
}

test(`${AC1}: Cargo resolves offline and locked, with fixed versions wherever the crates are on a resolved path`, (t) => {
  for (const dir of WORKSPACES) {
    const lock = join(dir, 'Cargo.lock');
    const before = readFileSync(lock);
    const result = spawnSync('cargo', ['metadata', '--format-version', '1', '--locked', '--offline', '--manifest-path', join(dir, 'Cargo.toml')], {
      cwd: dir, encoding: 'utf8', timeout: 120_000, maxBuffer: 128 * 1024 * 1024,
      env: { ...process.env, CARGO_NET_OFFLINE: 'true', RUSTUP_AUTO_INSTALL: '0' },
    });
    assert.ifError(result.error && new Error(`BLOCKED: cargo metadata could not run in ${relative(ROOT, dir) || '.'} (${result.error.code ?? 'unknown'})`));
    assert.deepEqual(readFileSync(lock), before, `locked resolution must not rewrite ${relative(ROOT, lock)}`);
    assert.equal(result.status, 0, `offline locked resolution failed in ${relative(ROOT, dir) || '.'}\n${redact(result.stderr)}`);
    const graph = metadataGraph(JSON.parse(result.stdout));
    for (const rule of RULES.filter((r) => r.workspace === dir)) {
      assert.deepEqual(problems(graph, rule), [], 'resolved affected paths must use the fixed release');
      t.diagnostic(`${relative(ROOT, dir) || '.'} ${rule.crate}: ${affected(graph, rule).map(({ route }) => route).join('; ') || 'not on a resolved path'}`);
    }
  }
});

const CONFIGS = ['.cargo/audit.toml', '.cargo/deny.toml', 'audit.toml', 'deny.toml', '.deny.toml', '.config/deny.toml'];
const activeToml = (text) => text.replace(/"(?:[^"\\]|\\.)*"|'[^']*'|#[^\n]*/g, (token) => token.startsWith('#') ? '' : token);
const suppressed = (text) => RULES.flatMap((rule) => rule.advisories.filter((advisory) => activeToml(text).includes(advisory))
  .map((advisory) => `${rule.crate} ${advisory}`));

test(`${AC3}: no audit or deny config ignores RUSTSEC-2026-0194, RUSTSEC-2026-0195, RUSTSEC-2026-0235 or the RSA advisory`, (t) => {
  const present = CONFIGS.filter((file) => existsSync(join(ROOT, file)));
  for (const file of present) {
    assert.deepEqual(suppressed(readFileSync(join(ROOT, file), 'utf8')), [], `${file} still suppresses an advisory #2359 resolves`);
  }
  t.diagnostic(`configs read: ${present.join(', ') || 'none present'}; #2298's advisory check is not read here`);
});

test(`${AC3}: a planted ignore of each advisory fails, and a commented one passes`, () => {
  for (const rule of RULES) for (const advisory of rule.advisories) {
    assert.deepEqual(suppressed(`[advisories]\nignore = ["${advisory}"]\n`), [`${rule.crate} ${advisory}`]);
    assert.deepEqual(suppressed(`[advisories]\n# ignore = ["${advisory}"]\nignore = []\n`), []);
  }
});
