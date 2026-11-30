import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

export interface SourceFile { path: string; text: string }
export interface Site { path: string; line: number; owner: string }
export interface Verdict { ok: boolean; sites: Site[]; message: string }

export const SCANNED = ['crates/deep-app/src', 'crates/deep-replica/src'];
const HOME_OF_THE_ONE_FUNCTION = 'crates/deep-app/src/';
const TOKEN_FILE = /control\.token/g;

interface Views { code: string; shape: string }

function blanked(text: string, from: number, to: number): string {
  return text.slice(from, to).replace(/[^\n]/g, ' ');
}

function rawStringEnd(text: string, at: number): number | undefined {
  let i = at;
  if (text[i] === 'b') i++;
  if (text[i] !== 'r') return undefined;
  i++;
  let hashes = 0;
  while (text[i] === '#') { hashes++; i++; }
  if (text[i] !== '"') return undefined;
  const close = `"${'#'.repeat(hashes)}`;
  const end = text.indexOf(close, i + 1);
  return end === -1 ? text.length : end + close.length;
}

function charLiteralEnd(text: string, at: number): number | undefined {
  if (text[at + 1] === '\\') {
    const end = text.indexOf("'", at + 2);
    return end === -1 ? undefined : end + 1;
  }
  if (text[at + 2] === "'") return at + 3;
  const code = text.charCodeAt(at + 1);
  if (code >= 0xd800 && code <= 0xdbff && text[at + 3] === "'") return at + 4;
  return undefined;
}

export function viewsOf(text: string): Views {
  let code = '';
  let shape = '';
  let i = 0;
  const isIdent = (c: string | undefined) => c !== undefined && /[\w$]/.test(c);
  while (i < text.length) {
    const c = text[i]!;
    const next = text[i + 1];
    if (c === '/' && next === '/') {
      const end = text.indexOf('\n', i);
      const to = end === -1 ? text.length : end;
      const gap = blanked(text, i, to);
      code += gap;
      shape += gap;
      i = to;
      continue;
    }
    if (c === '/' && next === '*') {
      let depth = 1;
      let j = i + 2;
      while (j < text.length && depth > 0) {
        if (text[j] === '/' && text[j + 1] === '*') { depth++; j += 2; } else if (text[j] === '*' && text[j + 1] === '/') { depth--; j += 2; } else j++;
      }
      const gap = blanked(text, i, j);
      code += gap;
      shape += gap;
      i = j;
      continue;
    }
    if ((c === 'r' || c === 'b') && !isIdent(text[i - 1])) {
      const end = rawStringEnd(text, i);
      if (end !== undefined) {
        code += text.slice(i, end);
        shape += blanked(text, i, end);
        i = end;
        continue;
      }
    }
    if (c === '"') {
      let j = i + 1;
      while (j < text.length && text[j] !== '"') j += text[j] === '\\' ? 2 : 1;
      const end = Math.min(j + 1, text.length);
      code += text.slice(i, end);
      shape += blanked(text, i, end);
      i = end;
      continue;
    }
    if (c === "'") {
      const end = charLiteralEnd(text, i);
      if (end !== undefined) {
        code += text.slice(i, end);
        shape += blanked(text, i, end);
        i = end;
        continue;
      }
    }
    code += c;
    shape += c;
    i++;
  }
  return { code, shape };
}

interface Span { start: number; end: number; name: string }

function blockEnd(shape: string, from: number): number | undefined {
  let nesting = 0;
  for (let i = from; i < shape.length; i++) {
    if (shape[i] === '(' || shape[i] === '[') nesting++;
    else if (shape[i] === ')' || shape[i] === ']') nesting--;
    if (nesting > 0) continue;
    if (shape[i] === ';') return undefined;
    if (shape[i] !== '{') continue;
    let depth = 0;
    for (let j = i; j < shape.length; j++) {
      if (shape[j] === '{') depth++;
      else if (shape[j] === '}' && --depth === 0) return j + 1;
    }
    return shape.length;
  }
  return undefined;
}

function functionsIn(shape: string): Span[] {
  const spans: Span[] = [];
  for (const m of shape.matchAll(/\bfn\s+([A-Za-z_]\w*)/g)) {
    const end = blockEnd(shape, m.index + m[0].length);
    if (end !== undefined) spans.push({ start: m.index, end, name: m[1]! });
  }
  return spans;
}

function testOnlyIn(shape: string): Span[] {
  const spans: Span[] = [];
  for (const m of shape.matchAll(/#\s*\[\s*cfg\s*\(\s*test\s*\)\s*\]/g)) {
    const end = blockEnd(shape, m.index + m[0].length);
    if (end !== undefined) spans.push({ start: m.index, end, name: 'cfg(test)' });
  }
  return spans;
}

const lineAt = (text: string, offset: number): number => text.slice(0, offset).split('\n').length;
const within = (spans: Span[], at: number): Span | undefined => spans.filter((s) => s.start <= at && at < s.end).sort((a, b) => (b.start - a.start))[0];

interface Named { name: string; path: string; start: number; end: number }

function namedConstants(file: SourceFile, views: Views, functions: Span[], tests: Span[]): Named[] {
  const found: Named[] = [];
  for (const m of views.shape.matchAll(/\b(?:const|static)\s+(?:mut\s+)?([A-Za-z_]\w*)\s*:/g)) {
    if (within(functions, m.index) || within(tests, m.index)) continue;
    const end = views.shape.indexOf(';', m.index);
    const stop = end === -1 ? views.shape.length : end + 1;
    if (/control\.token/.test(views.code.slice(m.index, stop))) found.push({ name: m[1]!, path: file.path, start: m.index, end: stop });
  }
  return found;
}

export function tokenSites(files: readonly SourceFile[]): Site[] {
  const prepared = files.map((file) => {
    const views = viewsOf(file.text);
    return { file, views, functions: functionsIn(views.shape), tests: testOnlyIn(views.shape) };
  });
  const constants = prepared.flatMap((p) => namedConstants(p.file, p.views, p.functions, p.tests));
  const sites: Site[] = [];
  for (const p of prepared) {
    const offsets: number[] = [];
    for (const m of p.views.code.matchAll(TOKEN_FILE)) {
      if (constants.some((k) => k.path === p.file.path && k.start <= m.index && m.index < k.end)) continue;
      offsets.push(m.index);
    }
    for (const k of constants) {
      for (const m of p.views.shape.matchAll(new RegExp(`(?<![\\w.])${k.name}\\b`, 'g'))) {
        if (k.path === p.file.path && k.start <= m.index && m.index < k.end) continue;
        offsets.push(m.index);
      }
    }
    for (const at of offsets) {
      if (within(p.tests, at)) continue;
      const fn = within(p.functions, at);
      sites.push({ path: p.file.path, line: lineAt(p.file.text, at), owner: fn ? `fn ${fn.name} at ${p.file.path}:${lineAt(p.file.text, fn.start)}` : `no function, ${p.file.path}` });
    }
  }
  return sites.sort((a, b) => a.path.localeCompare(b.path) || a.line - b.line);
}

export function judgeTokenSites(files: readonly SourceFile[]): Verdict {
  const sites = tokenSites(files);
  const listed = sites.map((s) => `  ${s.path}:${s.line} (in ${s.owner})`).join('\n');
  if (sites.length === 0) return { ok: false, sites, message: `no source site in ${SCANNED.join(' or ')} names control.token, so no function in deep-app returns the token file` };
  const owners = [...new Set(sites.map((s) => s.owner))];
  const owner = owners[0]!;
  if (owners.length === 1 && owner.startsWith('fn ') && sites[0]!.path.startsWith(HOME_OF_THE_ONE_FUNCTION)) return { ok: true, sites, message: `every site that names control.token is in ${owner}` };
  const why = owners.length > 1
    ? `${sites.length} sites in ${owners.length} places name control.token, where only the one function may`
    : owner.startsWith('fn ') ? `the one function that names control.token, ${owner}, isn't in ${HOME_OF_THE_ONE_FUNCTION}` : 'control.token is named outside any function';
  return { ok: false, sites, message: `${why}:\n${listed}` };
}

function rustFiles(root: string, dir: string): string[] {
  const out: string[] = [];
  for (const entry of readdirSync(join(root, dir), { withFileTypes: true })) {
    const path = `${dir}/${entry.name}`;
    if (entry.isDirectory()) out.push(...rustFiles(root, path));
    else if (entry.isFile() && entry.name.endsWith('.rs')) out.push(path);
  }
  return out;
}

export function readScannedSources(root: string): SourceFile[] {
  return SCANNED.flatMap((dir) => rustFiles(root, dir)).map((path) => ({ path, text: readFileSync(join(root, path), 'utf8') }));
}
