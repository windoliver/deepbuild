import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { lintRoot } from './lint-root.mjs';
import { stripRust } from './rust-source.mjs';

const CATALOG = 'crates/deep-module-catalog/src/lib.rs';

const { root, needs } = lintRoot('module lists', 'module-lists-lint');
needs(CATALOG, 'crates');

const constructors = () => {
  const source = readFileSync(join(root, CATALOG), 'utf8');
  const body = source.slice(source.indexOf('pub fn module('));
  return [...body.matchAll(/"([\w.-]+)"\s*=>\s*([\w:]+)\(/g)].map(([, name, callee]) => ({ name, callee }));
};

const rustFiles = (dir) => readdirSync(dir).flatMap((name) => {
  const path = join(dir, name);
  return statSync(path).isDirectory() ? rustFiles(path) : name.endsWith('.rs') ? [path] : [];
});

const closing = (code, open) => {
  let depth = 0;
  for (let i = open; i < code.length; i++) {
    if (code[i] === '{') depth++;
    else if (code[i] === '}' && --depth === 0) return i;
  }
  return code.length;
};

const bodyOpen = (code, from) => {
  let depth = 0;
  for (let i = from; i < code.length; i++) {
    if ('([<'.includes(code[i])) depth++;
    else if (')]>'.includes(code[i]) && code[i - 1] !== '-') depth--;
    else if (depth === 0 && code[i] === ';') return -1;
    else if (depth === 0 && code[i] === '{') return i;
  }
  return -1;
};

const functionBodies = (code) => [...code.matchAll(/\bfn\s+\w+/g)].flatMap((found) => {
  const open = bodyOpen(code, found.index);
  return open === -1 ? [] : [{ name: found[0].split(/\s+/)[1], start: open, end: closing(code, open) }];
});

const lineAt = (code, index) => code.slice(0, index).split('\n').length;

const shipped = constructors();
if (!shipped.length) {
  console.log(`BLOCKED module lists: ${CATALOG} builds no module this lint can read in its fn module\n  Fix: keep each arm of deep_module_catalog::module as "<name>" => <crate path>(...)`);
  process.exit(2);
}
const calls = shipped.map(({ name, callee }) => ({ name, call: new RegExp(`(?<![\\w:])${callee.replaceAll(':', '\\:')}\\s*\\(`, 'g') }));
const findings = [];
for (const crate of readdirSync(join(root, 'crates'))) {
  const src = join(root, 'crates', crate, 'src');
  if (crate === 'deep-module-catalog' || !statSync(join(root, 'crates', crate)).isDirectory()) continue;
  let files;
  try { files = rustFiles(src); } catch { continue; }
  for (const file of files) {
    const code = stripRust(readFileSync(file, 'utf8'));
    const bodies = functionBodies(code).map((body) => ({
      ...body,
      modules: [...new Set(calls.flatMap(({ name, call }) => [...code.slice(body.start, body.end).matchAll(call)].map(() => name)))],
    }));
    const lists = bodies.filter((b) => b.modules.length > 1);
    for (const list of lists.filter((b) => !lists.some((inner) => inner !== b && inner.start > b.start && inner.end < b.end))) {
      findings.push(`FAIL module lists: ${relative(root, file)}:${lineAt(code, list.start)}: fn ${list.name} builds ${list.modules.join(', ')}, a second list of shipped modules beside ${CATALOG}\n  Fix: take the modules from deep_module_catalog::modules(<set>), or deep_module_catalog::module(<name>) for one`);
    }
  }
}
for (const line of findings) console.log(line);
if (findings.length) process.exit(1);
console.log(`PASS module lists: ${shipped.length} shipped modules, built only in ${CATALOG}`);
