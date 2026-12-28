import { createHash } from 'node:crypto';
import { isControl } from './controls.ts';
import type { Expression, FunctionLikeDeclaration, Statement } from 'typescript';

export interface Listed { test: string; file: string; line: number; tagged: boolean; names?: string[] }

type TS = typeof import('typescript');
let loaded: TS | undefined;
const listings = new Map<string, Listed[]>();
const LISTINGS = 1024;
const TESTS = new Set(['test', 'it', 'fit']);
const SUITES = new Set(['describe', 'suite', 'fdescribe']);
const UNSURE = new Set(['skip', 'todo', 'skipIf', 'runIf', 'each', 'for', '()']);
const SKIPPING = new Set(['skip', 'todo', 'skipIf', 'runIf']);
const FOCUS = /\.only\b|\b(?:fit|fdescribe)\s*\(/;

function chain(ts: TS, e: Expression): string[] | null {
  if (ts.isIdentifier(e)) return [e.text];
  const inner = ts.isPropertyAccessExpression(e) || ts.isCallExpression(e) ? chain(ts, e.expression) : null;
  return inner && [...inner, ts.isPropertyAccessExpression(e) ? e.name.text : '()'];
}

export async function listSource(source: string, file: string, joiner: string, how: { node?: boolean; focus?: boolean } = {}): Promise<Listed[]> {
  const key = `${file}\0${joiner}\0${how.node ?? ''}\0${how.focus ?? ''}\0${createHash('sha256').update(source).digest('hex')}`;
  const kept = listings.get(key);
  if (kept) return kept;
  const ts = (loaded ??= (await import('typescript')).default);
  const sf = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, false);
  const fileTagged = source.includes('@module-tag');
  const listed: (Listed & { focused: boolean })[] = [];
  const optionsOf = (call: import('typescript').CallExpression): string[] =>
    call.arguments.find(ts.isObjectLiteralExpression)?.properties.map((p) => p.name?.getText(sf) ?? '') ?? [];
  const focuses = (call: import('typescript').CallExpression, words: string[]): boolean =>
    words.includes('only') || optionsOf(call).includes('only') || words[0] === 'fit' || words[0] === 'fdescribe';
  const marking = how.node ? /\b(?:skip|todo)\s*\(/ : /\bskip\s*\(/;
  const walk = (statements: readonly Statement[], suites: string[], tagged: boolean, focused: boolean): void => {
    const calls = statements.flatMap((s) => {
      if (!ts.isExpressionStatement(s) || !ts.isCallExpression(s.expression)) return [];
      const words = chain(ts, s.expression.expression);
      return words ? [{ call: s.expression, words }] : [];
    });
    const narrowed = how.node && calls.some(({ call, words }) => focuses(call, words));
    for (const { call, words } of calls) {
      if (words.slice(1).some((w) => UNSURE.has(w))) continue;
      const name = call.arguments[0];
      if (!name || !(ts.isStringLiteral(name) || ts.isNoSubstitutionTemplateLiteral(name))) continue;
      const options = optionsOf(call);
      if (options.some((o) => SKIPPING.has(o))) continue;
      const isFocused = (focused && !narrowed) || focuses(call, words);
      const body = [...call.arguments].reverse().find((a) => ts.isArrowFunction(a) || ts.isFunctionExpression(a)) as FunctionLikeDeclaration | undefined;
      if (!body?.body) continue;
      const names = [...suites, name.text];
      const isTagged = tagged || options.includes('tags');
      if (SUITES.has(words[0]!)) {
        if (ts.isBlock(body.body)) walk(body.body.statements, names, isTagged, isFocused);
      } else if (TESTS.has(words[0]!) && !marking.test(body.body.getText(sf))) {
        const line = sf.getLineAndCharacterOfPosition(call.getStart(sf)).line + 1;
        listed.push({ test: names.join(joiner), file, line, tagged: isTagged, focused: isFocused, ...(how.node ? { names } : {}) });
      }
    }
  };
  walk(sf.statements, [], fileTagged, false);
  const focusing = how.focus ?? FOCUS.test(source);
  const result = listed.filter((l) => !focusing || l.focused).map(({ focused: _, ...l }) => l);
  if (isControl(source)) return result;
  if (listings.size >= LISTINGS) listings.delete(listings.keys().next().value!);
  listings.set(key, result);
  return result;
}

export async function focusesTests(source: string, file: string): Promise<boolean> {
  if (!/\.only\b|\bonly\s*:/.test(source)) return false;
  const ts = (loaded ??= (await import('typescript')).default);
  const only = (p: import('typescript').ObjectLiteralElementLike): boolean =>
    ts.isPropertyAssignment(p) && ts.isIdentifier(p.name) && p.name.text === 'only' && p.initializer.kind === ts.SyntaxKind.TrueKeyword;
  const walk = (statements: readonly Statement[]): boolean => statements.some((s) => {
    if (!ts.isExpressionStatement(s) || !ts.isCallExpression(s.expression)) return false;
    const { expression, arguments: given } = s.expression;
    const words = chain(ts, expression);
    const body = [...given].reverse().find((a) => ts.isArrowFunction(a) || ts.isFunctionExpression(a)) as FunctionLikeDeclaration | undefined;
    if (!words || !body?.body) return false;
    if (words.slice(1).includes('only') || given.some((a) => ts.isObjectLiteralExpression(a) && a.properties.some(only))) return true;
    return SUITES.has(words[0]!) && ts.isBlock(body.body) && walk(body.body.statements);
  });
  return walk(ts.createSourceFile(file, source, ts.ScriptTarget.Latest, false).statements);
}
