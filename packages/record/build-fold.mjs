import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
const dist = new URL('./dist/', import.meta.url);
const hash = createHash('sha256');
const seen = new Set();
const walk = (name) => {
  if (seen.has(name)) return;
  seen.add(name);
  const text = readFileSync(new URL(name, dist), 'utf8');
  hash.update(`${name}\0${text}\0`);
  for (const [, next] of text.matchAll(/from '\.\/([^']+\.js)'/g)) walk(next);
};
walk('projections.js');
writeFileSync(new URL('fold.json', dist), `${JSON.stringify({ digest: hash.digest('hex') })}\n`);
