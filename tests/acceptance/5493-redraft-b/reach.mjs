import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { join, posix } from 'node:path';
import { pathToFileURL } from 'node:url';
import { extensionPackages, graph, imports } from '../1687/ac3-redraft/graph.mjs';

export const CORE = 'packages/hub/src/core.ts';
export const BUILT_CORE = 'packages/hub/dist/core.js';
export const PROVIDERS = ['github', 'otlp', 'checks-command', 'checks-review'];
const EXTENSIONS = new Set([...extensionPackages, 'briefs', 'checks-exposure', 'checks', 'jobs', 'sources', 'channels']);
const RUNTIME = new Set(['node', 'import', 'module-sync', 'default']);

const packageOf = (file) => file.match(/^packages\/([^/]+)\//)?.[1];
const crossing = (from, edge, to) => ({ from, spec: edge.spec, to, package: packageOf(to) });

export function sourceReach(world) {
  const value = graph(world);
  const next = new Map();
  for (const edge of value.edges) next.set(edge.from, [...next.get(edge.from) ?? [], edge]);
  const reached = new Set(), crossings = [], pending = [CORE];
  while (pending.length) {
    const file = pending.pop();
    if (reached.has(file)) continue;
    reached.add(file);
    for (const edge of next.get(file) ?? []) {
      if (EXTENSIONS.has(packageOf(edge.to))) crossings.push(crossing(file, edge, edge.to));
      else pending.push(edge.to);
    }
  }
  const unresolved = value.unresolved.filter((row) => reached.has(row.from));
  return { reached, crossings, unresolved, coreFound: value.nodes.has(CORE) };
}

function manifests(read) {
  const names = new Map();
  for (const dir of readdirSync(read.root + '/packages')) {
    const text = read(`packages/${dir}/package.json`);
    if (text) names.set(JSON.parse(text).name, { dir: `packages/${dir}`, exports: JSON.parse(text).exports });
  }
  return names;
}

function runtimeEntry(entry) {
  if (typeof entry === 'string') return entry;
  if (!entry || typeof entry !== 'object' || Array.isArray(entry)) return null;
  for (const [key, value] of Object.entries(entry)) if (RUNTIME.has(key)) { const found = runtimeEntry(value); if (found) return found; }
  return null;
}

export function builtReader(root, planted = new Map()) {
  const read = (file) => planted.get(file) ?? (existsSync(join(root, file)) && statSync(join(root, file)).isFile() ? readFileSync(join(root, file), 'utf8') : undefined);
  read.root = root;
  read.has = (file) => planted.has(file) || (existsSync(join(root, file)) && statSync(join(root, file)).isFile());
  return read;
}

export function builtReach(read) {
  const packages = manifests(read);
  const resolve = (from, spec) => {
    if (spec.startsWith('.')) {
      const at = posix.normalize(posix.join(posix.dirname(from), spec));
      return [at, `${at}.js`, `${at}/index.js`].find((file) => read.has(file)) ?? at;
    }
    const name = [...packages.keys()].find((n) => spec === n || spec.startsWith(`${n}/`));
    if (!name) return spec.startsWith('@deepbuild/') ? spec : null;
    const pkg = packages.get(name);
    const sub = spec === name ? '.' : `.${spec.slice(name.length)}`;
    const exports = pkg.exports && typeof pkg.exports === 'object' && Object.keys(pkg.exports).some((k) => k.startsWith('.')) ? pkg.exports[sub] : sub === '.' ? pkg.exports : null;
    const entry = runtimeEntry(exports);
    return entry ? posix.normalize(posix.join(pkg.dir, entry)) : `${pkg.dir}/${spec}`;
  };
  const reached = new Set(), crossings = [], missing = [], pending = [BUILT_CORE];
  while (pending.length) {
    const file = pending.pop();
    if (reached.has(file)) continue;
    reached.add(file);
    const text = read(file);
    if (text === undefined) { missing.push(file); continue; }
    if (!/\.[cm]?js$/.test(file)) continue;
    for (const edge of imports(file, text).edges) {
      const to = resolve(file, edge.spec);
      if (to === null) continue;
      if (EXTENSIONS.has(packageOf(to))) crossings.push(crossing(file, edge, to));
      else pending.push(to);
    }
  }
  return { reached, crossings, missing };
}

export function staleBuilds(root, reached) {
  const mtime = (file) => statSync(join(root, file)).mtimeMs;
  const stale = [];
  for (const name of readdirSync(join(root, 'packages/hub/src'))) {
    if (!name.endsWith('.ts') || name.endsWith('.d.ts')) continue;
    const built = `packages/hub/dist/${name.replace(/\.ts$/, '.js')}`;
    if (!existsSync(join(root, built)) || mtime(built) < mtime(`packages/hub/src/${name}`)) stale.push(built);
  }
  for (const built of reached) {
    const stem = built.match(/^(packages\/[^/]+)\/dist\/(.+)\.js$/);
    if (!stem || !existsSync(join(root, built))) continue;
    const source = ['.ts', '.mts', '.js', '.mjs'].map((ext) => `${stem[1]}/src/${stem[2]}${ext}`).find((file) => existsSync(join(root, file)));
    if (source && mtime(built) < mtime(source)) stale.push(built);
  }
  return [...new Set(stale)].sort();
}

export function entryOf(root, name) {
  const pkg = JSON.parse(readFileSync(join(root, `packages/${name}/package.json`), 'utf8'));
  const entry = runtimeEntry(pkg.exports?.['.'] ?? pkg.exports ?? pkg.main);
  return join(root, `packages/${name}`, entry);
}

export async function startedModules(root, { eager = [], settleMs = 10_000, readyMs = 300_000 } = {}) {
  const home = realpathSync(mkdtempSync('/tmp/d5493-'));
  const log = join(home, 'loads.log');
  try {
    mkdirSync(join(home, '.deepbuild'));
    const logger = join(home, 'loads.mjs');
    writeFileSync(logger, `import { registerHooks } from 'node:module';\nimport { appendFileSync } from 'node:fs';\nimport { threadId } from 'node:worker_threads';\nregisterHooks({ load(url, context, next) { appendFileSync(${JSON.stringify(log)}, threadId + ' ' + url + '\\n'); return next(url, context); } });\n`);
    const preload = [`--import=${pathToFileURL(logger).href}`];
    if (eager.length) {
      const loader = join(home, 'eager.mjs');
      writeFileSync(loader, eager.map((file) => `await import(${JSON.stringify(pathToFileURL(file).href)});`).join('\n') + '\n');
      preload.push(`--import=${pathToFileURL(loader).href}`);
    }
    const env = Object.fromEntries(Object.entries(process.env).filter(([key]) => !/^(DEEP_|VITEST|NODE_OPTIONS$|NODE_TEST|OTEL_|CLAUDE_CODE_ENABLE_TELEMETRY$)/.test(key)));
    const hub = spawn(process.execPath, [join(root, 'packages/cli/dist/main.js'), 'hub', 'run'], { cwd: home, env: { ...env, HOME: home, NODE_OPTIONS: preload.join(' ') }, stdio: ['ignore', 'pipe', 'pipe'] });
    let errors = '';
    hub.stderr.on('data', (chunk) => { errors += chunk; });
    const exited = new Promise((done) => hub.once('exit', done));
    try {
      await new Promise((done, fail) => {
        let out = '';
        const timer = setTimeout(() => fail(Error(`BLOCKED: the hub was not ready within ${readyMs} ms: ${errors.slice(-1500)}`)), readyMs);
        hub.stdout.on('data', (chunk) => { out += chunk; if (/"ready":true/.test(out)) { clearTimeout(timer); done(); } });
        hub.once('exit', (code, signal) => { clearTimeout(timer); fail(Error(`BLOCKED: the hub exited before it was ready (${code ?? signal}): ${errors.slice(-1500)}`)); });
      });
      await new Promise((done) => setTimeout(done, settleMs));
      const lines = existsSync(log) ? readFileSync(log, 'utf8').split('\n').filter(Boolean) : [];
      return { loaded: [...new Set(lines.map((line) => line.slice(line.indexOf(' ') + 1)))], threads: new Set(lines.map((line) => line.slice(0, line.indexOf(' ')))).size };
    } finally {
      if (hub.exitCode === null && hub.signalCode === null) hub.kill('SIGTERM');
      await Promise.race([exited, new Promise((done) => setTimeout(done, 60_000))]);
      if (hub.exitCode === null && hub.signalCode === null) hub.kill('SIGKILL');
    }
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
}

export function loadedFrom(start, root, names) {
  const base = pathToFileURL(root).href.replace(/\/$/, '');
  return start.loaded.filter((url) => url.startsWith(`${base}/packages/`) && names.includes(packageOf(url.slice(base.length + 1))))
    .map((url) => url.slice(base.length + 1)).sort();
}
