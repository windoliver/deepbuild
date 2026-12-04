import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import ts from 'typescript';
import { lintRoot } from './lint-root.mjs';

const PERSON = /\byour answers?\b|\byou said\b|\bonce you say\b|\byou typed\b|\byour (?:authority|words)\b/i;

const { root, needs, some } = lintRoot('agent lines', 'agent-lines-lint');
const files = (dir, ext) => readdirSync(dir).flatMap((name) => {
  const path = join(dir, name);
  return statSync(path).isDirectory() ? files(path, ext) : ext.test(name) && !name.endsWith('.d.ts') ? [path] : [];
});

needs('packages/hub/src', 'crates/deep-hook/src');
const lines = [];
for (const path of some(files(join(root, 'packages/hub/src'), /\.ts$/), 'TypeScript file under packages/hub/src')) {
  const source = ts.createSourceFile(path, readFileSync(path, 'utf8'), ts.ScriptTarget.Latest, true);
  const visit = (node) => {
    let text;
    if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) text = node.text;
    else if (ts.isTemplateExpression(node)) text = node.head.text + node.templateSpans.map((s) => `\${…}${s.literal.text}`).join('');
    if (text?.startsWith('DeepBuild ')) lines.push({ path, line: source.getLineAndCharacterOfPosition(node.getStart()).line + 1, text });
    ts.forEachChild(node, visit);
  };
  visit(source);
}
for (const path of some(files(join(root, 'crates/deep-hook/src'), /\.rs$/), 'Rust file under crates/deep-hook/src')) {
  readFileSync(path, 'utf8').split('\n').forEach((row, i) => {
    for (const m of row.matchAll(/"(DeepBuild (?:[^"\\]|\\.)*)"/g)) lines.push({ path, line: i + 1, text: m[1] });
  });
}
const rules = join(root, 'crates/deep-hook/default-rules.json');
if (existsSync(rules)) {
  const raw = readFileSync(rules, 'utf8');
  const rows = raw.split('\n');
  for (const [name, rule] of Object.entries(JSON.parse(raw).entries ?? {})) {
    for (const field of ['reason', 'next_step']) {
      if (typeof rule?.[field] !== 'string') continue;
      const line = rows.findIndex((r) => r.includes(`"${name}"`)) + 1;
      lines.push({ path: rules, line, text: `${name}.${field}: ${rule[field]}` });
    }
  }
}

const found = lines.filter((l) => PERSON.test(l.text));
for (const f of found) console.log(`FAIL agent lines: ${relative(root, f.path)}:${f.line}: "${f.text}" says "${PERSON.exec(f.text)[0]}" of the person`);
if (found.length) {
  console.log(`  Fix: in a line an agent reads, "you" is the agent: name the person as "the person", and where it waits on an answer, end with the ask's address ask/<id>.`);
  process.exit(1);
}
console.log(`PASS agent lines: ${lines.length} strings read`);
