import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';

const FOLDERS = ['scripts', 'packages/jobs'];
const SOURCE = /\.(?:mjs|cjs|js|mts|cts|ts)$/;
const STARTED_BY_REAL_PATH = new Set(['packages/jobs/typeset/tool/typeset.mjs', 'packages/jobs/import/urdf/urdf.mjs', 'packages/jobs/import/table/table.mjs', 'packages/jobs/import/tool/lottie.mjs']);
const STARTED_BY_REAL_PATH_GUARD = 'if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href)';
const COMPARES = new Set([ts.SyntaxKind.EqualsEqualsEqualsToken, ts.SyntaxKind.EqualsEqualsToken, ts.SyntaxKind.ExclamationEqualsEqualsToken, ts.SyntaxKind.ExclamationEqualsToken]);

const at = process.argv.indexOf('--root');
if (at !== -1 && (!process.argv[at + 1] || process.argv[at + 1].startsWith('--'))) {
  console.log('BLOCKED main guard: --root takes a folder\n  Fix: node scripts/main-guard-lint.mjs [--root <checkout>]');
  process.exit(2);
}
const root = at === -1 ? fileURLToPath(new URL('../', import.meta.url)) : process.argv[at + 1];

const files = (dir) => !existsSync(dir) ? [] : readdirSync(dir).flatMap((name) => {
  if (name === 'node_modules') return [];
  const path = join(dir, name);
  return statSync(path).isDirectory() ? files(path) : SOURCE.test(name) && !name.endsWith('.d.ts') && !name.endsWith('.d.mts') ? [path] : [];
});

const isArgvOne = (node) => ts.isElementAccessExpression(node) && ts.isNumericLiteral(node.argumentExpression) && node.argumentExpression.text === '1'
  && ts.isPropertyAccessExpression(node.expression) && node.expression.name.text === 'argv' && ts.isIdentifier(node.expression.expression) && node.expression.expression.text === 'process';
const isOwnUrl = (node) => ts.isPropertyAccessExpression(node) && /^(?:url|filename)$/.test(node.name.text) && ts.isMetaProperty(node.expression) && node.expression.keywordToken === ts.SyntaxKind.ImportKeyword;
const calleeName = (node) => ts.isIdentifier(node.expression) ? node.expression.text : ts.isPropertyAccessExpression(node.expression) ? (node.expression.name.text === 'native' && ts.isPropertyAccessExpression(node.expression.expression) ? node.expression.expression.name.text : node.expression.name.text) : '';
const isRealpath = (node) => ts.isCallExpression(node) && /^realpath(?:Sync)?$/.test(calleeName(node));

function findings(path, text) {
  const source = ts.createSourceFile(path, text, ts.ScriptTarget.Latest, true);
  const ownNames = new Set();
  const argvNames = new Map();
  const walk = (node, visit) => { visit(node); ts.forEachChild(node, (child) => walk(child, visit)); };
  const holds = (node, test) => { let found = false; walk(node, (n) => { found ||= test(n); }); return found; };
  const unresolvedArgv = (node) => {
    let bare = false;
    const look = (n, under) => {
      if (isArgvOne(n) && !under) bare = true;
      if (ts.isIdentifier(n) && argvNames.has(n.text) && !under && argvNames.get(n.text)) bare = true;
      ts.forEachChild(n, (child) => look(child, under || isRealpath(n)));
    };
    look(node, false);
    return bare;
  };
  const refersToArgv = (node) => holds(node, (n) => isArgvOne(n) || (ts.isIdentifier(n) && argvNames.has(n.text)));
  const refersToOwn = (node) => holds(node, (n) => isOwnUrl(n) || (ts.isIdentifier(n) && ownNames.has(n.text)));
  walk(source, (node) => {
    if (!ts.isVariableDeclaration(node) || !ts.isIdentifier(node.name) || !node.initializer) return;
    if (holds(node.initializer, isArgvOne)) argvNames.set(node.name.text, unresolvedArgv(node.initializer));
    else if (holds(node.initializer, isOwnUrl)) ownNames.add(node.name.text);
  });
  const found = [];
  walk(source, (node) => {
    if (!ts.isBinaryExpression(node) || !COMPARES.has(node.operatorToken.kind)) return;
    const pairs = [[node.left, node.right], [node.right, node.left]];
    if (!pairs.some(([argv, own]) => refersToArgv(argv) && refersToOwn(own) && unresolvedArgv(argv))) return;
    const line = source.getLineAndCharacterOfPosition(node.getStart()).line + 1;
    found.push({ line, guard: text.split('\n')[line - 1].trim() });
  });
  return found;
}

const fails = [];
let read = 0;
for (const folder of FOLDERS) {
  for (const file of files(join(root, folder))) {
    read += 1;
    const path = relative(root, file).replaceAll('\\', '/');
    for (const { line, guard } of findings(path, readFileSync(file, 'utf8'))) {
      if (STARTED_BY_REAL_PATH.has(path) && guard.startsWith(STARTED_BY_REAL_PATH_GUARD)) continue;
      fails.push(`FAIL main guard: ${path}:${line}: \`${guard}\` compares process.argv[1] with the script's own path without resolving it, so started through a linked path it skips its body and exits 0`);
    }
  }
}
if (fails.length) {
  console.log(`${fails.join('\n')}\n  Fix: test \`import.meta.main\`, which Node sets for the module it started whatever path named it`);
  process.exit(1);
}
console.log(`PASS main guard: ${read} files under ${FOLDERS.join(' and ')} read; none compares process.argv[1] with its own path unresolved`);
