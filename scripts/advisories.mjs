import { createHash } from 'node:crypto';
import { createReadStream, readFileSync, realpathSync } from 'node:fs';
import { homedir } from 'node:os';
import { join, posix } from 'node:path';
import { pipeline } from 'node:stream/promises';
import { fileURLToPath } from 'node:url';
import { createGunzip } from 'node:zlib';
import { cargoWorkspaces, lockedNpm } from './licenses.mjs';
import { openIssues } from './open-issues.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const freshDays = 14;
const dayMilliseconds = 24 * 60 * 60 * 1000;
const blockBytes = 512;
const rustSource = { repository: 'rustsec/advisory-db', wanted: /^[^/]+\/crates\/[^/]+\/[^/]+\.md$/ };
const npmSource = { repository: 'github/advisory-database', wanted: /^[^/]+\/advisories\/github-reviewed\/.+\.json$/ };
const noFault = { unmaintained: 'say only that a package has no maintainer' };
const plural = (count, word, many = `${word}s`) => `${count} ${count === 1 ? word : many}`;

function parsed(version) {
  const [, core, pre] = /^v?(\d+(?:\.\d+){0,2})(?:-([0-9A-Za-z.-]+))?(?:\+[0-9A-Za-z.-]+)?$/.exec(version.trim()) ?? [];
  if (core === undefined) throw Error(`the version ${version} can't be read`);
  return { numbers: [0, 1, 2].map((index) => Number(core.split('.')[index] ?? 0)), pre: pre?.split('.') ?? [] };
}

export function compare(left, right) {
  const [a, b] = [parsed(left), parsed(right)];
  for (const index of [0, 1, 2]) if (a.numbers[index] !== b.numbers[index]) return a.numbers[index] - b.numbers[index];
  if (!a.pre.length || !b.pre.length) return b.pre.length - a.pre.length;
  for (let index = 0; index < Math.max(a.pre.length, b.pre.length); index += 1) {
    const [x, y] = [a.pre[index], b.pre[index]];
    if (x === undefined || y === undefined) return x === undefined ? -1 : 1;
    if (x === y) continue;
    const [xNumber, yNumber] = [/^\d+$/.test(x), /^\d+$/.test(y)];
    if (xNumber && yNumber) return Number(x) - Number(y);
    if (xNumber !== yNumber) return xNumber ? -1 : 1;
    return x < y ? -1 : 1;
  }
  return 0;
}

function holds(version, comparator) {
  const [, sign = '^', major, minor, patch, pre = ''] = /^(>=|<=|>|<|=|\^)?\s*v?(\d+)(?:\.(\d+))?(?:\.(\d+))?(-[0-9A-Za-z.-]+)?$/.exec(comparator.trim()) ?? [];
  if (major === undefined) throw Error(`the range ${comparator.trim()} can't be read`);
  const floor = `${major}.${minor ?? 0}.${patch ?? 0}${pre}`;
  const pastPartial = patch !== undefined ? null : minor !== undefined ? `${major}.${Number(minor) + 1}.0` : `${Number(major) + 1}.0.0`;
  const pastCaret = major !== '0' || minor === undefined ? `${Number(major) + 1}.0.0` : minor !== '0' || patch === undefined ? `0.${Number(minor) + 1}.0` : `0.0.${Number(patch) + 1}`;
  if (sign === '>=') return compare(version, floor) >= 0;
  if (sign === '<') return compare(version, floor) < 0;
  if (sign === '>') return pastPartial ? compare(version, pastPartial) >= 0 : compare(version, floor) > 0;
  if (sign === '<=') return pastPartial ? compare(version, pastPartial) < 0 : compare(version, floor) <= 0;
  if (sign === '=') return pastPartial ? compare(version, floor) >= 0 && compare(version, pastPartial) < 0 : compare(version, floor) === 0;
  return compare(version, floor) >= 0 && compare(version, pastCaret) < 0;
}

export const within = (version, requirement) => requirement.split(',').every((comparator) => holds(version, comparator));

export function crateFault(version, text) {
  const front = /```toml\r?\n([\s\S]*?)\r?\n```/.exec(text)?.[1] ?? '';
  const ranges = (list) => [...(list.exec(front)?.[1] ?? '').matchAll(/"([^"]*)"/g)].map(([, range]) => range);
  const patched = ranges(/^patched\s*=\s*\[([^\]]*)\]/m);
  const advisory = { id: /^id\s*=\s*"([^"]*)"/m.exec(front)?.[1], informational: /^informational\s*=\s*"([^"]*)"/m.exec(front)?.[1] };
  if (!advisory.id) throw Error('it names no id');
  if (/^withdrawn\s*=/m.test(front) || [...patched, ...ranges(/^unaffected\s*=\s*\[([^\]]*)\]/m)].some((range) => within(version, range))) return { ...advisory, stands: false };
  const floors = patched.flatMap((range) => range.split(',')).flatMap((comparator) => {
    const [, sign, bound] = /^\s*(>=|>|=|\^)?\s*v?(\d\S*)\s*$/.exec(comparator) ?? [];
    return bound && compare(version, bound) < 0 ? [{ bound, fixed: sign === '>' ? `the release after ${bound}` : bound }] : [];
  });
  return { ...advisory, stands: true, fixed: floors.sort((left, right) => compare(left.bound, right.bound))[0]?.fixed };
}

export function packageFault(version, { versions = [], ranges = [], database_specific: specific }) {
  if (versions.includes(version)) return { stands: true };
  const [, lastSign, lastKnown] = /^(<=?)\s*(\S+)$/.exec(specific?.last_known_affected_version_range ?? '') ?? [];
  for (const { events } of ranges) {
    let stands = false, fixed;
    for (const event of events) {
      if (event.introduced !== undefined && compare(version, event.introduced) >= 0) stands = true;
      if (event.fixed !== undefined && compare(version, event.fixed) >= 0) stands = false;
      else if (event.fixed !== undefined && stands) fixed ??= event.fixed;
      if (event.last_affected !== undefined && compare(version, event.last_affected) > 0) stands = false;
    }
    if (stands && lastKnown && compare(version, lastKnown) >= (lastSign === '<' ? 0 : 1)) stands = false;
    if (stands) return { stands, fixed };
  }
  return { stands: false };
}

async function readSnapshot(row, wanted, read) {
  const hash = createHash('sha256');
  let pending = Buffer.alloc(0), entry = null, committed = 0;
  const unpack = (chunk) => {
    pending = pending.length ? Buffer.concat([pending, chunk]) : chunk;
    let at = 0;
    for (;;) {
      const needed = entry ? Math.ceil(entry.bytes / blockBytes) * blockBytes : blockBytes;
      if (pending.length - at < needed) break;
      if (entry) {
        if (entry.type === '0' && wanted.test(entry.name)) read(entry.name, pending.toString('utf8', at, at + entry.bytes));
        entry = null;
      } else if (pending[at] !== 0) {
        const field = (from, length) => pending.toString('utf8', at + from, at + from + length).replace(/\0[\s\S]*$/, '').trim();
        entry = { name: [field(345, 155), field(0, 100)].filter(Boolean).join('/'), bytes: parseInt(field(124, 12), 8), type: field(156, 1) };
        committed = Math.max(committed, parseInt(field(136, 12), 8));
      }
      at += needed;
    }
    pending = pending.subarray(at);
  };
  await pipeline(
    createReadStream(join(homedir(), '.deepbuild', 'fetched', ...row.path.split('/'))),
    async function* hashed(chunks) {
      for await (const chunk of chunks) {
        hash.update(chunk);
        yield chunk;
      }
    },
    createGunzip(),
    async (chunks) => {
      for await (const chunk of chunks) unpack(chunk);
    },
  );
  const found = hash.digest('hex');
  if (found !== row.sha256) throw Error(`hashes to ${found}, not its pinned ${row.sha256}`);
  return new Date(committed * 1000);
}

async function main() {
  const lines = [];
  const say = (state, message) => lines.push([state, message]);
  const end = () => {
    const order = ['FAIL', 'INVALID', 'BLOCKED', 'NOTE', 'PASS'];
    const failing = lines.some(([state]) => order.indexOf(state) < 3);
    for (const [state, message] of lines.sort(([a], [b]) => order.indexOf(a) - order.indexOf(b))) if (state !== 'PASS' || !failing) console.log(`${state} advisories: ${message}`);
    if (failing) process.exitCode = 1;
  };
  const text = (path) => readFileSync(join(root, ...path.split('/')), 'utf8');
  const rows = JSON.parse(text('scripts/fetch-lock.json')).files;
  const ignore = JSON.parse(text('scripts/repo-rules.json')).advisories?.ignore;
  const numberOf = (row) => Number(/\/issues\/(\d+)$/.exec(row.issue)?.[1]);
  if (!Array.isArray(ignore) || ignore.some((row) => ['id', 'package', 'why', 'issue'].some((field) => typeof row?.[field] !== 'string' || !row[field].trim()) || !numberOf(row))) {
    say('INVALID', "scripts/repo-rules.json's advisories.ignore is not a list of rows that each hold an id, a package, a why and an issue's address");
    return end();
  }
  const crates = new Map(), packages = new Map();
  for (const workspace of cargoWorkspaces(root))
    for (const [, name, version] of text(posix.join(workspace, 'Cargo.lock')).matchAll(/^\[\[package\]\]\r?\nname = "([^"]+)"\r?\nversion = "([^"]+)"/gm)) crates.set(name, [...new Set([...(crates.get(name) ?? []), version])]);
  for (const { name, version } of lockedNpm(root)) packages.set(name, [...new Set([...(packages.get(name) ?? []), version])]);
  const faults = [], quiet = new Map();
  const readers = [
    [rustSource, (name, advisory) => {
      const crate = name.split('/').at(-2);
      for (const version of crates.get(crate) ?? []) {
        const fault = crateFault(version, advisory);
        if (fault.stands && fault.informational && fault.informational !== 'unsound') quiet.set(fault.informational, [...(quiet.get(fault.informational) ?? []), `${crate} ${version} (${fault.id})`]);
        else if (fault.stands) faults.push({ ...fault, name: crate, version, kind: fault.informational ? 'a soundness fault' : 'a vulnerability' });
      }
    }],
    [npmSource, (name, text) => {
      const advisory = JSON.parse(text);
      if (advisory.withdrawn) return;
      for (const affected of advisory.affected ?? [])
        for (const version of (affected.package?.ecosystem === 'npm' && packages.get(affected.package.name)) || []) {
          const fault = packageFault(version, affected);
          if (fault.stands) faults.push({ ...fault, id: advisory.id, name: affected.package.name, version, kind: 'a vulnerability' });
        }
    }],
  ];
  for (const [{ repository, wanted }, read] of readers) {
    const row = rows.find(({ url }) => typeof url === 'string' && url.includes(`/${repository}/`));
    if (!row) {
      say('BLOCKED', `scripts/fetch-lock.json has no row for a snapshot of ${repository}, so nothing was matched against it`);
      continue;
    }
    try {
      const committed = await readSnapshot(row, wanted, (name, advisory) => {
        try {
          read(name, advisory);
        } catch (error) {
          say('INVALID', `${name.split('/').slice(1).join('/')} of ${row.path} can't be read: ${error.message}`);
        }
      });
      const day = committed.toISOString().slice(0, 10);
      if (Date.now() - committed.getTime() > freshDays * dayMilliseconds) say('BLOCKED', `${row.path} is ${repository} as committed ${day}, more than ${freshDays} days before this run\n  Unblock: Move its row of scripts/fetch-lock.json to a newer commit, with that archive's sha256 and size, then fetch it: DEEP_FETCH_NETWORK=1 node scripts/fetch-lock.mjs fetch <its url>`);
      else say('NOTE', `${row.path} is ${repository} as committed ${day}`);
    } catch (error) {
      say('BLOCKED', `${row.path} ${error.code === 'ENOENT' ? "isn't in the cache" : `in the cache ${error.code ? `can't be read (${error.code})` : error.message}`}, so nothing was matched against it\n  Unblock: DEEP_FETCH_NETWORK=1 node scripts/fetch-lock.mjs fetch ${row.url}`);
    }
  }
  if (lines.some(([state]) => state === 'BLOCKED')) {
    lines.splice(0, lines.length, ...lines.filter(([state]) => state === 'BLOCKED'));
    return end();
  }
  const used = new Set();
  for (const { id, name, version, kind, fixed } of faults) {
    const row = ignore.find((ignored) => ignored.id === id && ignored.package === name);
    if (row) used.add(row);
    if (row) say('NOTE', `${id} on ${name} ${version} is ignored by its row (${row.issue}): ${row.why}`);
    else say('FAIL', `${name} ${version} has ${id}, ${kind}; ${fixed ? `first fixed in ${fixed}` : 'no fixed release'}`);
  }
  for (const row of ignore) if (!used.has(row)) say('FAIL', `the ignore row ${row.id} for ${row.package} is stale: it matches no locked package`);
  const open = used.size ? openIssues() : {};
  if (open.missing) say('BLOCKED', `no ignore row is shown to name an open issue: ${open.missing}`);
  for (const row of open.issues ? used : []) if (!open.issues.some(({ number }) => number === numberOf(row))) say('FAIL', `the ignore row ${row.id} names ${row.issue}, which is not open`);
  for (const [kind, named] of quiet) say('NOTE', `${plural(named.length, 'advisory', 'advisories')} ${noFault[kind] ?? `are informational (${kind})`}, which fails nothing: ${named.join(', ')}`);
  say('PASS', `${plural([...crates.values()].flat().length, 'locked crate')} and ${plural([...packages.values()].flat().length, 'npm package')} matched; no vulnerability or soundness fault stands without an ignore row`);
  end();
}

if (process.argv[1] && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) await main();
