import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { posix } from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';
import { graph, imports, snapshot, syntaxDigest } from '../1687/ac3-redraft/graph.mjs';

export const ROOT = fileURLToPath(new URL('../../../', import.meta.url));
export const review = JSON.parse(readFileSync(new URL('./review.json', import.meta.url), 'utf8'));
export const ISSUE_CORE = 'packages/hub/src/core.ts';
export const PROVIDERS = ['github', 'otlp', 'checks-command', 'checks-review'];

export const packageOf = (file) => file.match(/^packages\/([^/]+)\//)?.[1];
export const roleOf = (file) => review.packages[packageOf(file)]?.role;
const rootRoles = new Set(['core', 'trusted-ring']);

export function readTree(root = ROOT) {
  return snapshot(root);
}

export function withFile(tree, file, text) {
  return { paths: new Set([...tree.paths, file]), texts: new Map([...tree.texts, [file, text]]) };
}

export function rewriteSpecifiers(tree, files, names, to) {
  const pattern = new RegExp(`(['"])@deepbuild/(?:${names.join('|')})(?:/[^'"]*)?\\1`, 'g');
  const texts = new Map(tree.texts);
  for (const file of files) if (texts.has(file)) texts.set(file, texts.get(file).replace(pattern, `'${to}'`));
  return { paths: tree.paths, texts };
}

function reach(nodes, edges, roots, forbidden) {
  const out = new Map();
  for (const edge of edges) out.set(edge.from, [...(out.get(edge.from) ?? []), edge]);
  const via = new Map(roots.map((file) => [file, null]));
  const pending = [...roots];
  const crossings = [];
  while (pending.length) {
    const at = pending.shift();
    for (const edge of out.get(at) ?? []) {
      if (forbidden(edge.to)) crossings.push(edge);
      else if (!via.has(edge.to)) { via.set(edge.to, edge.from); pending.push(edge.to); }
    }
  }
  const chain = (file) => { const steps = []; for (let at = file; at; at = via.get(at)) steps.unshift(at); return steps.join(' > '); };
  return { closure: new Set(via.keys()), crossings: crossings.map((edge) => ({ ...edge, chain: chain(edge.from) })) };
}

export function sourceBoundary(tree) {
  const value = graph(tree);
  if (!value.nodes.has(ISSUE_CORE)) throw Error(`BLOCKED: ${ISSUE_CORE}, the issue's core, is missing`);
  const roots = [...value.nodes].filter((file) => rootRoles.has(roleOf(file)) || file === ISSUE_CORE).sort();
  const { closure, crossings } = reach(value.nodes, value.edges, roots, (file) => roleOf(file) === 'extension');
  return {
    graph: value, closure,
    violations: crossings.map((e) => `${e.from} -> ${e.to} (${e.runtime ? 'runtime' : 'type'} '${e.spec}', via ${e.chain})`).sort(),
    unresolved: value.unresolved.map((e) => `${e.from}: '${e.spec}'`),
  };
}

const emittedFile = (file) => /^packages\/[^/]+\/dist\/.*\.(?:m?js)$/.test(file) && !/\.d\.m?ts$/.test(file);

export function readEmitted(root = ROOT) {
  const texts = new Map();
  const manifests = new Map();
  for (const name of readdirSync(`${root}/packages`)) {
    const manifest = `${root}/packages/${name}/package.json`;
    if (existsSync(manifest)) manifests.set(name, JSON.parse(readFileSync(manifest, 'utf8')));
    const walk = (dir) => {
      if (!existsSync(`${root}/${dir}`)) return;
      for (const entry of readdirSync(`${root}/${dir}`, { withFileTypes: true })) {
        const at = `${dir}/${entry.name}`;
        if (entry.isDirectory()) walk(at);
        else if (emittedFile(at)) texts.set(at, readFileSync(`${root}/${at}`, 'utf8'));
      }
    };
    walk(`packages/${name}/dist`);
  }
  return { root, texts, manifests };
}

const pick = (entry) => {
  if (typeof entry === 'string') return entry;
  if (!entry || Array.isArray(entry)) return null;
  for (const key of ['node', 'import', 'default']) { const found = pick(entry[key]); if (found) return found; }
  return null;
};

export function emittedBoundary(built) {
  const byName = new Map([...built.manifests].map(([dir, value]) => [value.name, { dir, value }]));
  const resolve = (from, spec) => {
    if (spec.startsWith('.')) return posix.normalize(posix.join(posix.dirname(from), spec));
    const owner = [...byName.keys()].find((name) => spec === name || spec.startsWith(`${name}/`));
    if (!owner) return spec.startsWith('@deepbuild/') ? undefined : 'external';
    const { dir, value } = byName.get(owner);
    const sub = spec === owner ? '.' : `.${spec.slice(owner.length)}`;
    const exported = value.exports && typeof value.exports === 'object' && Object.keys(value.exports).some((k) => k.startsWith('.')) ? value.exports[sub] : sub === '.' ? value.exports ?? value.main : null;
    const path = pick(exported);
    return path ? posix.normalize(posix.join(`packages/${dir}`, path)) : undefined;
  };
  const issueCore = 'packages/hub/dist/core.js';
  if (!built.texts.has(issueCore)) throw Error(`BLOCKED: ${issueCore} is not built; build @deepbuild/hub first`);
  const coreDirs = Object.entries(review.packages).filter(([, p]) => rootRoles.has(p.role)).map(([name]) => name);
  const unbuilt = coreDirs.filter((name) => built.manifests.has(name) && ![...built.texts.keys()].some((f) => f.startsWith(`packages/${name}/dist/`)));
  if (unbuilt.length) throw Error(`BLOCKED: core packages with no dist: ${unbuilt.join(', ')}`);
  const edges = [], unresolved = [], computed = [];
  const texts = new Map(built.texts);
  const pending = [...texts.keys()];
  while (pending.length) {
    const file = pending.shift();
    const parsed = imports(file, texts.get(file));
    computed.push(...parsed.unknown.map((u) => ({ ...u })));
    for (const edge of parsed.edges) {
      const to = resolve(file, edge.spec);
      if (to === 'external') continue;
      if (!to) { unresolved.push(`${file}: '${edge.spec}'`); continue; }
      edges.push({ from: file, to, spec: edge.spec, runtime: true });
      if (!texts.has(to) && /\.m?js$/.test(to) && roleOf(to) !== 'extension' && existsSync(`${built.root}/${to}`)) {
        texts.set(to, readFileSync(`${built.root}/${to}`, 'utf8'));
        pending.push(to);
      }
    }
  }
  const roots = [issueCore, ...[...built.texts.keys()].filter((f) => coreDirs.includes(packageOf(f)))].sort();
  const { closure, crossings } = reach(new Set(texts.keys()), edges, roots, (file) => roleOf(file) === 'extension');
  const missing = edges.filter((e) => closure.has(e.from) && roleOf(e.to) !== 'extension' && !texts.has(e.to) && /\.m?js$/.test(e.to)).map((e) => `${e.from} -> ${e.to}`);
  return {
    closure,
    violations: crossings.map((e) => `${e.from} -> ${e.to} ('${e.spec}', via ${e.chain})`).sort(),
    unresolved: unresolved.filter((u) => closure.has(u.split(':')[0])),
    missing: [...new Set(missing)].sort(),
    computed: computed.filter((u) => closure.has(u.from) && roleOf(u.from) !== 'core').map((u) => `${u.from}:${u.line} ${u.expression}`),
  };
}

export function staleEmitted(root, closure) {
  const stale = [];
  for (const file of closure) {
    if (!file.startsWith('packages/hub/dist/')) continue;
    const source = file.replace('/dist/', '/src/').replace(/\.js$/, '.ts');
    if (existsSync(`${root}/${source}`) && statSync(`${root}/${source}`).mtimeMs > statSync(`${root}/${file}`).mtimeMs) stale.push(source);
  }
  return stale.sort();
}

function declares(node, name) {
  const bound = (n) => {
    if (!n) return false;
    if (ts.isIdentifier(n)) return n.text === name;
    if (ts.isObjectBindingPattern(n) || ts.isArrayBindingPattern(n)) return n.elements.some((e) => !ts.isOmittedExpression(e) && bound(e.name));
    return false;
  };
  if (ts.isFunctionLike(node)) return node.parameters.some((p) => bound(p.name)) || (node.name && ts.isIdentifier(node.name) && node.name.text === name && !ts.isFunctionDeclaration(node));
  if (ts.isForOfStatement(node) || ts.isForInStatement(node) || ts.isForStatement(node)) {
    const init = node.initializer;
    return Boolean(init && ts.isVariableDeclarationList(init) && init.declarations.some((d) => bound(d.name)));
  }
  if (ts.isCatchClause(node)) return bound(node.variableDeclaration?.name);
  if (ts.isBlock(node) || ts.isCaseClause(node) || ts.isDefaultClause(node) || ts.isModuleBlock(node)) {
    return node.statements.some((s) => (ts.isVariableStatement(s) && s.declarationList.declarations.some((d) => bound(d.name)))
      || ((ts.isFunctionDeclaration(s) || ts.isClassDeclaration(s)) && s.name?.text === name));
  }
  return false;
}

function inputScope(call, source) {
  const names = new Set();
  const collect = (n) => {
    if (ts.isIdentifier(n) && !(ts.isPropertyAccessExpression(n.parent) && n.parent.name === n) && !(ts.isPropertyAssignment(n.parent) && n.parent.name === n)) names.add(n.text);
    ts.forEachChild(n, collect);
  };
  call.arguments.forEach(collect);
  let scope = call;
  for (const name of names) {
    for (let at = call.parent; at && !ts.isSourceFile(at); at = at.parent) {
      if (declares(at, name)) { if (at.pos <= scope.pos && at.end >= scope.end) scope = at; break; }
    }
  }
  if (ts.isBlock(scope) && !ts.isFunctionLike(scope.parent)) scope = scope.parent;
  return scope;
}

export function loaderSites(tree) {
  const sites = [];
  for (const file of graph(tree).nodes) {
    const source = ts.createSourceFile(file, tree.texts.get(file), ts.ScriptTarget.Latest, true);
    const visit = (node) => {
      if (ts.isCallExpression(node) && node.expression.kind === ts.SyntaxKind.ImportKeyword && !(node.arguments[0] && ts.isStringLiteralLike(node.arguments[0]))) {
        const scope = inputScope(node, source);
        sites.push({ file, expression: node.getText(source), expressionDigest: syntaxDigest(node), inputKind: ts.SyntaxKind[scope.kind], inputDigest: syntaxDigest(scope),
          line: source.getLineAndCharacterOfPosition(node.getStart(source)).line + 1 });
      }
      ts.forEachChild(node, visit);
    };
    visit(source);
  }
  return sites.sort((a, b) => `${a.file}:${a.expressionDigest}:${a.inputDigest}`.localeCompare(`${b.file}:${b.expressionDigest}:${b.inputDigest}`));
}

export function feeds(tree) {
  const found = Object.fromEntries(Object.keys(review.feeds).map((name) => [name, []]));
  const patterns = Object.entries(review.feeds).map(([name, feed]) => [name, new RegExp(feed.match)]);
  for (const file of graph(tree).nodes) {
    const source = ts.createSourceFile(file, tree.texts.get(file), ts.ScriptTarget.Latest, true);
    const visit = (node) => {
      const text = ts.isCallExpression(node) ? `call ${node.expression.getText(source)}` : ts.isPropertyAccessExpression(node) ? `read ${node.getText(source)}` : undefined;
      if (text) for (const [name, pattern] of patterns) if (pattern.test(text)) {
        let unit = node;
        if (text.startsWith('read ')) while (unit.parent && !ts.isSourceFile(unit.parent) && !ts.isSpreadAssignment(unit) && !ts.isPropertyAssignment(unit) && !ts.isVariableDeclaration(unit) && !ts.isExpressionStatement(unit)) unit = unit.parent;
        found[name].push(`${file}:${syntaxDigest(unit)}`);
      }
      ts.forEachChild(node, visit);
    };
    visit(source);
  }
  for (const name of Object.keys(found)) found[name] = [...new Set(found[name])].sort();
  return found;
}

export function reviewProblems(tree) {
  const problems = [];
  const dirs = [...new Set([...tree.paths].map(packageOf).filter(Boolean))].sort();
  const classified = Object.keys(review.packages).sort();
  for (const name of dirs) if (!classified.includes(name)) problems.push(`unclassified package: packages/${name}`);
  for (const name of classified) if (!dirs.includes(name)) problems.push(`reviewed package no longer in the tree: packages/${name}`);
  const key = (s) => `${s.file} ${s.expressionDigest} ${s.inputDigest}`;
  const actual = loaderSites(tree);
  const reviewed = new Map(review.loaders.map((l) => [key(l), l]));
  for (const site of actual) if (!reviewed.has(key(site))) problems.push(`unreviewed or changed loader input: ${site.file}:${site.line} ${site.expression}`);
  for (const loader of review.loaders) if (!actual.some((s) => key(s) === key(loader))) problems.push(`reviewed loader missing or changed: ${loader.file} ${loader.expression}`);
  const now = feeds(tree);
  for (const [name, feed] of Object.entries(review.feeds)) {
    if (JSON.stringify(now[name]) !== JSON.stringify(feed.sites)) problems.push(`loader input feed changed: ${name} (${feed.match}): reviewed ${JSON.stringify(feed.sites)}, now ${JSON.stringify(now[name])}`);
  }
  const { closure, graph: value } = sourceBoundary(tree);
  for (const loader of review.loaders) {
    if (loader.mustStayOutsideCore && closure.has(loader.file)) problems.push(`${loader.kind} loader is reachable from the core: ${loader.file}`);
    if (loader.neverImported && value.edges.some((e) => e.to === loader.file)) problems.push(`${loader.kind} loader's module is imported: ${loader.file}`);
  }
  return problems;
}
