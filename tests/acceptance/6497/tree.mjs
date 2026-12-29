import { existsSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';
import { isTestFile, listFiles, relativeImports, tagsWithImports, underTestPaths } from '../../../scripts/proof-change.mjs';

const ROOT = fileURLToPath(new URL('../../../', import.meta.url));
const TAG = /#\d+\.[0-9a-f]{8}\b/g;
const TEST_CALLS = new Set(['test', 'it', 'describe', 'suite']);
const EXTENSIONS = ['.ts', '.mts', '.cts', '.tsx', '.js', '.mjs', '.cjs', '.jsx'];
const SOURCES = [['.js', '.ts'], ['.js', '.tsx'], ['.mjs', '.mts'], ['.cjs', '.cts'], ['.jsx', '.tsx']];

const tagsInText = (text) => text.match(TAG) ?? [];
const issueOf = (tag) => tag.slice(0, tag.indexOf('.'));

const sources = new Map();
function readSource(path) {
  if (!sources.has(path)) {
    const file = join(ROOT, path);
    sources.set(path, existsSync(file) && statSync(file).isFile() ? readFileSync(file, 'utf8') : null);
  }
  return sources.get(path);
}

const resolvedPath = (path) => [
  path,
  ...SOURCES.filter(([from]) => path.endsWith(from)).map(([from, to]) => path.slice(0, -from.length) + to),
  ...EXTENSIONS.map((extension) => path + extension),
  ...EXTENSIONS.map((extension) => `${path}/index${extension}`),
].find((candidate) => readSource(candidate) !== null) ?? path;

const importedPaths = (path, text) => relativeImports(path, text).filter(underTestPaths).map(resolvedPath);

function wholeTextTags(path, seen = new Set()) {
  const source = readSource(path);
  if (source === null || seen.has(path)) return [];
  seen.add(path);
  return [...tagsInText(source), ...importedPaths(path, source).flatMap((file) => wholeTextTags(file, seen))];
}

const boundNames = (name) => (ts.isIdentifier(name) ? [name.text] : ts.isObjectBindingPattern(name) || ts.isArrayBindingPattern(name) ? name.elements.flatMap((element) => (ts.isOmittedExpression(element) ? [] : boundNames(element.name))) : []);

const modules = new Map();
function moduleOf(path) {
  if (modules.has(path)) return modules.get(path);
  const module = { path, source: readSource(path), file: null, declared: new Map(), imported: new Map(), exported: new Map(), starred: [] };
  modules.set(path, module);
  if (module.source === null) return module;
  module.file = ts.createSourceFile(path, module.source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS);
  const target = (specifier) => importedPaths(path, `from '${specifier.text}'`)[0] ?? null;
  const named = (element, from) => [element.name.text, { from, name: (element.propertyName ?? element.name).text }];
  for (const statement of module.file.statements) {
    if (ts.isVariableStatement(statement)) for (const declaration of statement.declarationList.declarations) for (const name of boundNames(declaration.name)) module.declared.set(name, declaration);
    else if ((ts.isFunctionDeclaration(statement) || ts.isClassDeclaration(statement)) && statement.name) module.declared.set(statement.name.text, statement);
    else if (ts.isImportDeclaration(statement) && statement.importClause?.namedBindings) {
      const from = target(statement.moduleSpecifier), bindings = statement.importClause.namedBindings;
      if (ts.isNamespaceImport(bindings)) module.imported.set(bindings.name.text, { from, name: '*' });
      else for (const element of bindings.elements) module.imported.set(...named(element, from));
    } else if (ts.isExportDeclaration(statement)) {
      const from = statement.moduleSpecifier ? target(statement.moduleSpecifier) : undefined;
      if (!statement.exportClause) module.starred.push(from);
      else if (ts.isNamespaceExport(statement.exportClause)) module.exported.set(statement.exportClause.name.text, { from, name: '*' });
      else for (const element of statement.exportClause.elements) module.exported.set(...named(element, from));
    }
  }
  return module;
}

function carried(module, name, seen) {
  const key = `name ${module.path} ${name}`;
  if (seen.has(key)) return [];
  seen.add(key);
  const declaration = module.declared.get(name);
  if (declaration) return ts.isVariableDeclaration(declaration) ? (declaration.initializer ? reached(module, declaration.initializer, seen) : []) : tagsInText(declaration.getText(module.file));
  const binding = module.imported.get(name);
  if (!binding?.from) return [];
  return binding.name === '*' ? wholeTextTags(binding.from) : exportCarried(moduleOf(binding.from), binding.name, seen);
}

function exportCarried(module, name, seen) {
  const key = `export ${module.path} ${name}`;
  if (seen.has(key) || module.source === null) return [];
  seen.add(key);
  const exported = module.exported.get(name);
  if (exported && exported.from === undefined) return carried(module, exported.name, seen);
  if (exported) return !exported.from ? [] : exported.name === '*' ? wholeTextTags(exported.from) : exportCarried(moduleOf(exported.from), exported.name, seen);
  if (module.declared.has(name)) return carried(module, name, seen);
  return module.starred.flatMap((from) => (from ? wholeTextTags(from) : []));
}

function reached(module, node, seen) {
  const text = node.getText(module.file);
  const found = [...tagsInText(text), ...importedPaths(module.path, text).flatMap((file) => wholeTextTags(file))];
  const visit = (child) => {
    const isPropertyName = (ts.isPropertyAccessExpression(child.parent) || ts.isPropertyAssignment(child.parent)) && child.parent.name === child;
    if (ts.isIdentifier(child) && !isPropertyName) found.push(...carried(module, child.text, seen));
    ts.forEachChild(child, visit);
  };
  visit(node);
  return found;
}

const calleeRoot = (node) => (ts.isCallExpression(node) || ts.isPropertyAccessExpression(node) ? calleeRoot(node.expression) : node);

function testNames(module) {
  const found = [];
  const visit = (node) => {
    if (ts.isCallExpression(node) && node.arguments.length) {
      const root = calleeRoot(node.expression);
      if (ts.isIdentifier(root) && TEST_CALLS.has(root.text)) found.push(node.arguments[0]);
    }
    ts.forEachChild(node, visit);
  };
  visit(module.file);
  return found;
}

export function taggedTestsAcrossTheTree() {
  const mismatches = [], throughImports = [];
  for (const path of listFiles(ROOT).filter(isTestFile)) {
    const module = moduleOf(path);
    if (module.source === null) continue;
    const own = new Set(tagsInText(module.source).map(issueOf));
    const byLane = new Set(tagsWithImports(ROOT, null, path).map(issueOf));
    const byWholeText = new Set(wholeTextTags(path).map(issueOf));
    for (const name of testNames(module)) {
      const test = `${path}:${module.file.getLineAndCharacterOfPosition(name.getStart(module.file)).line + 1} ${name.getText(module.file).slice(0, 120)}`;
      for (const issue of new Set(reached(module, name, new Set()).map(issueOf))) {
        if (!own.has(issue)) throughImports.push(`${issue} ${test}`);
        if (byLane.has(issue) !== byWholeText.has(issue)) mismatches.push(`${issue} ${test}: ${byWholeText.has(issue) ? 'taken' : 'not taken'} by the whole-text selection, ${byLane.has(issue) ? 'taken' : 'not taken'} by the lane`);
      }
    }
  }
  return { mismatches, throughImports };
}
