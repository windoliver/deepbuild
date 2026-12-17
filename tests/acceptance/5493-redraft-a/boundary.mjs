import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, posix } from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';
import { graph, imports, snapshot } from '../1687/ac3-redraft/graph.mjs';

export const root = fileURLToPath(new URL('../../../', import.meta.url));
const PROVIDERS = ['@deepbuild/github', '@deepbuild/otlp', '@deepbuild/checks-command', '@deepbuild/checks-review'];
const LAZY_PROVIDERS = ['@deepbuild/checks-command', '@deepbuild/checks-review'];
const SOURCE_CORE = 'packages/hub/src/core.ts';
const EMITTED_CORE = 'packages/hub/dist/core.js';
const COMPOSITION = /^packages\/hub\/(src|dist)\/hub-runtime\.[jt]s$/;
const EXTENSION_HOST = 'packages/extension-host/';
const folderOf = (name) => `packages/${name.slice('@deepbuild/'.length)}/`;
const isProvider = (file) => PROVIDERS.some((name) => file.startsWith(folderOf(name)));
const namesProvider = (spec) => PROVIDERS.some((name) => spec === name || spec.startsWith(`${name}/`));
const short = (file) => file.replace(/^packages\/hub\/(src|dist)\//, '');
const CLEAR = { routes: [], computed: [], unresolved: [] };

function reachFrom(start, edges, unresolved, computed) {
  const out = new Map();
  for (const edge of edges) out.set(edge.from, [...(out.get(edge.from) ?? []), edge]);
  const via = new Map([[start, undefined]]);
  const path = (file) => (file === undefined ? [] : [...path(via.get(file)), short(file)]);
  const routes = new Set();
  for (const file of via.keys()) {
    for (const edge of out.get(file) ?? []) {
      if (isProvider(edge.to)) routes.add([...path(file), edge.spec].join(' > '));
      else if (!via.has(edge.to)) via.set(edge.to, file);
    }
  }
  return {
    routes: [...routes].sort(),
    computed: computed.filter((site) => via.has(site.from) && !site.from.startsWith(EXTENSION_HOST)).map((site) => `${site.from}:${site.line} ${site.expression}`).sort(),
    unresolved: unresolved.filter((row) => via.has(row.from)).map((row) => `${row.from}:${row.line} ${row.spec}`).sort(),
  };
}

export function sourceReach(source = snapshot(root)) {
  if (!source.texts.has(SOURCE_CORE)) return { ...CLEAR, unresolved: [`${SOURCE_CORE} is missing`] };
  const found = graph(source);
  return reachFrom(SOURCE_CORE, found.edges, found.unresolved, found.unknown);
}

export const readBuilt = (file) => (existsSync(join(root, file)) ? readFileSync(join(root, file), 'utf8') : undefined);
const RUNTIME_CONDITIONS = new Set(['node', 'import', 'module-sync', 'default']);
function runtimeTarget(entry) {
  if (typeof entry === 'string') return entry;
  if (!entry || typeof entry !== 'object') return undefined;
  for (const [condition, value] of Object.entries(entry)) {
    const found = RUNTIME_CONDITIONS.has(condition) ? runtimeTarget(value) : undefined;
    if (found) return found;
  }
  return undefined;
}
function workspacePackages() {
  const found = new Map();
  for (const dir of readdirSync(join(root, 'packages'))) {
    const manifest = join(root, 'packages', dir, 'package.json');
    if (existsSync(manifest)) {
      const value = JSON.parse(readFileSync(manifest, 'utf8'));
      found.set(value.name, { dir: `packages/${dir}`, exports: value.exports, main: value.main });
    }
  }
  return found;
}

export function emittedReach(read = readBuilt) {
  if (read(EMITTED_CORE) === undefined) return { ...CLEAR, unresolved: [`${EMITTED_CORE} is not built`] };
  const packages = workspacePackages();
  const found = (at) => (at && (isProvider(at) || read(at) !== undefined) ? at : undefined);
  const resolve = (from, spec) => {
    if (spec.startsWith('.')) return found(posix.join(posix.dirname(from), spec));
    const name = spec.split('/').slice(0, spec.startsWith('@') ? 2 : 1).join('/');
    const pkg = packages.get(name);
    if (!pkg) return name.startsWith('@deepbuild/') ? undefined : 'external';
    if (isProvider(`${pkg.dir}/`)) return `${pkg.dir}/`;
    const sub = spec === name ? '.' : `.${spec.slice(name.length)}`;
    const subpaths = pkg.exports && typeof pkg.exports === 'object' && Object.keys(pkg.exports).some((key) => key.startsWith('.'));
    const target = runtimeTarget(subpaths ? pkg.exports[sub] : sub === '.' ? pkg.exports ?? pkg.main ?? './index.js' : undefined);
    return found(target && posix.join(pkg.dir, target));
  };
  const edges = [], unresolved = [], computed = [];
  const pending = [EMITTED_CORE], seen = new Set(pending);
  while (pending.length) {
    const file = pending.pop();
    const parsed = imports(file, read(file));
    computed.push(...parsed.unknown);
    for (const edge of parsed.edges) {
      const to = resolve(file, edge.spec);
      if (to === undefined) unresolved.push({ from: file, ...edge });
      else if (to !== 'external') {
        edges.push({ from: file, ...edge, to });
        if (!seen.has(to) && !isProvider(to) && /\.[cm]?js$/.test(to)) { seen.add(to); pending.push(to); }
      }
    }
  }
  return reachFrom(EMITTED_CORE, edges, unresolved, computed);
}

export function holdsBoundary({ source, emitted }) {
  assert.deepEqual([...source.unresolved, ...emitted.unresolved], [], 'BLOCKED: the core cannot be read whole in source or emitted JavaScript');
  assert.deepEqual({ source, emitted }, { source: CLEAR, emitted: CLEAR }, 'AC1: the hub core still reaches a forge, telemetry, command or review provider');
}

function withoutProviderImports(file, text) {
  const source = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true);
  const cuts = [];
  const visit = (node) => {
    const literal = ts.isImportDeclaration(node) || ts.isExportDeclaration(node) ? node.moduleSpecifier
      : ts.isCallExpression(node) && node.expression.kind === ts.SyntaxKind.ImportKeyword ? node.arguments[0]
        : ts.isImportTypeNode(node) && ts.isLiteralTypeNode(node.argument) ? node.argument.literal : undefined;
    if (literal && ts.isStringLiteralLike(literal) && namesProvider(literal.text)) {
      cuts.push([node.getStart(source), node.getEnd(), ts.isCallExpression(node) ? 'Promise.resolve({})' : ts.isImportTypeNode(node) ? 'unknown' : '']);
    } else ts.forEachChild(node, visit);
  };
  visit(source);
  return cuts.sort((a, b) => b[0] - a[0]).reduce((out, [start, end, put]) => out.slice(0, start) + put + out.slice(end), text);
}

export function repairedSource(source = snapshot(root)) {
  const texts = new Map([...source.texts].map(([file, text]) => [file,
    file.startsWith('packages/hub/src/') && !COMPOSITION.test(file) ? withoutProviderImports(file, text) : text]));
  return { paths: source.paths, texts };
}

export function repairedBuilt(read = readBuilt) {
  const cache = new Map();
  return (file) => {
    if (!cache.has(file)) {
      const text = read(file);
      cache.set(file, text !== undefined && file.startsWith('packages/hub/dist/') && file.endsWith('.js') && !COMPOSITION.test(file) ? withoutProviderImports(file, text) : text);
    }
    return cache.get(file);
  };
}

export function planted(base, overrides) {
  return { paths: new Set([...base.paths, ...Object.keys(overrides)]), texts: new Map([...base.texts, ...Object.entries(overrides)]) };
}

function readyLine(hub) {
  return new Promise((resolve, reject) => {
    let buffer = '', errors = '';
    const timer = setTimeout(() => reject(Error(`BLOCKED: no ready line within 120 s: ${errors.slice(-2000)}`)), 120_000);
    hub.stderr.setEncoding('utf8').on('data', (chunk) => { errors += chunk; });
    hub.on('exit', (code) => { clearTimeout(timer); reject(Error(`BLOCKED: the hub exited ${code} before its ready line: ${errors.slice(-2000)}`)); });
    hub.stdout.setEncoding('utf8').on('data', (chunk) => {
      buffer += chunk;
      for (let end = buffer.indexOf('\n'); end >= 0; end = buffer.indexOf('\n')) {
        const line = buffer.slice(0, end);
        buffer = buffer.slice(end + 1);
        if (/^\{.*"ready":true/.test(line)) { clearTimeout(timer); resolve(JSON.parse(line)); return; }
      }
    });
  });
}

async function stop(hub) {
  if (hub.exitCode !== null || hub.signalCode !== null) return;
  const exited = new Promise((done) => hub.once('exit', done));
  hub.kill('SIGTERM');
  const forced = setTimeout(() => hub.kill('SIGKILL'), 15_000);
  await exited;
  clearTimeout(forced);
}

async function loadedAtReady(extraImports = []) {
  const home = realpathSync(mkdtempSync(join(tmpdir(), 'deep-5493-')));
  const log = join(home, 'loads.jsonl');
  mkdirSync(join(home, '.deepbuild'), { mode: 0o700 });
  copyFileSync(join(root, 'crates/deep-hook/default-rules.json'), join(home, '.deepbuild', 'rules.json'));
  const env = Object.fromEntries(Object.entries(process.env).filter(([key]) => !key.startsWith('DEEP_') && key !== 'NODE_OPTIONS'));
  const preload = [new URL('./record-loads.mjs', import.meta.url), ...extraImports].map((url) => `--import=${fileURLToPath(url)}`).join(' ');
  const hub = spawn(process.execPath, [join(root, 'packages/cli/dist/main.js'), 'hub', 'run'], {
    cwd: home, env: { ...env, HOME: home, NODE_OPTIONS: preload, ACCEPTANCE_5493_LOADS: log }, stdio: ['ignore', 'pipe', 'pipe'],
  });
  try {
    const ready = await readyLine(hub);
    assert.equal(ready.pid, hub.pid, 'BLOCKED: the ready line names another process');
    const rows = readFileSync(log, 'utf8').trim().split('\n').map((line) => JSON.parse(line));
    return rows.filter((row) => row.pid === hub.pid && row.url.startsWith('file:')).map((row) => posix.relative(root, fileURLToPath(row.url)));
  } finally {
    await stop(hub);
    rmSync(home, { recursive: true, force: true });
  }
}

export async function holdsLazyStartup(extraImports) {
  const loaded = await loadedAtReady(extraImports);
  const unseen = [EMITTED_CORE, 'packages/hub/dist/hub-runtime.js'].filter((file) => !loaded.includes(file));
  assert.deepEqual(unseen, [], 'BLOCKED: the load record does not show the core and its composition starting');
  const atReady = PROVIDERS.filter((name) => loaded.some((file) => file.startsWith(folderOf(name))));
  assert.deepEqual(atReady.filter((name) => LAZY_PROVIDERS.includes(name)), [], 'AC1: hub startup loads a provider before anything needs it');
  return atReady;
}
