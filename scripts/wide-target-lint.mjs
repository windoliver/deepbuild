import { readdirSync, readFileSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { stripRust } from './rust-source.mjs';
import { lintRoot } from './lint-root.mjs';

const { root, needs, some } = lintRoot('wide-target', 'wide-target-lint');
needs('crates');

const WIDE = /\b(?:Rgba32Float|Rgba32Uint|Rgba32Sint)\b/g;
const PATTERN_AFTER = /^\s*(?:=>|\|)/;
const COMPARED_BEFORE = /(?:==|!=)\s*(?:[\w:]*::)?$/;
const COMMENT_OR_ATTRIBUTE = /^\s*(?:\/\/|#\[|#!\[)/;
const REASON = /half[- ]float|\bf16\b|16-bit|\bexact/i;

const rustFiles = (dir) => readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
  const path = join(dir, entry.name);
  if (entry.isDirectory()) return entry.name === 'target' ? [] : rustFiles(path);
  return entry.name.endsWith('.rs') ? [path] : [];
});

const renderCrates = readdirSync(join(root, 'crates'), { withFileTypes: true })
  .filter((entry) => entry.isDirectory() && /^deep-.+-render$/.test(entry.name))
  .map((entry) => join(root, 'crates', entry.name));
const files = some(renderCrates.flatMap(rustFiles), 'Rust file under crates/deep-*-render').sort();

const commentOf = (line) => {
  const at = line.indexOf('//');
  return at < 0 ? '' : line.slice(at);
};

function besideComments(commented, code, at) {
  const found = [commentOf(commented[at])];
  for (let up = at - 1; up >= 0 && COMMENT_OR_ATTRIBUTE.test(commented[up]) && !code[up].replace(/#!?\[.*\]/, '').trim(); up--) {
    found.push(commentOf(commented[up]));
  }
  return found.filter(Boolean).map((comment) => comment.replace(/^\/\/[/!]?\s*(?:wide-target:\s*)?/, '')).reverse().join(' ');
}

const listed = [];
const findings = [];
for (const file of files) {
  const path = relative(root, file).split(sep).join('/');
  const text = readFileSync(file, 'utf8');
  const code = stripRust(text).split('\n');
  const commented = stripRust(text, { keepComments: true }).split('\n');
  for (const [at, line] of code.entries()) {
    for (const match of line.matchAll(WIDE)) {
      const after = line.slice(match.index + match[0].length);
      const before = line.slice(0, match.index);
      if (PATTERN_AFTER.test(after) || COMPARED_BEFORE.test(before)) continue;
      const reason = besideComments(commented, code, at);
      const where = `${path}:${at + 1}: ${match[0]}, 16 bytes a pixel`;
      if (REASON.test(reason)) listed.push(`${where}: ${reason}`);
      else findings.push(where);
    }
  }
}

for (const line of listed) console.log(`LIST wide-target: ${line}`);
for (const line of findings) console.log(`FAIL wide-target: ${line}, states no reason`);
if (findings.length) {
  console.log('  Fix: make the target Rgba16Float, holding its pass fixtures within their tolerance, or state beside its format, in a `// wide-target:` comment on its line or just above, the error a half float target shows there and where.');
  process.exit(1);
}
console.log(`PASS wide-target: ${listed.length} targets wider than 8 bytes a pixel, each stating its reason, in ${files.length} files read`);
