import { posix } from 'node:path';
import ts from 'typescript';
import { corePackages } from '../1687/ac3-redraft/graph.mjs';

const MODULE = new Set(['node:module', 'module']);
const PROCESS = new Set(['node:process', 'process']);

const lineOf = (source, node) => source.getLineAndCharacterOfPosition(node.getStart(source)).line + 1;

function bindings(source) {
  const makers = new Set(), spaces = new Set(), envs = new Set(), imported = new Map();
  for (const statement of source.statements) {
    if (!ts.isImportDeclaration(statement) || !ts.isStringLiteralLike(statement.moduleSpecifier)) continue;
    const spec = statement.moduleSpecifier.text, clause = statement.importClause;
    if (!clause) continue;
    if (MODULE.has(spec)) {
      if (clause.name) spaces.add(clause.name.text);
      const named = clause.namedBindings;
      if (named && ts.isNamespaceImport(named)) spaces.add(named.name.text);
      if (named && ts.isNamedImports(named)) for (const element of named.elements) if ((element.propertyName ?? element.name).text === 'createRequire') makers.add(element.name.text);
    } else if (PROCESS.has(spec)) {
      const named = clause.namedBindings;
      if (named && ts.isNamedImports(named)) for (const element of named.elements) if ((element.propertyName ?? element.name).text === 'env') envs.add(element.name.text);
    } else if (spec.startsWith('.')) {
      const named = clause.namedBindings;
      if (named && ts.isNamedImports(named)) for (const element of named.elements) imported.set(element.name.text, { spec, name: (element.propertyName ?? element.name).text });
    }
  }
  return { makers, spaces, envs, imported };
}

const isMaker = (node, { makers, spaces }) => (ts.isIdentifier(node) && makers.has(node.text))
  || (ts.isPropertyAccessExpression(node) && node.name.text === 'createRequire' && ts.isIdentifier(node.expression) && spaces.has(node.expression.text));
const isMakerCall = (node, names) => ts.isCallExpression(node) && isMaker(node.expression, names);

export function loadsIn(file, text) {
  const source = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true);
  const names = bindings(source);
  const requires = new Set(['require']);
  const collect = (node) => {
    if (ts.isVariableDeclaration(node) && ts.isIdentifier(node.name) && node.initializer && isMakerCall(node.initializer, names)) requires.add(node.name.text);
    ts.forEachChild(node, collect);
  };
  collect(source);
  const found = [];
  const visit = (node) => {
    if (ts.isCallExpression(node)) {
      const callee = node.expression;
      let kind = null;
      if (callee.kind === ts.SyntaxKind.ImportKeyword) kind = 'import';
      else if (isMakerCall(callee, names)) kind = 'createRequire';
      else if (ts.isIdentifier(callee) && requires.has(callee.text)) kind = callee.text === 'require' ? 'require' : 'createRequire';
      if (kind) {
        const argument = node.arguments[0];
        found.push({ file, line: lineOf(source, node), kind, expression: node.getText(source), literal: Boolean(argument && ts.isStringLiteralLike(argument)), argument, source });
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(source);
  return { source, names, found };
}

const relative = (from, spec, paths) => {
  const at = posix.normalize(posix.join(posix.dirname(from), spec)).replace(/^(packages\/[^/]+)\/dist\//, '$1/src/');
  const stem = at.replace(/\.[cm]?js$/, '');
  return [at, ...['.ts', '.mts', '.cts', '.tsx', '.mjs', '.cjs', '.js'].map((ext) => stem + ext), ...['.ts', '.mts', '.js', '.mjs'].map((ext) => `${at}/index${ext}`)].find((candidate) => paths.has(candidate));
};

export function envNamed(tree, file, expression, seen = new Set()) {
  const { source, names } = loadsIn(file, tree.texts.get(file));
  const declared = (name) => {
    const values = [];
    const visit = (node) => {
      if (ts.isVariableDeclaration(node) && node.initializer) {
        const bound = [];
        const gather = (binding) => { if (ts.isIdentifier(binding)) bound.push(binding.text); else for (const element of binding.elements) if (!ts.isOmittedExpression(element)) gather(element.name); };
        gather(node.name);
        if (bound.includes(name)) values.push(node.initializer);
      }
      if (ts.isParameter(node) && ts.isIdentifier(node.name) && node.name.text === name && node.initializer) values.push(node.initializer);
      if (ts.isBinaryExpression(node) && node.operatorToken.kind === ts.SyntaxKind.EqualsToken && ts.isIdentifier(node.left) && node.left.text === name) values.push(node.right);
      ts.forEachChild(node, visit);
    };
    visit(source);
    return values;
  };
  const tainted = (node) => {
    if (ts.isPropertyAccessExpression(node) || ts.isElementAccessExpression(node)) {
      const text = node.expression.getText(source);
      if (text === 'process.env' || text === 'globalThis.process.env' || (ts.isIdentifier(node.expression) && names.envs.has(node.expression.text))) return true;
      if (ts.isPropertyAccessExpression(node) && node.name.text === 'env' && /^(?:globalThis\.)?process$/.test(node.expression.getText(source))) return true;
    }
    if (ts.isIdentifier(node) && !(node.parent && ts.isPropertyAccessExpression(node.parent) && node.parent.name === node)) {
      if (names.envs.has(node.text)) return true;
      const key = `${file}:${node.text}`;
      if (!seen.has(key)) {
        seen.add(key);
        if (declared(node.text).some(tainted)) return true;
        const from = names.imported.get(node.text);
        const target = from && relative(file, from.spec, tree.paths);
        if (target && tree.texts.has(target)) {
          const exported = exportedValue(tree, target, from.name);
          if (exported && envNamed(tree, target, exported, seen)) return true;
        }
      }
    }
    return ts.forEachChild(node, (child) => tainted(child) || undefined) ?? false;
  };
  return tainted(expression);
}

function exportedValue(tree, file, name) {
  const { source } = loadsIn(file, tree.texts.get(file));
  for (const statement of source.statements) {
    if (ts.isVariableStatement(statement)) for (const declaration of statement.declarationList.declarations) {
      if (ts.isIdentifier(declaration.name) && declaration.name.text === name && declaration.initializer) return declaration.initializer;
    }
    if (ts.isFunctionDeclaration(statement) && statement.name?.text === name) return statement;
  }
  return null;
}

export function coreClosure(value) {
  const pending = [...value.nodes].filter((file) => corePackages.has(file.split('/')[1]) || file === 'packages/hub/src/core.ts');
  const adjacency = new Map();
  for (const edge of value.edges) adjacency.set(edge.from, [...adjacency.get(edge.from) ?? [], edge.to]);
  const seen = new Set();
  while (pending.length) {
    const at = pending.pop();
    if (seen.has(at)) continue;
    seen.add(at);
    pending.push(...adjacency.get(at) ?? []);
  }
  return seen;
}
