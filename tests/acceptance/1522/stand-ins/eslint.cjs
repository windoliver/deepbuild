#!/usr/bin/env node
const { readFileSync, readdirSync, statSync } = require('node:fs');
const { join, resolve } = require('node:path');

const GLOBALS = new Set(['console', 'process', 'Math', 'Number', 'String', 'Object', 'Array', 'JSON', 'undefined', 'globalThis']);
const KEYWORDS = new Set(['break', 'case', 'catch', 'class', 'const', 'continue', 'default', 'delete', 'do', 'else', 'export', 'extends', 'false', 'finally', 'for', 'from', 'function', 'if', 'import', 'in', 'instanceof', 'let', 'new', 'null', 'of', 'return', 'switch', 'this', 'throw', 'true', 'try', 'typeof', 'var', 'void', 'while', 'as']);

function read(text) {
  let code = '';
  const comments = [];
  let line = 1;
  let i = 0;
  const blank = (ch) => (ch === '\n' ? '\n' : ' ');
  while (i < text.length) {
    const two = text.slice(i, i + 2);
    if (two === '//') {
      const end = text.indexOf('\n', i) < 0 ? text.length : text.indexOf('\n', i);
      comments.push({ line, text: text.slice(i + 2, end) });
      code += ' '.repeat(end - i);
      i = end;
    } else if (two === '/*') {
      const end = text.indexOf('*/', i + 2) < 0 ? text.length : text.indexOf('*/', i + 2) + 2;
      comments.push({ line, text: text.slice(i + 2, end - 2), block: true });
      for (const ch of text.slice(i, end)) { code += blank(ch); if (ch === '\n') line++; }
      i = end;
    } else if (text[i] === '"' || text[i] === "'" || text[i] === '`') {
      const quote = text[i];
      code += quote;
      i++;
      while (i < text.length && text[i] !== quote) {
        if (text[i] === '\\') { code += '  '; i += 2; continue; }
        if (text[i] === '\n') line++;
        code += blank(text[i]);
        i++;
      }
      code += quote;
      i++;
    } else {
      if (text[i] === '\n') line++;
      code += text[i];
      i++;
    }
  }
  return { code, comments };
}

const rulesOf = (list) => (list ?? '').split(' -- ')[0].split(',').map((r) => r.trim()).filter(Boolean);

function lint(file) {
  const { code, comments } = read(readFileSync(file, 'utf8'));
  const at = (index) => {
    const before = code.slice(0, index);
    const line = before.split('\n').length;
    return { line, column: index - before.lastIndexOf('\n') };
  };
  const problems = [];
  for (const m of code.matchAll(/(?<![\w$.])console\s*\.\s*[A-Za-z_$][\w$]*/g)) problems.push({ ...at(m.index), rule: 'no-console', message: 'Unexpected console statement.' });
  const declared = new Set(GLOBALS);
  for (const m of code.matchAll(/(?<![\w$])(?:function\*?|class|const|let|var)\s+([A-Za-z_$][\w$]*)/g)) declared.add(m[1]);
  for (const m of code.matchAll(/(?<![\w$])function\*?\s*[\w$]*\s*\(([^)]*)\)/g)) for (const p of m[1].split(',')) declared.add(p.trim().split(/\s|=/)[0]);
  for (const m of code.matchAll(/\(([^()]*)\)\s*=>/g)) for (const p of m[1].split(',')) declared.add(p.trim().split(/\s|=/)[0]);
  for (const m of code.matchAll(/(?<![\w$])([A-Za-z_$][\w$]*)\s*=>/g)) declared.add(m[1]);
  for (const m of code.matchAll(/(?<![\w$])import\s+(?:([\w$]+)|\{([^}]*)\}|\*\s+as\s+([\w$]+))/g)) {
    for (const name of [m[1], m[3], ...(m[2] ?? '').split(',').map((n) => n.trim().split(/\s+as\s+/).pop())]) if (name) declared.add(name);
  }
  for (const m of code.matchAll(/(?<![\w$])[A-Za-z_$][\w$]*/g)) {
    const name = m[0];
    if (KEYWORDS.has(name) || declared.has(name)) continue;
    if (/\.\s*$/.test(code.slice(0, m.index))) continue;
    problems.push({ ...at(m.index), rule: 'no-undef', message: `'${name}' is not defined.` });
  }
  const off = (p) => comments.some((c) => {
    const next = /^\s*eslint-disable-next-line(?:\s+(.*))?\s*$/s.exec(c.text);
    if (next && c.line + 1 === p.line) return !rulesOf(next[1]).length || rulesOf(next[1]).includes(p.rule);
    const same = /^\s*eslint-disable-line(?:\s+(.*))?\s*$/s.exec(c.text);
    if (same && c.line === p.line) return !rulesOf(same[1]).length || rulesOf(same[1]).includes(p.rule);
    const whole = c.block ? /^\s*eslint-disable(?:\s+(.*))?\s*$/s.exec(c.text) : null;
    return !!whole && c.line <= p.line && (!rulesOf(whole[1]).length || rulesOf(whole[1]).includes(p.rule));
  });
  return problems.filter((p) => !off(p)).sort((a, b) => a.line - b.line || a.column - b.column);
}

function filesOf(path) {
  if (statSync(path).isDirectory()) return readdirSync(path).sort().flatMap((name) => (name === 'node_modules' ? [] : filesOf(join(path, name))));
  return /\.[cm]?js$/.test(path) ? [path] : [];
}

let count = 0;
for (const arg of process.argv.slice(2).filter((a) => !a.startsWith('-'))) {
  for (const file of filesOf(resolve(arg))) {
    const problems = lint(file);
    if (!problems.length) continue;
    count += problems.length;
    process.stdout.write(`\n${file}\n${problems.map((p) => `  ${p.line}:${p.column}  error  ${p.message}  ${p.rule}`).join('\n')}\n`);
  }
}
if (count) process.stdout.write(`\n✖ ${count} problem${count === 1 ? '' : 's'} (${count} error${count === 1 ? '' : 's'}, 0 warnings)\n\n`);
process.exit(count ? 1 : 0);
