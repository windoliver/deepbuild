import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
const dist = new URL('./dist/', import.meta.url);
const hash = createHash('sha256');
const seen = new Set();
const shortName = (url) => url.href.match(/([^/]+\/(?:dist|src)\/.+)$/)?.[1] ?? url.href;
const walk = (url) => {
  if (seen.has(url.href)) return;
  seen.add(url.href);
  const text = readFileSync(url, 'utf8');
  hash.update(`${shortName(url)}\0${text}\0`);
  for (const [, spec] of text.matchAll(/from '([^']+)'/g)) {
    if (spec.startsWith('.')) walk(new URL(spec, url));
    else if (spec.startsWith('@deepbuild/')) walk(new URL(import.meta.resolve(spec)));
  }
};
for (const entry of ['projections.js', 'index.js']) walk(new URL(entry, dist));
writeFileSync(new URL('fold.json', dist), `${JSON.stringify({ digest: hash.digest('hex') })}\n`);
