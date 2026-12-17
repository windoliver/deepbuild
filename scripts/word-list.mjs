import { existsSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { prose } from './doc-links.mjs';

const LIST = 'contracts/window-words.json';
const at = process.argv.indexOf('--root');
const root = at > 0 ? resolve(process.argv[at + 1]) : fileURLToPath(new URL('../', import.meta.url));
const { docs, words } = JSON.parse(readFileSync(join(root, LIST), 'utf8'));
const unworded = (line) => line.replace(/(`+).+?\1|<[^>]*>|\]\([^)]*\)/g, ' ');

const findings = [];
for (const [audience, paths] of Object.entries(docs)) {
  const never = words.filter((word) => word.in.includes(audience));
  for (const path of paths) {
    if (!existsSync(join(root, path))) {
      findings.push(`FAIL words: ${path}: the ${audience} doc ${LIST} names is missing`);
      continue;
    }
    for (const { number, line } of prose(readFileSync(join(root, path), 'utf8'))) {
      const text = unworded(line);
      for (const { never: word, say } of never) {
        if (new RegExp(`\\b${word}s?\\b`, 'i').test(text)) findings.push(`FAIL words: ${path}:${number}: ${word}; the glossary says ${say}`);
      }
    }
  }
}
for (const line of findings) console.log(line);
if (!findings.length) console.log(`PASS words: ${Object.values(docs).flat().length} docs say the window's words`);
process.exit(findings.length ? 1 : 0);
