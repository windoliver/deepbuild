#!/usr/bin/env node
const { existsSync, readFileSync, readdirSync, statSync } = require('node:fs');
const { join, relative } = require('node:path');

function read(text) {
  let code = '';
  let i = 0;
  const blank = (to) => {
    const end = Math.min(text.length, Math.max(to, i + 1));
    code += text.slice(i, end).replace(/[^\n]/g, ' ');
    i = end;
  };
  const after = (mark, from) => (text.indexOf(mark, from) < 0 ? text.length : text.indexOf(mark, from) + mark.length);
  while (i < text.length) {
    const near = text.slice(i, i + 16);
    const raw = !/\w/.test(text[i - 1] ?? '') ? /^b?r(#*)"/.exec(near) : null;
    const char = /^'(?:\\[^\n]{1,9}?|[^\\'\n])'/.exec(near);
    if (raw) blank(after(`"${raw[1]}`, i + raw[0].length));
    else if (char) blank(i + char[0].length);
    else if (text[i] === '"') {
      let to = i + 1;
      while (to < text.length && text[to] !== '"') to += text[to] === '\\' ? 2 : 1;
      blank(to + 1);
    } else if (text.startsWith('//', i)) blank(text.indexOf('\n', i) < 0 ? text.length : text.indexOf('\n', i));
    else if (text.startsWith('/*', i)) {
      let depth = 1;
      let to = i + 2;
      while (to < text.length && depth > 0) {
        if (text.startsWith('/*', to)) { depth++; to += 2; } else if (text.startsWith('*/', to)) { depth--; to += 2; } else to++;
      }
      blank(to);
    } else code += text[i++];
  }
  return code;
}

const ALLOWS = /#\s*\[\s*allow\s*\(([^)\]]*)\)\s*\]/g;
const quiets = (list) => list.split(',').map((name) => name.trim()).some((name) => name === 'unused' || name === 'dead_code' || name === 'clippy::all' || name === 'warnings');

function lint(file, shown) {
  const text = readFileSync(file, 'utf8');
  const code = read(text);
  const lines = code.split('\n');
  const source = text.split('\n');
  if ([...code.matchAll(/#!\s*\[\s*allow\s*\(([^)\]]*)\)\s*\]/g)].some((m) => quiets(m[1]))) return [];
  const problems = [];
  lines.forEach((line, index) => {
    const item = /^(\s*)fn\s+([A-Za-z_]\w*)/.exec(line);
    if (!item || item[2] === 'main') return;
    const name = item[2];
    const used = lines.some((other, at) => new RegExp(`(?<![\\w])${name}(?![\\w])`).test(at === index ? other.slice(item[0].length) : other));
    if (used) return;
    let above = index - 1;
    let allowed = false;
    while (above >= 0 && /^\s*(#\s*\[.*\]\s*)?$/.test(lines[above]) && (lines[above].trim() !== '' || /^\s*(\/\/|\/\*)/.test(source[above]))) {
      if ([...lines[above].matchAll(ALLOWS)].some((m) => quiets(m[1]))) allowed = true;
      above--;
    }
    if (allowed) return;
    const column = item[1].length + 4;
    const gutter = ' '.repeat(String(index + 1).length);
    problems.push([
      `error: function \`${name}\` is never used`,
      `${gutter}--> ${shown}:${index + 1}:${column}`,
      `${gutter} |`,
      `${index + 1} | ${source[index]}`,
      `${gutter} | ${' '.repeat(column - 1)}${'^'.repeat(name.length)}`,
      `${gutter} |`,
      `${gutter} = note: \`-D dead-code\` implied by \`-D warnings\``,
      `${gutter} = help: to override \`-D warnings\` add \`#[expect(dead_code)]\` or \`#[allow(dead_code)]\``,
      '',
    ].join('\n'));
  });
  return problems;
}

function filesOf(path) {
  if (!existsSync(path)) return [];
  if (statSync(path).isDirectory()) return readdirSync(path).sort().flatMap((name) => (name.startsWith('.') ? [] : filesOf(join(path, name))));
  return path.endsWith('.rs') ? [path] : [];
}

const args = process.argv.slice(2);
const strict = args.includes('-D') && args[args.indexOf('-D') + 1] === 'warnings';
if (args[0] !== 'clippy' || !strict || !existsSync('Cargo.toml')) {
  process.stderr.write('error: this stand-in reads only `cargo clippy [--offline] -- -D warnings` in a folder with a Cargo.toml\n');
  process.exit(101);
}
const crate = /^\s*name\s*=\s*"([^"]+)"/m.exec(readFileSync('Cargo.toml', 'utf8'))?.[1] ?? 'crate';
process.stderr.write(`    Checking ${crate} v0.1.0\n`);
const problems = filesOf(join(process.cwd(), 'src')).flatMap((file) => lint(file, relative(process.cwd(), file)));
for (const problem of problems) process.stderr.write(`${problem}\n`);
if (problems.length) {
  process.stderr.write(`error: could not compile \`${crate}\` (lib) due to ${problems.length} previous error${problems.length === 1 ? '' : 's'}\n`);
  process.exit(101);
}
process.stderr.write('    Finished `dev` profile [unoptimized + debuginfo] target(s) in 0.01s\n');
