#!/usr/bin/env node
const { readFileSync, readdirSync, statSync } = require('node:fs');
const { join, relative, resolve } = require('node:path');

function read(text) {
  let code = '';
  const comments = [];
  let line = 1;
  let i = 0;
  while (i < text.length) {
    const ch = text[i];
    if (ch === '#') {
      const end = text.indexOf('\n', i) < 0 ? text.length : text.indexOf('\n', i);
      comments.push({ line, text: text.slice(i, end) });
      code += ' '.repeat(end - i);
      i = end;
    } else if (ch === '"' || ch === "'") {
      const quote = text.slice(i, i + 3) === ch.repeat(3) ? ch.repeat(3) : ch;
      code += quote;
      i += quote.length;
      while (i < text.length && text.slice(i, i + quote.length) !== quote) {
        if (text[i] === '\\') { code += '  '; i += 2; continue; }
        if (text[i] === '\n') line++;
        code += text[i] === '\n' ? '\n' : ' ';
        i++;
      }
      code += quote;
      i += quote.length;
    } else {
      if (ch === '\n') line++;
      code += ch;
      i++;
    }
  }
  return { code, comments };
}

function lint(file) {
  const { code, comments } = read(readFileSync(file, 'utf8'));
  const lines = code.split('\n');
  const problems = [];
  lines.forEach((text, index) => {
    const plain = /^(\s*)import\s+(.+)$/.exec(text);
    const from = /^(\s*)from\s+[\w.]+\s+import\s+(.+)$/.exec(text);
    const list = plain?.[2] ?? from?.[2];
    if (list === undefined) return;
    for (const part of list.split(',')) {
      const words = part.trim().split(/\s+as\s+/);
      const module = words[0].trim();
      const bound = (words[1] ?? module).trim().split('.')[0];
      if (!bound || bound === '*') continue;
      const used = lines.some((other, at) => at !== index && new RegExp(`(?<![\\w.])${bound}(?![\\w])`).test(other));
      if (!used) problems.push({ line: index + 1, column: text.indexOf(module, text.indexOf('import') + 6) + 1, code: 'F401', message: `\`${module}\` imported but unused` });
    }
  });
  const off = (p) => comments.some((c) => {
    const noqa = /#\s*noqa(?::\s*([A-Z]+[0-9]+(?:[,\s]+[A-Z]+[0-9]+)*))?/i.exec(c.text);
    return !!noqa && c.line === p.line && (!noqa[1] || noqa[1].split(/[,\s]+/).includes(p.code));
  });
  return problems.filter((p) => !off(p));
}

function filesOf(path) {
  if (statSync(path).isDirectory()) return readdirSync(path).sort().flatMap((name) => (name.startsWith('.') ? [] : filesOf(join(path, name))));
  return path.endsWith('.py') ? [path] : [];
}

const [command, ...rest] = process.argv.slice(2);
if (command !== 'check') {
  process.stderr.write('error: this stand-in reads only `ruff check <paths>`\n');
  process.exit(2);
}
let count = 0;
for (const arg of rest.filter((a) => !a.startsWith('-'))) {
  for (const file of filesOf(resolve(arg))) {
    for (const p of lint(file)) {
      count++;
      process.stdout.write(`${relative(process.cwd(), file)}:${p.line}:${p.column}: ${p.code} [*] ${p.message}\n`);
    }
  }
}
process.stdout.write(count ? `Found ${count} error${count === 1 ? '' : 's'}.\n` : 'All checks passed!\n');
process.exit(count ? 1 : 0);
