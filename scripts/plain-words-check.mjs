#!/usr/bin/env node
import { readFileSync } from 'node:fs';

const at = process.argv.indexOf('--list');
const file = at > 0 ? process.argv[at + 1] : 'contracts/plain-words.json';
let list;
try {
  list = JSON.parse(readFileSync(file, 'utf8'));
} catch (why) {
  console.log(`BLOCKED plain words check: ${file} can't be read: ${why.message}`);
  process.exit(2);
}
const problems = [];
for (const [key, says] of [['words', 'a plain word'], ['detail_only', 'what a plain surface says instead']]) {
  const entries = list?.[key];
  if (typeof entries !== 'object' || entries === null || Array.isArray(entries)) {
    problems.push(`${file} holds no "${key}" object of word to ${says}`);
    continue;
  }
  for (const [word, text] of Object.entries(entries)) {
    if (typeof text !== 'string' || !text.trim()) problems.push(`"${word}" in ${key} has neither a plain word nor what to say instead: give it ${says}`);
  }
}
for (const problem of problems) console.log(`FAIL plain words check: ${problem}`);
console.log(`plain words check: ${problems.length} failing`);
process.exit(problems.length ? 1 : 0);
