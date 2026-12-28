import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gunzipSync } from 'node:zlib';

const faults = ['versions-as-text', 'pass-with-no-snapshot'];
const freshDays = 14;
const dayMilliseconds = 24 * 60 * 60 * 1000;
const blockBytes = 512;

function filesOf(archive) {
  const tar = gunzipSync(archive);
  const files = [];
  for (let at = 0; at + blockBytes <= tar.length;) {
    const header = tar.subarray(at, at + blockBytes);
    if (header.every((byte) => byte === 0)) break;
    const field = (from, length) => header.subarray(from, from + length).toString('utf8').replace(/\0[\s\S]*$/, '').trim();
    const bytes = parseInt(field(124, 12), 8);
    if (field(156, 1) === '0') files.push({ name: [field(345, 155), field(0, 100)].filter(Boolean).join('/'), seconds: parseInt(field(136, 12), 8), text: tar.subarray(at + blockBytes, at + blockBytes + bytes).toString('utf8') });
    at += blockBytes + Math.ceil(bytes / blockBytes) * blockBytes;
  }
  return files;
}

function cachedSnapshot(row) {
  const file = join(homedir(), '.deepbuild', 'fetched', ...row.path.split('/'));
  if (!existsSync(file)) return { missing: `${row.path} isn't in the cache` };
  const archive = readFileSync(file);
  if (createHash('sha256').update(archive).digest('hex') !== row.sha256) return { missing: `${row.path} in the cache doesn't hash to its pin` };
  const files = filesOf(archive);
  return { files, committed: new Date(Math.max(...files.map(({ seconds }) => seconds)) * 1000) };
}

function crateAdvisories(files) {
  return files.filter(({ name }) => /^[^/]+\/crates\/[^/]+\/[^/]+\.md$/.test(name)).flatMap(({ text }) => {
    const front = /```toml\r?\n([\s\S]*?)\r?\n```/.exec(text)?.[1] ?? '';
    const word = (key) => new RegExp(`^${key}\\s*=\\s*"([^"]*)"`, 'm').exec(front)?.[1];
    const list = (key) => [...(new RegExp(`^${key}\\s*=\\s*\\[([^\\]]*)\\]`, 'm').exec(front)?.[1] ?? '').matchAll(/"([^"]*)"/g)].map(([, range]) => range);
    return word('withdrawn') ? [] : [{ id: word('id'), name: word('package'), informational: word('informational'), patched: list('patched'), unaffected: list('unaffected') }];
  });
}

function npmAdvisories(files) {
  return files.filter(({ name }) => /\/advisories\/github-reviewed\/.*\.json$/.test(name)).flatMap(({ text }) => {
    const advisory = JSON.parse(text);
    if (advisory.withdrawn) return [];
    return (advisory.affected ?? []).filter((affected) => affected.package?.ecosystem === 'npm').flatMap((affected) => (affected.ranges ?? []).map((range) => ({
      id: advisory.id,
      name: affected.package.name,
      introduced: range.events.find((event) => event.introduced)?.introduced ?? '0',
      fixed: range.events.find((event) => event.fixed)?.fixed,
    })));
  });
}

export function matchAdvisories(fault) {
  if (!faults.includes(fault)) throw Error(`a planted step names its fault, one of ${faults.join(', ')}`);
  const root = fileURLToPath(new URL('../', import.meta.url));
  const read = (path) => readFileSync(join(root, ...path.split('/')), 'utf8');
  const numbers = (version) => [0, 1, 2].map((index) => Number(version.split(/[-+]/)[0].split('.')[index] ?? 0));
  const numericallyBelow = (left, right) => {
    const [a, b] = [numbers(left), numbers(right)];
    const differs = [0, 1, 2].find((index) => a[index] !== b[index]);
    return differs !== undefined && a[differs] < b[differs];
  };
  const below = fault === 'versions-as-text' ? (left, right) => left < right : numericallyBelow;
  const holds = (version, comparator) => {
    const [, sign, bound] = /^\s*(>=|<=|>|<|=|\^)?\s*(\S+)\s*$/.exec(comparator) ?? [];
    if (sign === '>=') return !below(version, bound);
    if (sign === '>') return below(bound, version);
    if (sign === '<=') return !below(bound, version);
    if (sign === '<') return below(version, bound);
    return version === bound;
  };
  const within = (version, range) => range.split(',').every((comparator) => holds(version, comparator));
  const ignore = JSON.parse(read('scripts/repo-rules.json')).advisories.ignore;
  const rows = JSON.parse(read('scripts/fetch-lock.json')).files;
  const pinned = { rust: rows.find(({ url }) => url.includes('/rustsec/advisory-db/')), npm: rows.find(({ url }) => url.includes('/github/advisory-database/')) };
  const snapshots = {};
  let blocked = false;
  for (const [which, row] of Object.entries(pinned)) {
    const snapshot = cachedSnapshot(row);
    if (snapshot.missing && fault === 'pass-with-no-snapshot') continue;
    const day = snapshot.missing ? null : snapshot.committed.toISOString().slice(0, 10);
    const old = !snapshot.missing && Date.now() - snapshot.committed.getTime() > freshDays * dayMilliseconds;
    if (snapshot.missing) console.log(`BLOCKED advisories: ${snapshot.missing}, so nothing was matched against it`);
    else if (old) console.log(`BLOCKED advisories: ${row.path} was committed ${day}, more than ${freshDays} days before this run`);
    else console.log(`NOTE advisories: ${row.path} was committed ${day}`);
    if (snapshot.missing || old) blocked = true;
    else snapshots[which] = snapshot.files;
  }
  if (blocked) {
    process.exitCode = 1;
    return;
  }
  const crates = [...read('Cargo.lock').matchAll(/\[\[package\]\]\r?\nname = "([^"]+)"\r?\nversion = "([^"]+)"\r?\nsource = /g)].map(([, name, version]) => ({ name, version }));
  const packages = Object.entries(JSON.parse(read('package-lock.json')).packages).filter(([path, entry]) => path.includes('node_modules/') && !entry.link)
    .map(([path, entry]) => ({ name: path.slice(path.lastIndexOf('node_modules/') + 'node_modules/'.length), version: entry.version }));
  const matches = [];
  const unmaintained = [];
  for (const advisory of crateAdvisories(snapshots.rust ?? []))
    for (const { name, version } of crates.filter((crate) => crate.name === advisory.name)) {
      if (advisory.informational === 'unmaintained') unmaintained.push(`${name} (${advisory.id})`);
      if (advisory.informational && advisory.informational !== 'unsound') continue;
      if (advisory.patched.some((range) => within(version, range)) || advisory.unaffected.some((range) => within(version, range))) continue;
      const bounds = advisory.patched.flatMap((range) => range.split(',').map((comparator) => /^\s*>=\s*(\S+)/.exec(comparator)?.[1]).filter(Boolean));
      matches.push({ id: advisory.id, name, version, fixed: bounds.filter((bound) => below(version, bound)).sort((left, right) => (below(left, right) ? -1 : 1))[0] });
    }
  for (const advisory of npmAdvisories(snapshots.npm ?? []))
    for (const { name, version } of packages.filter((installed) => installed.name === advisory.name))
      if (!below(version, advisory.introduced) && (advisory.fixed === undefined || below(version, advisory.fixed))) matches.push({ id: advisory.id, name, version, fixed: advisory.fixed });
  const failures = [];
  for (const { id, name, version, fixed } of matches) {
    const row = ignore.find((ignored) => ignored.id === id);
    if (row) console.log(`NOTE advisories: ${id} on ${name} ${version} is ignored by its row: ${row.why} (${row.issue})`);
    else failures.push(`${name} ${version} matches ${id}; ${fixed ? `first fixed in ${fixed}` : 'no fixed version'}`);
  }
  for (const row of ignore) if (!matches.some(({ id }) => id === row.id)) failures.push(`the ignore row ${row.id} is stale: it matches no locked package`);
  console.log(`NOTE advisories: ${unmaintained.length} say only that a package has no maintainer${unmaintained.length ? `: ${unmaintained.join(', ')}` : ''}`);
  for (const failure of failures) console.log(`FAIL advisories: ${failure}`);
  if (failures.length) process.exitCode = 1;
  else console.log(`PASS advisories: ${crates.length} crates and ${packages.length} npm packages matched against both snapshots`);
}
