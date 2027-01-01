import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';

export const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex');
const linkedBlocks = (lock, crates) => lock.split('\n\n').filter((block) => crates.includes(block.match(/name = "(.+)"\nversion = "(.+)"/)?.slice(1).join(' '))).join('\n\n');

export function sourceDigest(root, path, crates) {
  const text = readFileSync(join(root, path));
  return sha256(path === 'Cargo.lock' ? linkedBlocks(text.toString('utf8'), crates) : text).slice(0, 16);
}

function crateOf(files, path) {
  let folder = dirname(path);
  while (folder !== '.' && !files[`${folder}/Cargo.toml`]) folder = dirname(folder);
  return folder === '.' ? path : folder;
}

function compared(root, record, module) {
  const { tool, wasm, crates, files } = JSON.parse(readFileSync(join(root, record), 'utf8'));
  const changed = new Map();
  for (const [path, digest] of Object.entries(files)) {
    if (existsSync(join(root, path)) && sourceDigest(root, path, crates) === digest) continue;
    const crate = crateOf(files, path);
    changed.set(crate, [...(changed.get(crate) ?? []), path]);
  }
  const built = tool ?? module;
  const stale = [...changed].map(([crate, paths]) => `${built} was built before ${crate} changed (${paths.join(', ')})`);
  if (sha256(readFileSync(join(root, module))) !== wasm) stale.unshift(`${module} isn't the build ${tool ? `of ${tool} ` : ''}that ${record} records`);
  return { built, count: Object.keys(files).length, stale };
}

export function checkBuilt({ root, label, what, record, module, rebuild }) {
  let found;
  try {
    found = compared(root, record, module);
  } catch (error) {
    console.log(`BLOCKED ${label}: ${what} can't be compared with its crates (${error.message}); build it with ${rebuild}`);
    process.exit(2);
  }
  for (const why of found.stale) console.log(`FAIL ${label}: ${why}; build it again with ${rebuild}`);
  if (!found.stale.length) console.log(`PASS ${label}: ${found.built} was built from the checkout's text of the ${found.count} files it links`);
  process.exit(found.stale.length ? 1 : 0);
}
