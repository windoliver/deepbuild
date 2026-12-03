import { basename } from 'node:path';
import { wordsOf } from './mask.js';

const JS = ['js', 'jsx', 'mjs', 'cjs', 'ts', 'tsx', 'mts', 'cts'];
const PY = ['py', 'pyi'];
const SILENCERS: { tools: string[]; exts: string[]; at: RegExp; code?: true }[] = [
  { tools: ['tsc', 'tsgo', 'vue-tsc'], exts: JS, at: /@ts-(?:ignore|expect-error|nocheck)\b/ },
  { tools: ['eslint'], exts: JS, at: /\beslint-disable(?:-next-line|-line)?\b(?:(?!--|\*\/).)*/ },
  { tools: ['biome'], exts: JS, at: /\bbiome-ignore\b(?:(?!\*\/).)*/ },
  { tools: ['mypy', 'pyright'], exts: PY, at: /#\s*type:\s*ignore\b(?:\[[^\]]*\])?/ },
  { tools: ['ruff', 'flake8', 'pycodestyle', 'pyflakes'], exts: PY, at: /#\s*noqa\b(?::\s*[\w, ]+)?/i },
  { tools: ['pylint'], exts: PY, at: /#\s*pylint:\s*disable(?:-next)?\s*=\s*[\w, -]+/ },
  { tools: ['cargo', 'rustc', 'clippy-driver'], exts: ['rs'], at: /#!?\[allow\([^\]]*\)\]/, code: true },
  { tools: ['golangci-lint'], exts: ['go'], at: /\/\/\s*nolint\b(?::[\w,]+)?/ },
  { tools: ['rubocop'], exts: ['rb'], at: /\brubocop:disable\b.*/ },
  { tools: ['nyc', 'istanbul', 'jest'], exts: JS, at: /\bistanbul ignore\b(?:(?!\*\/).)*/ },
  { tools: ['c8', 'vitest'], exts: JS, at: /\bc8 ignore\b(?:(?!\*\/).)*/ },
  { tools: ['coverage', 'pytest'], exts: PY, at: /#\s*pragma:\s*no cover\b/ },
];
const HINT = /@ts-|eslint-disable|biome-ignore|type:\s*ignore|noqa|pylint:|allow\(|nolint|rubocop:|istanbul ignore|c8 ignore|pragma:/i;

export interface Directive { file: string; line: number; directive: string; tools: string[]; from: number; to: number }
export interface Added extends Directive { base: string | null }

function lex(text: string, ext: string): { comments: { from: number; to: number }[]; code: string } {
  const hash = [...PY, 'rb'].includes(ext);
  const quotes = hash ? ['"""', "'''", '"', "'"] : ext === 'rs' ? ['"'] : ['"', "'", '`'];
  const comments: { from: number; to: number }[] = [];
  let code = '';
  let i = 0;
  const blank = (to: number, comment = false): void => {
    if (comment) comments.push({ from: i, to });
    code += text.slice(i, to).replace(/[^\n]/g, ' ');
    i = to;
  };
  const lineEnd = (): number => (text.indexOf('\n', i) < 0 ? text.length : text.indexOf('\n', i));
  while (i < text.length) {
    const open = quotes.find((q) => text.startsWith(q, i));
    if (open) {
      const lines = open.length > 1 || open === '`';
      let to = i + open.length;
      while (to < text.length && !text.startsWith(open, to) && (lines || text[to] !== '\n')) to += text[to] === '\\' ? 2 : 1;
      blank(Math.min(text.length, text.startsWith(open, to) ? to + open.length : to));
    } else if (hash ? text[i] === '#' : text.startsWith('//', i)) blank(lineEnd(), true);
    else if (!hash && text.startsWith('/*', i)) blank(text.indexOf('*/', i + 2) < 0 ? text.length : text.indexOf('*/', i + 2) + 2, true);
    else code += text[i++];
  }
  return { comments, code };
}

export function directivesIn(file: string, text: string): Directive[] {
  const ext = file.slice(file.lastIndexOf('.') + 1);
  const entries = SILENCERS.filter((s) => s.exts.includes(ext));
  if (!entries.length) return [];
  const { comments, code } = lex(text, ext);
  const lineAt = (at: number): number => text.slice(0, at).split('\n').length;
  const out: Directive[] = [];
  for (const s of entries) {
    if (s.code) for (const m of code.matchAll(new RegExp(s.at.source, 'g'))) out.push({ file, line: lineAt(m.index), directive: m[0], tools: s.tools, from: m.index, to: m.index + m[0].length });
    else for (const c of comments) {
      const m = s.at.exec(text.slice(c.from, c.to));
      if (m) out.push({ file, line: lineAt(c.from + m.index), directive: m[0].trim(), tools: s.tools, from: c.from, to: c.to });
    }
  }
  return out.sort((a, b) => a.from - b.from);
}

export function addedSilencers(diff: string, head: (file: string) => string | null): Added[] {
  const out: Added[] = [];
  let file = '';
  let hunk: { from: number; lines: number; removed: string[]; hint: boolean; left: number } | null = null;
  const close = (): void => {
    if (!hunk?.hint) return;
    const text = head(file);
    const was = directivesIn(file, hunk.removed.join('\n'));
    const { from, lines, removed } = hunk;
    for (const d of text === null ? [] : directivesIn(file, text).filter((x) => x.line >= from && x.line < from + lines)) {
      const at = was.findIndex((w) => w.tools === d.tools);
      const base = at < 0 ? null : was.splice(at, 1)[0]!;
      if (base?.directive !== d.directive) out.push({ ...d, base: base ? removed.join('\n').slice(base.from, base.to) : null });
    }
  };
  for (const l of diff.split('\n')) {
    if (hunk && hunk.left > 0 && /^[-+]/.test(l)) {
      hunk.left--;
      if (l[0] === '-') hunk.removed.push(l.slice(1));
      else hunk.hint ||= HINT.test(l);
      continue;
    }
    const m = /^@@ -\d+(?:,(\d+))? \+(\d+)(?:,(\d+))? @@/.exec(l);
    if (l.startsWith('\\') || !(m || l.startsWith('+++ ') || l.startsWith('diff --git '))) continue;
    close();
    hunk = m ? { from: Number(m[2]), lines: Number(m[3] ?? 1), removed: [], hint: false, left: Number(m[1] ?? 1) + Number(m[3] ?? 1) } : null;
    if (l.startsWith('+++ ')) file = l.startsWith('+++ b/') ? l.slice(6) : '';
  }
  close();
  return out;
}

export const silences = (runner: string, d: Directive): boolean => wordsOf(runner).some((w) => d.tools.includes(basename(w)));

export function bared(text: string, directives: Added[]): string {
  let out = text;
  let before = Infinity;
  for (const d of [...directives].sort((a, b) => b.from - a.from)) {
    if (d.from >= before) continue;
    out = out.slice(0, d.from) + (d.base ?? text.slice(d.from, d.to).replace(/[^\n]/g, '')) + out.slice(d.to);
    before = d.from;
  }
  return out;
}
