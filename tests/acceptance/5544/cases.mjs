import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';
import { byHand, listed, redrafted } from '../../../scripts/lanes.mjs';

export const REPO = fileURLToPath(new URL('../../../', import.meta.url));
export const BASE = 'd4164943b067034c9032dc1b7425b5903c848d87';

export const CASES = [
  'tests/acceptance/160/oracle/arclength.test.ts',
  'tests/acceptance/391/bezier.test.ts',
  'tests/acceptance/391/subdivision.test.ts',
  'tests/acceptance/420/watertight.test.ts',
  'tests/acceptance/492/clip-mapping.test.ts',
  'tests/acceptance/492/nesting.test.ts',
  'tests/acceptance/492/replace-keeps.test.ts',
  'tests/acceptance/492/reference-values.test.ts',
  'tests/acceptance/3983/oracle/scene-multiplayer.test.ts',
  'tests/acceptance/3983/oracle/multiplayer-spawner.test.ts',
  'tests/acceptance/412/tools.test.ts',
];
export const ENGINE_CHECK = 'tests/acceptance/377/deps.test.ts';
export const DRIVER_CHECK = 'tests/acceptance/412/helpers.ts';

const CODE = /\.(?:[cm]?[jt]s)$/;

export function baseText(path) {
  return execFileSync('git', ['show', `${BASE}:${path}`], { cwd: REPO, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
}

function filesUnder(folder) {
  if (!existsSync(join(REPO, folder))) return [];
  return readdirSync(join(REPO, folder), { recursive: true })
    .map((name) => `${folder}${String(name).split('\\').join('/')}`)
    .filter((path) => !path.split('/').includes('vendor') && !path.split('/').includes('node_modules') && statSync(join(REPO, path)).isFile());
}

function redraftOf(original) {
  if (redrafted[original]) return redrafted[original];
  const folder = Object.keys(redrafted).find((key) => key.endsWith('/') && original.startsWith(key));
  return folder ? redrafted[folder] : undefined;
}

export function recordsOf(original) {
  const target = redraftOf(original);
  const records = target === undefined ? [] : target.endsWith('/') ? filesUnder(target) : [target];
  return listed(byHand, original) ? records : [original, ...records];
}

export function filesThatRun(original) {
  return recordsOf(original).filter((path) => CODE.test(path) && existsSync(join(REPO, path)) && (path === original || !listed(byHand, path)));
}

function parsed(path, text) {
  return ts.createSourceFile(path, text, ts.ScriptTarget.Latest, true, /\.[cm]?js$/.test(path) ? ts.ScriptKind.JS : ts.ScriptKind.TS);
}

export function tokensOf(path, text = readFileSync(join(REPO, path), 'utf8')) {
  const found = { identifiers: [], strings: [], numbers: [], regexes: [], tests: 0, declarations: new Map() };
  const visit = (node) => {
    if (ts.isIdentifier(node)) found.identifiers.push(node.text);
    else if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node) || ts.isTemplateHead(node) || ts.isTemplateMiddle(node) || ts.isTemplateTail(node)) found.strings.push(node.text);
    else if (ts.isNumericLiteral(node)) found.numbers.push(Number(node.text.replace(/_/g, '')));
    else if (ts.isRegularExpressionLiteral(node)) found.regexes.push(node.text);
    if (ts.isCallExpression(node)) {
      const callee = node.expression;
      const name = ts.isIdentifier(callee) ? callee.text : ts.isPropertyAccessExpression(callee) && ts.isIdentifier(callee.expression) ? callee.expression.text : '';
      if (name === 'it' || name === 'test') found.tests += 1;
    }
    if (ts.isVariableDeclaration(node) && ts.isIdentifier(node.name) && node.initializer && ts.isRegularExpressionLiteral(node.initializer)) found.declarations.set(node.name.text, node.initializer.text);
    ts.forEachChild(node, visit);
  };
  visit(parsed(path, text));
  return found;
}

export function regexOf(literal) {
  const end = literal.lastIndexOf('/');
  return new RegExp(literal.slice(1, end), literal.slice(end + 1));
}

export function alternativesOf(literal) {
  const body = literal.slice(1, literal.lastIndexOf('/')).replace(/^\^\(/, '').replace(/\)\$$/, '');
  const parts = [];
  let depth = 0, start = 0;
  for (let i = 0; i < body.length; i += 1) {
    if (body[i] === '(') depth += 1;
    else if (body[i] === ')') depth -= 1;
    else if (body[i] === '|' && depth === 0) {
      parts.push(body.slice(start, i));
      start = i + 1;
    }
  }
  return [...parts, body.slice(start)];
}

export function baseDriverNames() {
  return alternativesOf(tokensOf(DRIVER_CHECK, baseText(DRIVER_CHECK)).declarations.get('DRIVES_LIVE')).filter((word) => /^[a-z]+$/.test(word));
}

export function baseProductNames() {
  return baseDriverNames().filter((word) => !['editor', 'live'].includes(word));
}

export function baseEngineNames() {
  return alternativesOf(tokensOf(ENGINE_CHECK, baseText(ENGINE_CHECK)).declarations.get('ENGINES'))
    .map((alternative) => alternative.replace(/\([^()]*\)\?/g, '').replace(/\.\+/g, 'x'));
}

export const isPathLike = (text) => !/\s/.test(text) && (text.includes('/') || /[0-9a-f]{10}/.test(text) || /\.[a-z]{1,4}$/.test(text));

export const valuesInData = (text) => (/^-?\d+(?:\.\d+)?(?:e-?\d+)?(?:ms|s)?$/.test(text) ? [parseFloat(text)] : /^\d+\/\d+$/.test(text) ? text.split('/').map(Number) : []);

export const criterionTagsIn = (strings) => strings.flatMap((text) => text.match(/\bAC\d+\b|#\d+\.[0-9a-f]{8}\b/g) ?? []);

export function sourceReferencesIn(text) {
  return [...new Set([
    ...(text.match(/vendor\/[\w.-]+-[0-9a-f]{7,40}(?:\/[\w.-]+)*/g) ?? []),
    ...(text.match(/\b[a-z][\w/]*_[\w/]*\.(?:cpp|h|py)\b/g) ?? []),
    ...[...text.matchAll(/\bat ([0-9a-f]{10,40})\b/g)].map(([, commit]) => commit),
  ])];
}

export function changedSinceBase(paths) {
  if (paths.length === 0) return [];
  return execFileSync('git', ['diff', '--name-only', '--no-renames', '--diff-filter=DMT', BASE, '--', ...paths], { cwd: REPO, encoding: 'utf8' }).split('\n').filter(Boolean);
}

export function baseFilesIn(folders) {
  return execFileSync('git', ['ls-tree', '-r', '--name-only', BASE, '--', ...folders], { cwd: REPO, encoding: 'utf8' }).split('\n').filter(Boolean);
}
