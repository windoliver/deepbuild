import { execFileSync } from 'node:child_process';
import { existsSync, lstatSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const KNOWN = 'scripts/known-failures.json';
export const KNOWN_PARTS = 'known-failures/';
export const PART_NAME = /^[a-z0-9][a-z0-9-]*\.json$/;

export const knownPart = (unit) => `${KNOWN_PARTS}${unit}.json`;

export function knownUnit(id) {
  const head = id.split(' › ')[0];
  const suite = head.match(/^tests\/acceptance\/(\d+)/) ?? head.match(/^cargo\b.*--test\s+acceptance_(\d+)/);
  if (suite) return `acceptance-${suite[1]}`;
  const crate = head.match(/^cargo\b.*-p\s+(\S+)/)?.[1];
  const parts = head.split('/');
  return crate ? `crates-${crate}` : ['packages', 'crates', 'extensions', 'apps', 'spikes'].includes(parts[0]) && parts.length > 2 ? `${parts[0]}-${parts[1]}` : parts.length > 1 ? parts[0] : 'root';
}

export function knownFiles(cwd) {
  const folder = join(cwd, KNOWN_PARTS);
  const parts = existsSync(folder) ? readdirSync(folder).filter((name) => PART_NAME.test(name) && lstatSync(join(folder, name)).isFile()).sort() : [];
  return [KNOWN, ...parts.map((name) => `${KNOWN_PARTS}${name}`)];
}

export function mergeKnown(texts) {
  const all = {};
  for (const text of texts) for (const [key, value] of Object.entries(JSON.parse(text) ?? {})) {
    if (Array.isArray(value)) all[key] = [...(all[key] ?? []), ...value];
    else if (value && typeof value === 'object') all[key] = { ...(all[key] ?? {}), ...value };
    else all[key] = value;
  }
  return all;
}

export const readKnown = (cwd) => mergeKnown(knownFiles(cwd).map((path) => readFileSync(join(cwd, path), 'utf8')));

const composed = (texts) => (texts.length === 1 ? texts[0] : `${JSON.stringify(mergeKnown(texts), null, 2)}\n`);

export function knownText(file) {
  const path = file instanceof URL ? fileURLToPath(file) : String(file);
  const root = dirname(dirname(path));
  return composed([readFileSync(path, 'utf8'), ...knownFiles(root).slice(1).map((part) => readFileSync(join(root, part), 'utf8'))]);
}

export const partsIn = (tree) => tree.split('\n').map((line) => line.match(/^100644 blob \S+\t(.+)$/)?.[1]).filter((path) => path && PART_NAME.test(path.slice(KNOWN_PARTS.length)) && path.startsWith(KNOWN_PARTS)).sort();

export function knownTextAt(cwd, rev) {
  const git = (...args) => execFileSync('git', args, { cwd, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, stdio: ['ignore', 'pipe', 'pipe'] });
  const parts = partsIn(git('ls-tree', rev, '--', KNOWN_PARTS));
  return composed([KNOWN, ...parts].map((path) => git('show', `${rev}:${path}`)));
}
