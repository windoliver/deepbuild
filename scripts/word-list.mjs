import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { prose } from './doc-links.mjs';
import { lintRoot } from './lint-root.mjs';

const LIST = 'contracts/window-words.json';
const { root, needs } = lintRoot('words', 'word-list');
needs(LIST);
const { docs, words } = JSON.parse(readFileSync(join(root, LIST), 'utf8'));
const unworded = (line) => line.replace(/(`+).+?\1|<[^>]*>|\]\([^)]*\)/g, ' ');
const pattern = (word) => new RegExp(`\\b${word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}s?\\b`, 'i');

const findings = [];
for (const [audience, paths] of Object.entries(docs)) {
  const never = words.filter((word) => word.in.includes(audience));
  for (const path of paths) {
    needs(path);
    for (const { number, line } of prose(readFileSync(join(root, path), 'utf8'))) {
      const text = unworded(line);
      for (const { never: word, say } of never) {
        if (pattern(word).test(text)) findings.push(`FAIL words: ${path}:${number}: ${word}; the glossary says ${say}`);
      }
    }
  }
}
for (const line of findings) console.log(line);
if (!findings.length) console.log(`PASS words: ${Object.values(docs).flat().length} docs say the window's words`);
process.exit(findings.length ? 1 : 0);
