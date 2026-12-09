import assert from 'node:assert/strict';
import { test } from 'node:test';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = realpathSync(fileURLToPath(new URL('../../../', import.meta.url)));
const MEDIA = /\.(?:png|apng|mp4|mov|gif|jpg|jpeg|webp|webm)$/i;
const LIMIT_BYTES = 110 * 1024 * 1024;
const toolHomes = { RUSTUP_HOME: process.env.RUSTUP_HOME ?? join(homedir(), '.rustup'), CARGO_HOME: process.env.CARGO_HOME ?? join(homedir(), '.cargo') };

function cleanEnv() {
  const env = { ...process.env, ...toolHomes };
  for (const key of Object.keys(env)) if (/^GIT_/.test(key)) delete env[key];
  return env;
}

const IDENTITY = ['-c', 'user.name=Fixture', '-c', 'user.email=fixture@example.invalid', '-c', 'commit.gpgsign=false', '-c', 'core.hooksPath=/dev/null'];
function git(cwd, args, { input, binary = false } = {}) {
  const r = spawnSync('git', [...IDENTITY, ...args], { cwd, env: cleanEnv(), input: input === undefined ? undefined : Buffer.from(input), encoding: binary ? 'buffer' : 'utf8', maxBuffer: 1 << 30 });
  if (r.status !== 0) throw new Error(`git ${args.join(' ')} failed in ${cwd}: ${String(r.stderr)}`);
  return r.stdout;
}

const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex');

function treeOf(cwd, rev) {
  return git(cwd, ['ls-tree', '-r', '-l', '--full-tree', rev, '--', 'docs/evidence']).split('\n').filter(Boolean).map((line) => {
    const [meta, file] = line.split('\t');
    const [, type, oid, size] = meta.trim().split(/\s+/);
    return { type, oid, size: Number(size), path: file };
  }).filter((entry) => entry.type === 'blob');
}

function blobsAt(cwd, specs) {
  if (!specs.length) return [];
  const out = git(cwd, ['cat-file', '--batch-check=%(objectname) %(objecttype) %(objectsize)'], { input: `${specs.join('\n')}\n` });
  return out.split('\n').filter(Boolean).map((line) => (/ missing$/.test(line) ? null : { oid: line.split(' ')[0], type: line.split(' ')[1], size: Number(line.split(' ')[2]) }));
}

function sha256OfBlobs(cwd, entries) {
  const hashes = new Map();
  const oids = [...new Set(entries.map((entry) => entry.oid))];
  for (let i = 0; i < oids.length; i += 16) {
    const chunk = oids.slice(i, i + 16);
    const bytes = git(cwd, ['cat-file', '--batch'], { input: `${chunk.join('\n')}\n`, binary: true });
    let at = 0;
    for (let n = 0; n < chunk.length; n++) {
      const end = bytes.indexOf(10, at);
      const [oid, type, size] = bytes.subarray(at, end).toString('utf8').split(' ');
      if (type === 'missing') { at = end + 1; continue; }
      const start = end + 1;
      hashes.set(oid, sha256(bytes.subarray(start, start + Number(size))));
      at = start + Number(size) + 1;
    }
  }
  return hashes;
}

function workTreeEvidence() {
  return git(root, ['ls-files', '-z', '--cached', '--', 'docs/evidence']).split('\0').filter(Boolean)
    .map((path) => ({ path, size: statSync(join(root, path), { throwIfNoEntry: false })?.size ?? 0 }));
}

function rowsIn(value) {
  if (Array.isArray(value) && value.some((row) => row && typeof row === 'object' && !Array.isArray(row))) return value;
  if (value && typeof value === 'object') for (const child of Object.values(value)) {
    if (Array.isArray(child) && child.some((row) => row && typeof row === 'object')) return child;
  }
  return [];
}

function readRow(row) {
  const values = Object.values(row ?? {});
  const commit = values.find((v) => typeof v === 'string' && /^[0-9a-f]{40}$/.test(v));
  const hash = values.find((v) => typeof v === 'string' && /^(?:sha256:)?[0-9a-f]{64}$/.test(v));
  const name = values.find((v) => typeof v === 'string' && MEDIA.test(v));
  const bytes = values.find((v) => Number.isInteger(v));
  return { commit: commit ?? null, sha256: hash?.replace(/^sha256:/, '') ?? null, name: name ?? null, bytes: bytes ?? null };
}

function rowsByFolder(dir) {
  const folders = new Map();
  const evidence = join(dir, 'docs/evidence');
  for (const folder of existsSync(evidence) ? readdirSync(evidence) : []) {
    const file = join(evidence, folder, 'media.json');
    if (!existsSync(file)) continue;
    let value = null;
    try { value = JSON.parse(readFileSync(file, 'utf8')); } catch { value = null; }
    folders.set(folder, rowsIn(value).map(readRow));
  }
  return folders;
}

function keepList(dir, surfacesPath = 'brand/surfaces.json') {
  const surfaces = existsSync(join(dir, surfacesPath)) ? readFileSync(join(dir, surfacesPath), 'utf8') : '';
  const named = [...new Set(surfaces.match(/docs\/evidence\/[^"\s]+/g) ?? [])].filter((p) => MEDIA.test(p));
  const files = git(dir, ['ls-files', '-z', '--cached', '--others', '--exclude-standard']).split('\0')
    .filter((p) => /\.jsonc?$/.test(p) && p !== surfacesPath && !p.startsWith('tests/acceptance/') && !/^docs\/evidence\/[^/]+\/media\.json$/.test(p) && !p.startsWith('node_modules/'));
  for (const path of files) {
    let text;
    try { text = readFileSync(join(dir, path), 'utf8'); } catch { continue; }
    if (named.some((picture) => text.includes(picture)) && text.includes(surfacesPath)) return { path, text };
  }
  return { path: null, text: null };
}

const folderOf = (path) => path.split('/')[2];
const rowPath = (folder, name) => (name.startsWith('docs/evidence/') ? name : `docs/evidence/${folder}/${name}`);

function mediaWithoutHoldingRow(cwd, owed, folders) {
  const byCount = owed.map((entry) => ({ entry, rows: (folders.get(folderOf(entry.path)) ?? []).filter((row) => row.name && row.commit && row.sha256 && row.bytes === entry.size) }));
  const hashes = sha256OfBlobs(cwd, byCount.filter((item) => item.rows.length).map((item) => item.entry));
  const missing = [];
  for (const { entry, rows } of byCount) {
    if (!rows.length) { missing.push({ path: entry.path, why: `no row in docs/evidence/${folderOf(entry.path)}/media.json has its ${entry.size} bytes` }); continue; }
    const hash = hashes.get(entry.oid);
    const sameHash = rows.filter((row) => row.sha256 === hash);
    if (!sameHash.length) { missing.push({ path: entry.path, why: `no row with its ${entry.size} bytes has its SHA-256 ${hash}` }); continue; }
    const held = blobsAt(cwd, sameHash.map((row) => `${row.commit}:${rowPath(folderOf(entry.path), row.name)}`));
    if (held.some((blob) => blob?.oid === entry.oid)) continue;
    missing.push({ path: entry.path, why: `rows ${sameHash.map((row, i) => `${row.name}@${row.commit} (${held[i] ? `holds ${held[i].oid}` : 'holds nothing in this object store'})`).join(', ')} don't hold its blob ${entry.oid}` });
  }
  return missing;
}

function withScratchRepo(prefix, body) {
  const scratch = realpathSync(mkdtempSync(join(tmpdir(), prefix)));
  try {
    git(scratch, ['init', '-q', '-b', 'main']);
    return body(scratch);
  } finally {
    rmSync(scratch, { recursive: true, force: true });
  }
}

function writeFile(dir, path, bytes) {
  mkdirSync(dirname(join(dir, path)), { recursive: true });
  writeFileSync(join(dir, path), bytes);
}

function commitAll(dir, message) {
  git(dir, ['add', '-A']);
  git(dir, ['commit', '-q', '--no-verify', '-m', message]);
  return git(dir, ['rev-parse', 'HEAD']).trim();
}

const pictureBytes = (seed) => Buffer.concat([Buffer.from('89504e470d0a1a0a0000000d49484452', 'hex'), Buffer.from(Array.from({ length: 4096 }, (_, i) => (i * 31 + seed * 7) & 0xff))]);

function plantedFolder(scratch, rowFor) {
  const picture = pictureBytes(1);
  const other = pictureBytes(2);
  writeFile(scratch, 'docs/evidence/7/shot.png', picture);
  writeFile(scratch, 'docs/evidence/7/notes.md', 'notes\n');
  const mergeBase = commitAll(scratch, 'merge base holding the picture');
  writeFile(scratch, 'docs/evidence/7/shot.png', other);
  writeFile(scratch, 'docs/evidence/7/renamed-shot.png', picture);
  const refCommit = commitAll(scratch, 'media commit holding other bytes under the old name and the picture under a new one');
  git(scratch, ['rm', '-q', '--', 'docs/evidence/7/shot.png', 'docs/evidence/7/renamed-shot.png']);
  writeFile(scratch, 'docs/evidence/7/media.json', `${JSON.stringify([rowFor({ picture, refCommit })], null, 2)}\n`);
  commitAll(scratch, 'the change');
  const owed = treeOf(scratch, mergeBase).filter((entry) => MEDIA.test(entry.path));
  return mediaWithoutHoldingRow(scratch, owed, rowsByFolder(scratch));
}

test('#4075.5983a305 docs/evidence in the change\'s tree is under 110 MB', () => {
  const base = git(root, ['merge-base', 'HEAD', 'origin/main']).trim();
  const files = workTreeEvidence();
  const total = files.reduce((sum, file) => sum + file.size, 0);
  const largest = [...files].sort((a, b) => b.size - a.size).slice(0, 5).map((f) => `${f.path} ${f.size}`);
  assert.ok(total < LIMIT_BYTES, `docs/evidence holds ${total} bytes in ${files.length} tracked files (merge base ${base.slice(0, 10)}: ${treeOf(root, base).reduce((s, e) => s + e.size, 0)}); the largest: ${largest.join(', ')}`);
});

test('#4075.5983a305 every media file the merge base held under docs/evidence that the keep list doesn\'t name has a row in its folder\'s media.json with its SHA-256 and bytes whose commit holds those bytes at the row\'s name', () => {
  const base = git(root, ['merge-base', 'HEAD', 'origin/main']).trim();
  const keep = keepList(root);
  const kept = new Set(keep.text ? (keep.text.match(/docs\/evidence\/[^"\s]+/g) ?? []) : []);
  const owed = treeOf(root, base).filter((entry) => MEDIA.test(entry.path) && !kept.has(entry.path));
  assert.ok(owed.length > 0, `the merge base ${base} holds no media under docs/evidence off the keep list`);
  const missing = mediaWithoutHoldingRow(root, owed, rowsByFolder(root));
  assert.equal(missing.length, 0, `of ${owed.length} media files at the merge base ${base.slice(0, 10)} on no keep list (${keep.path ?? 'none found'}: ${kept.size} paths), ${missing.length} have no row whose commit holds their bytes; the first: ${missing.slice(0, 5).map((m) => `${m.path}: ${m.why}`).join('; ')}`);
});

test('#4075.5983a305 planted twin: a row with the file\'s name, SHA-256 and bytes whose commit holds other bytes under that name leaves the file unlisted', () => {
  const missing = withScratchRepo('blind-4075-rows-samename-', (scratch) => plantedFolder(scratch, ({ picture, refCommit }) => ({ name: 'shot.png', bytes: picture.length, sha256: sha256(picture), commit: refCommit })));
  assert.deepEqual(missing.map((m) => m.path), ['docs/evidence/7/shot.png'], `a row named shot.png whose commit holds other bytes there was read as listing shot.png: ${JSON.stringify(missing)}`);
});

test('#4075.5983a305 planted twin: a row under another name whose commit holds the file\'s bytes at that name lists the file', () => {
  const missing = withScratchRepo('blind-4075-rows-renamed-', (scratch) => plantedFolder(scratch, ({ picture, refCommit }) => ({ name: 'renamed-shot.png', bytes: picture.length, sha256: sha256(picture), commit: refCommit })));
  assert.deepEqual(missing, [], `a row named renamed-shot.png whose commit holds shot.png's bytes there was not read as listing it: ${JSON.stringify(missing)}`);
});
