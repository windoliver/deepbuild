import { basename } from 'node:path';
import type { Waiver } from '@deepbuild/verdicts';

const JS = ['js', 'jsx', 'mjs', 'cjs', 'ts', 'tsx', 'mts', 'cts'];
const PY = ['py', 'pyi'];
const IN_BLOCK = '(?:(?!\\*\\/)[\\s\\S])*';
const SILENCERS: { tools: string[]; exts: string[]; at: RegExp; enable?: RegExp; code?: true }[] = [
  { tools: ['tsc', 'tsgo', 'vue-tsc'], exts: JS, at: /@ts-(?:ignore|expect-error|nocheck)\b/ },
  { tools: ['eslint'], exts: JS, at: new RegExp(`\\beslint-disable(?:-next-line|-line)?\\b(?:(?!--|\\*\\/)[\\s\\S])*|\\beslint\\s${IN_BLOCK}:\\s*(?:0|\\[?\\s*["']?off)${IN_BLOCK}`), enable: /\beslint-enable\b/ },
  { tools: ['biome'], exts: JS, at: new RegExp(`\\bbiome-ignore\\b${IN_BLOCK}`) },
  { tools: ['mypy', 'pyright'], exts: PY, at: /#\s*(?:type:\s*ignore\b(?:\[[^\]]*\])?|mypy:\s*ignore-errors\b|pyright:\s*ignore\b(?:\[[^\]]*\])?)/ },
  { tools: ['ruff', 'flake8', 'pycodestyle', 'pyflakes'], exts: PY, at: /#\s*(?:ruff:\s*|flake8:\s*)?noqa\b(?::\s*[\w, ]+)?/i },
  { tools: ['pylint'], exts: PY, at: /#\s*pylint:\s*(?:disable(?:-next)?\s*=\s*[\w, -]+|skip-file\b)/, enable: /\bpylint:\s*enable\b/ },
  { tools: ['cargo', 'rustc', 'clippy-driver'], exts: ['rs'], at: /#!?\s*\[\s*(?:cfg_attr\s*\([^\]]*?,\s*)?(?:allow|expect)\s*\([^\]]*\]/, code: true },
  { tools: ['golangci-lint'], exts: ['go'], at: /\/\/\s*nolint\b(?::[\w,]+)?/ },
  { tools: ['rubocop'], exts: ['rb'], at: /\brubocop:disable\b.*/, enable: /\brubocop:enable\b/ },
  { tools: ['nyc', 'istanbul', 'jest'], exts: JS, at: new RegExp(`\\bistanbul ignore\\b${IN_BLOCK}`) },
  { tools: ['c8', 'vitest'], exts: JS, at: new RegExp(`\\bc8 ignore (?!stop)${IN_BLOCK}`), enable: /\bc8 ignore stop\b/ },
  { tools: ['coverage', 'pytest'], exts: PY, at: /#\s*pragma:?\s*no\s?cover\b/ },
];
const WRAPPERS = ['make', 'just', 'turbo', 'nx', 'pre-commit', 'tox', 'nox', 'lefthook'];
const REGEX_MAY_FOLLOW = /(?:^|[(,=:[!&|?{};+*%~^-]|\b(?:return|typeof|case|in|of|do|else|void|throw|new|delete|await|yield))\s*$/;

export interface Directive { file: string; line: number; end: number; directive: string; tools: string[]; from: number; to: number; enables?: true }
export interface Added extends Directive { base: string | null }

function lex(text: string, ext: string): { comments: { from: number; to: number }[]; code: string } {
  const hash = [...PY, 'rb'].includes(ext);
  const rust = ext === 'rs';
  const js = JS.includes(ext);
  const quotes = hash ? ['"""', "'''", '"', "'"] : rust ? ['"'] : ['"', "'", '`'];
  const comments: { from: number; to: number }[] = [];
  let code = '';
  let i = 0;
  const blank = (to: number, comment = false): void => {
    const end = Math.min(text.length, Math.max(to, i + 1));
    if (comment) comments.push({ from: i, to: end });
    code += text.slice(i, end).replace(/[^\n]/g, ' ');
    i = end;
  };
  const after = (mark: string, from: number): number => (text.indexOf(mark, from) < 0 ? text.length : text.indexOf(mark, from) + mark.length);
  while (i < text.length) {
    const near = rust ? text.slice(i, i + 16) : '';
    const raw = rust && !/\w/.test(text[i - 1] ?? '') ? /^b?r(#*)"/.exec(near) : null;
    const char = rust ? /^'(?:\\[^\n]{1,9}?|[^\\'\n])'/.exec(near) : null;
    const open = quotes.find((q) => text.startsWith(q, i));
    if (raw) blank(after(`"${raw[1]!}`, i + raw[0].length));
    else if (char) blank(i + char[0].length);
    else if (open) {
      const lines = open.length > 1 || open === '`' || rust;
      let to = i + open.length;
      while (to < text.length && !text.startsWith(open, to) && (lines || text[to] !== '\n')) to += text[to] === '\\' ? 2 : 1;
      blank(text.startsWith(open, to) ? to + open.length : to);
    } else if (hash ? text[i] === '#' : text.startsWith('//', i)) blank(after('\n', i) - (text.includes('\n', i) ? 1 : 0), true);
    else if (!hash && text.startsWith('/*', i)) {
      let to = after('*/', i + 2);
      for (let inner = text.indexOf('/*', i + 2); rust && inner >= 0 && inner < to - 2; inner = text.indexOf('/*', inner + 2)) to = after('*/', to);
      blank(to, true);
    } else if (js && text[i] === '/' && REGEX_MAY_FOLLOW.test(code.slice(code.lastIndexOf('\n') + 1))) {
      let to = i + 1;
      for (let set = false; to < text.length && text[to] !== '\n' && (set || text[to] !== '/'); to++) {
        if (text[to] === '\\') to++;
        else if (text[to] === '[') set = true;
        else if (text[to] === ']') set = false;
      }
      if (text[to] === '/') blank(to + 1);
      else code += text[i++];
    } else code += text[i++];
  }
  return { comments, code };
}

export function directivesIn(file: string, text: string): Directive[] {
  const ext = file.slice(file.lastIndexOf('.') + 1);
  const entries = SILENCERS.filter((s) => s.exts.includes(ext));
  if (!entries.length) return [];
  const { comments, code } = lex(text, ext);
  const starts = [0];
  for (let at = text.indexOf('\n'); at >= 0; at = text.indexOf('\n', at + 1)) starts.push(at + 1);
  const lineAt = (at: number): number => {
    let low = 0;
    for (let high = starts.length - 1; low < high;) {
      const mid = (low + high + 1) >> 1;
      if (starts[mid]! <= at) low = mid; else high = mid - 1;
    }
    return low + 1;
  };
  const out: Directive[] = [];
  const found = (s: typeof entries[number], m: RegExpExecArray, from: number, to: number, enables: boolean): void => {
    out.push({ file, line: lineAt(from + (s.code ? 0 : m.index)), end: lineAt(Math.max(from, to - 1)), directive: m[0].replace(/\s+/g, ' ').trim(), tools: s.tools, from, to, ...(enables ? { enables: true as const } : {}) });
  };
  for (const s of entries) {
    if (s.code) for (const m of code.matchAll(new RegExp(s.at.source, 'g'))) found(s, m, m.index, m.index + m[0].length, false);
    else for (const c of comments) {
      const inside = text.slice(c.from, c.to);
      const enable = s.enable?.exec(inside);
      const m = enable ?? s.at.exec(inside);
      if (m) found(s, m, c.from, c.to, !!enable);
    }
  }
  return out.sort((a, b) => a.from - b.from);
}

const unquoted = (path: string): string => path.slice(1, -1).replace(/\\(?:([0-7]{3})|(.))/g, (_, octal: string | undefined, c: string) => (octal ? String.fromCharCode(parseInt(octal, 8)) : { t: '\t', n: '\n' }[c] ?? c));

export function addedSilencers(diff: string, head: (file: string) => string | null): Added[] {
  const hunks = new Map<string, { from: number; lines: number; removed: string[] }[]>();
  let file = '';
  let left = 0;
  for (const l of diff.split('\n')) {
    if (left > 0 && /^[-+]/.test(l)) {
      left--;
      if (l[0] === '-') hunks.get(file)!.at(-1)!.removed.push(l.slice(1));
      continue;
    }
    const m = /^@@ -\d+(?:,(\d+))? \+(\d+)(?:,(\d+))? @@/.exec(l);
    if (m && file) {
      left = Number(m[1] ?? 1) + Number(m[3] ?? 1);
      hunks.set(file, [...(hunks.get(file) ?? []), { from: Number(m[2]), lines: Number(m[3] ?? 1), removed: [] }]);
    } else if (l.startsWith('+++ ')) {
      const path = l.slice(4).replace(/\t$/, '');
      const name = path.startsWith('"') ? unquoted(path) : path;
      file = name.startsWith('b/') ? name.slice(2) : '';
    } else if (l.startsWith('diff --git ')) file = '';
  }
  const out: Added[] = [];
  for (const [path, changed] of hunks) {
    const text = head(path);
    if (text === null) continue;
    const now = directivesIn(path, text);
    const taken = new Set<Directive>();
    for (const { from, lines, removed } of changed) {
      const gone = removed.join('\n');
      const was = directivesIn(path, gone);
      const here = now.filter((d) => lines > 0 && d.line < from + lines && d.end >= from);
      for (const d of here.filter((x) => !x.enables && !taken.has(x))) {
        taken.add(d);
        if (d.line < from && d.end >= from + lines) {
          out.push({ ...d, base: text.slice(d.from, startOf(text, from)) + removed.map((l) => `${l}\n`).join('') + text.slice(startOf(text, from + lines), d.to) });
          continue;
        }
        const at = was.findIndex((w) => w.tools === d.tools && !w.enables);
        const base = at < 0 ? null : was.splice(at, 1)[0]!;
        if (base?.directive !== d.directive) out.push({ ...d, base: base ? gone.slice(base.from, base.to) : null });
      }
      for (const w of was.filter((x) => x.enables && !here.some((d) => d.enables && d.tools === x.tools))) {
        const line = lines > 0 ? from : from + 1;
        const offset = startOf(text, line);
        out.push({ ...w, file: path, line, end: line, directive: `${w.directive}, removed`, from: offset, to: offset, base: `${gone.slice(gone.lastIndexOf('\n', w.from) + 1, after(gone, w.to))}\n` });
      }
    }
  }
  return out;
}
const startOf = (text: string, line: number): number => Math.min(text.length, text.split('\n').slice(0, line - 1).join('\n').length + (line > 1 ? 1 : 0));
const after = (text: string, at: number): number => (text.indexOf('\n', at) < 0 ? text.length : text.indexOf('\n', at));

export function silences(runner: string, d: Directive, scripts: Record<string, unknown> = {}, depth = 0): boolean {
  const words = runner.split(/[\s;&|()'"`=]+/).filter(Boolean).map((w) => basename(w).replace(/(?<=.)@[\w.^~-]+$/, '').replace(/\.(?:[cm]?js|exe|cmd)$/, ''));
  if (d.tools.includes('cargo') && words.includes('fmt')) return false;
  if (words.some((w) => d.tools.includes(w) || WRAPPERS.includes(w) || w.endsWith('.sh'))) return true;
  return depth < 3 && words.some((w) => Object.hasOwn(scripts, w) && typeof scripts[w] === 'string' && silences(scripts[w], d, scripts, depth + 1));
}

export function bared(text: string, directives: Added[]): string {
  const breaks = (s: string): number => s.split('\n').length - 1;
  let out = text;
  let before = Infinity;
  for (const d of [...directives].sort((a, b) => b.from - a.from || b.to - a.to)) {
    if (d.to > before) continue;
    before = d.from;
    if (d.from === d.to) { out = out.slice(0, d.from) + (d.base ?? '') + out.slice(d.to); continue; }
    const cut = text.slice(d.from, d.to);
    const base = d.base !== null && breaks(d.base) > breaks(cut) ? d.base.replace(/\s*\n\s*/g, ' ') : d.base;
    const from = base === null ? d.from - /[ \t]*$/.exec(text.slice(0, d.from))![0].length : d.from;
    out = out.slice(0, from) + (base ?? '') + '\n'.repeat(breaks(cut) - breaks(base ?? '')) + out.slice(d.to);
  }
  return out;
}

export interface Silenced { file: string; line: number; directive: string; hid: string[] }
interface Failed { test: string; file: string; line: number; stack: string | null; message: string }

export function unhidden<F extends Failed>(mine: Added[], failures: F[], dir: string): { directives: Silenced[]; texts: string[]; failures: F[] } {
  const texts = failures.map((f) => ((f.test === '(run)' ? f.stack : null) ?? f.message).split(`${dir}/`).join('') || f.test || 'a failure with no message');
  const names = (t: string, file: string): boolean => new RegExp(`(?<![\\w./-])${file.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\\w-])`).test(t);
  const hid = (d: Added): string[] => texts.filter((t) => names(t, d.file) || !mine.some((x) => names(t, x.file)));
  const named = mine.map((d) => `${d.file}:${d.line} ${d.directive}`).join(', ');
  const over = (t: string): Added => mine.find((d) => hid(d).includes(t)) ?? mine[0]!;
  return {
    texts, directives: mine.map((d) => ({ file: d.file, line: d.line, directive: d.directive, hid: hid(d) })),
    failures: failures.map((f, i) => ({ ...f, test: named, file: over(texts[i]!).file, line: over(texts[i]!).line, message: texts[i]! })),
  };
}

export function approvedByYou(waivers: Waiver[], agent: string, check: string, error: string, now: number): boolean {
  const same = (text: string): string => text.replace(/\s+/g, ' ').trim();
  return waivers.some((w) => w.check === check && w.approved_by !== agent && ('date' in w.ends ? w.ends.date > now : !w.ends.met) && same(w.error) === same(error));
}

export const hiddenReasons = (check: string, directives: Silenced[], ended: string): string[] => directives.map((d) => `${check}: ${d.directive} at ${d.file}:${d.line} hid ${d.hid.join('; ').slice(0, 2000) || `a run that ended ${ended}`}`);
