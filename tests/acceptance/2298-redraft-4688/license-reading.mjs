import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const [root, repeatsText] = process.argv.slice(2);
const repeats = Number(repeatsText);
if (!root || !Number.isSafeInteger(repeats) || repeats < 1) {
  console.log(JSON.stringify({ error: 'usage: license-reading.mjs <checkout root> <repeats>' }));
  process.exit(2);
}
const licenses = JSON.parse(readFileSync(join(root, 'scripts', 'repo-rules.json'), 'utf8')).licenses;
const started = performance.now();
const reader = await import(pathToFileURL(join(root, 'scripts', 'licenses.mjs')).href);
let findings = [];
for (let round = 0; round < repeats; round += 1) findings = reader.licenseFindings(root, licenses);
const totalMs = performance.now() - started;
console.log(JSON.stringify({ ms: totalMs / repeats, totalMs, repeats, findings }));
