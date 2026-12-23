import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const TRAIN_RECORD = 'crates/deep-train/built.json';
export const TRAIN_WASM = 'packages/jobs/train/tool/logic_bg.wasm';
const REBUILD = 'node scripts/train-wasm.mjs';

const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex');
const linkedBlocks = (lock, crates) => lock.split('\n\n').filter((block) => crates.includes(block.match(/name = "(.+)"\nversion = "(.+)"/)?.slice(1).join(' '))).join('\n\n');

export const wasmDigest = (root) => sha256(readFileSync(join(root, TRAIN_WASM)));
export function sourceDigest(root, path, crates) {
  const text = readFileSync(join(root, path));
  return sha256(path === 'Cargo.lock' ? linkedBlocks(text.toString('utf8'), crates) : text).slice(0, 16);
}

function crateOf(files, path) {
  let folder = dirname(path);
  while (folder !== '.' && !files[`${folder}/Cargo.toml`]) folder = dirname(folder);
  return folder === '.' ? path : folder;
}

function staleTrainTool(root) {
  const { tool, wasm, crates, files } = JSON.parse(readFileSync(join(root, TRAIN_RECORD), 'utf8'));
  const changed = new Map();
  for (const [path, digest] of Object.entries(files)) {
    if (existsSync(join(root, path)) && sourceDigest(root, path, crates) === digest) continue;
    const crate = crateOf(files, path);
    changed.set(crate, [...(changed.get(crate) ?? []), path]);
  }
  const stale = [...changed].map(([crate, paths]) => `${tool} was built before ${crate} changed (${paths.join(', ')})`);
  if (wasmDigest(root) !== wasm) stale.unshift(`${TRAIN_WASM} isn't the build of ${tool} that ${TRAIN_RECORD} records`);
  return { tool, count: Object.keys(files).length, stale };
}

if (import.meta.main) {
  const at = process.argv.indexOf('--root');
  const root = at >= 0 ? process.argv[at + 1] : fileURLToPath(new URL('../', import.meta.url));
  let found;
  try {
    found = staleTrainTool(root);
  } catch (error) {
    console.log(`BLOCKED train-tool: the train job's tool can't be compared with its crates (${error.message}); build it with ${REBUILD}`);
    process.exit(2);
  }
  for (const why of found.stale) console.log(`FAIL train-tool: ${why}; build it again with ${REBUILD}`);
  if (!found.stale.length) console.log(`PASS train-tool: ${found.tool} was built from the checkout's text of the ${found.count} files it links`);
  process.exit(found.stale.length ? 1 : 0);
}
