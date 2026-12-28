import { createHash } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { gzipSync } from 'node:zlib';

const blockBytes = 512;
const day = 24 * 60 * 60 * 1000;
const hour = 60 * 60 * 1000;

const rustCommit = '22980000000000000000000000000000000000a1';
const npmCommit = '22980000000000000000000000000000000000b2';
export const daysBeforeNow = (days, hoursInside = 0) => new Date(Date.now() - days * day + hoursInside * hour);
export const isoDays = (date) => [date.toISOString().slice(0, 10), [date.getFullYear(), String(date.getMonth() + 1).padStart(2, '0'), String(date.getDate()).padStart(2, '0')].join('-')];

function splitAtSlash(name) {
  if (Buffer.byteLength(name) <= 100) return ['', name];
  const at = [...name].map((character, index) => (character === '/' ? index : -1)).find((index) => index > 0 && index <= 155 && Buffer.byteLength(name.slice(index + 1)) <= 100 && name.length - index > 1);
  if (at === undefined) throw Error(`no ustar header holds the path ${name}`);
  return [name.slice(0, at), name.slice(at + 1)];
}

function tarHeader({ name, bytes, seconds, type }) {
  const [prefix, short] = splitAtSlash(name);
  const header = Buffer.alloc(blockBytes);
  const octal = (value, width) => `${value.toString(8).padStart(width - 1, '0')}\0`;
  header.write(short, 0, 100, 'utf8');
  header.write(octal(type === '5' ? 0o775 : 0o664, 8), 100, 'ascii');
  header.write(octal(0, 8), 108, 'ascii');
  header.write(octal(0, 8), 116, 'ascii');
  header.write(octal(bytes, 12), 124, 'ascii');
  header.write(octal(seconds, 12), 136, 'ascii');
  header.write(' '.repeat(8), 148, 'ascii');
  header.write(type, 156, 'ascii');
  header.write('ustar\0', 257, 'ascii');
  header.write('00', 263, 'ascii');
  header.write('root', 265, 'ascii');
  header.write('root', 297, 'ascii');
  header.write(prefix, 345, 155, 'utf8');
  header.write(`${header.reduce((sum, byte) => sum + byte, 0).toString(8).padStart(6, '0')}\0 `, 148, 'ascii');
  return header;
}

function tarEntry(name, type, text, seconds) {
  const content = Buffer.from(text, 'utf8');
  const padding = Buffer.alloc((blockBytes - (content.length % blockBytes)) % blockBytes);
  return Buffer.concat([tarHeader({ name, bytes: content.length, seconds, type }), content, padding]);
}

function commitArchive({ repository, commit, committed, files }) {
  const seconds = Math.floor(committed.getTime() / 1000);
  const top = `${repository}-${commit}`;
  const folders = new Set([`${top}/`]);
  for (const path of Object.keys(files)) path.split('/').slice(0, -1).forEach((part, index, parts) => folders.add(`${top}/${parts.slice(0, index + 1).join('/')}/`));
  const comment = `comment=${commit}\n`;
  return gzipSync(Buffer.concat([
    tarEntry('pax_global_header', 'g', `${comment.length + 3} ${comment}`, seconds),
    ...[...folders].sort().map((folder) => tarEntry(folder, '5', '', seconds)),
    ...Object.entries(files).map(([path, text]) => tarEntry(`${top}/${path}`, '0', text, seconds)),
    Buffer.alloc(2 * blockBytes),
  ]));
}

export function tarFiles(tar) {
  const files = [];
  for (let at = 0; at + blockBytes <= tar.length;) {
    const header = tar.subarray(at, at + blockBytes);
    if (header.every((byte) => byte === 0)) break;
    const field = (from, length) => header.subarray(from, from + length).toString('utf8').replace(/\0[\s\S]*$/, '').trim();
    const bytes = parseInt(field(124, 12), 8);
    if (['0', ''].includes(field(156, 1))) files.push({ name: [field(345, 155), field(0, 100)].filter(Boolean).join('/'), bytes: tar.subarray(at + blockBytes, at + blockBytes + bytes) });
    at += blockBytes + Math.ceil(bytes / blockBytes) * blockBytes;
  }
  return files;
}

function crateAdvisory({ id, crate, fixed, informational }) {
  return [
    '```toml',
    '[advisory]',
    `id = "${id}"`,
    `package = "${crate}"`,
    'date = "2026-11-01"',
    `url = "https://example.invalid/${crate}"`,
    ...(informational ? [`informational = "${informational}"`] : ['categories = ["memory-corruption"]', 'keywords = ["fixture"]']),
    '',
    '[versions]',
    `patched = [${fixed ? `">= ${fixed}"` : ''}]`,
    '```',
    '',
    informational === 'unmaintained' ? `# ${crate} is unmaintained` : `# ${crate} reads past the end of a buffer`,
    '',
    informational === 'unmaintained' ? 'Its author has archived the repository.' : `Versions before ${fixed} are affected.`,
    '',
  ].join('\n');
}

function npmAdvisory({ id, name, fixed }) {
  return `${JSON.stringify({
    schema_version: '1.4.0',
    id,
    modified: '2026-11-01T00:00:00Z',
    published: '2026-11-01T00:00:00Z',
    aliases: [],
    summary: `${name} runs code a message carries`,
    details: `Versions before ${fixed} are affected.`,
    severity: [{ type: 'CVSS_V3', score: 'CVSS:3.1/AV:N/AC:L/PR:N/UI:N/S:U/C:H/I:H/A:H' }],
    affected: [{ package: { ecosystem: 'npm', name }, ranges: [{ type: 'ECOSYSTEM', events: [{ introduced: '0' }, { fixed }] }] }],
    references: [{ type: 'WEB', url: `https://example.invalid/${name}` }],
    database_specific: { cwe_ids: ['CWE-94'], severity: 'CRITICAL', github_reviewed: true, github_reviewed_at: '2026-11-01T00:00:00Z', nvd_published_at: null },
  }, null, 2)}\n`;
}

export function snapshotArchives({ crateAdvisories, npmAdvisories, rustCommitted, npmCommitted }) {
  return {
    rust: commitArchive({
      repository: 'advisory-db',
      commit: rustCommit,
      committed: rustCommitted,
      files: { 'README.md': '# A fixture snapshot\n', ...Object.fromEntries(crateAdvisories.map((advisory) => [`crates/${advisory.crate}/${advisory.id}.md`, crateAdvisory(advisory)])) },
    }),
    npm: commitArchive({
      repository: 'advisory-database',
      commit: npmCommit,
      committed: npmCommitted,
      files: { 'README.md': '# A fixture snapshot\n', ...Object.fromEntries(npmAdvisories.map((advisory) => [`advisories/github-reviewed/2026/11/${advisory.id}/${advisory.id}.json`, npmAdvisory(advisory)])) },
    }),
  };
}

const sourceOf = { rust: 'rustsec/advisory-db', npm: 'github/advisory-database' };
const commitIn = /[0-9a-f]{40}/;

export function pinnedSnapshotRows(fetchLock) {
  const rowFor = (repository) => (Array.isArray(fetchLock?.files) ? fetchLock.files : []).find((row) => typeof row?.url === 'string' && row.url.toLowerCase().includes(`/${repository}/`) && commitIn.test(row.url));
  return { rust: rowFor(sourceOf.rust), npm: rowFor(sourceOf.npm) };
}

export const plantedRows = {
  rust: { path: 'advisories/rust-crates.tar.gz', url: `https://codeload.github.com/${sourceOf.rust}/tar.gz/${'0'.repeat(40)}`, credit: 'A fixture row of the planted step' },
  npm: { path: 'advisories/npm-packages.tar.gz', url: `https://codeload.github.com/${sourceOf.npm}/tar.gz/${'0'.repeat(40)}`, credit: 'A fixture row of the planted step' },
};

export function fixtureRows(pinned, archives) {
  const rowOf = (row, commit, archive) => ({ ...row, url: row.url.replace(commitIn, commit), sha256: createHash('sha256').update(archive).digest('hex'), size: archive.length });
  return { rust: rowOf(pinned.rust, rustCommit, archives.rust), npm: rowOf(pinned.npm, npmCommit, archives.npm) };
}

export function layCache(home, rows, archives, absent = []) {
  for (const which of ['rust', 'npm'].filter((name) => !absent.includes(name))) {
    const file = join(home, '.deepbuild', 'fetched', ...rows[which].path.split('/'));
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, archives[which]);
  }
}
