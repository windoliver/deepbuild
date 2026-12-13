import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, dirname, join } from 'node:path';
import { lintRoot } from './lint-root.mjs';

const MEDIA = /\.(png|apng|mp4|mov|gif|jpe?g|webp|webm)$/i;
const EVIDENCE = 'docs/evidence';
const KEEP = `${EVIDENCE}/media-keep.json`;
const LIST = new RegExp(`^${EVIDENCE}/([^/]+)/media\\.json$`);
const SHA256 = /^[0-9a-f]{64}$/;
const COMMIT = /^[0-9a-f]{40}$/;

const usage = '[--root <checkout>] | push <n> <file>...';
const { root, needs } = lintRoot('evidence media', 'evidence-media', usage);

const git = (args, { input, env, encoding = 'utf8' } = {}) => {
  const run = spawnSync('git', args, { cwd: root, input, encoding, maxBuffer: 1 << 30, env: { ...process.env, ...env } });
  return { ok: run.status === 0, out: run.stdout, err: String(run.stderr ?? '').trim() };
};
const hashOf = (bytes) => createHash('sha256').update(bytes).digest('hex');
const count = (n) => n.toLocaleString('en-US');
const listPath = (n) => `${EVIDENCE}/${n}/media.json`;

function readRows(text, path) {
  const rows = JSON.parse(text);
  if (!Array.isArray(rows)) throw Error(`${path} isn't a list of rows`);
  return rows;
}

function rowShape(row) {
  if (!row || typeof row !== 'object') return 'is no object';
  if (typeof row.name !== 'string' || !row.name || row.name.split('/').some((part) => part === '..' || part === '')) return 'has no plain name';
  if (!Number.isInteger(row.bytes) || row.bytes < 0) return 'has no whole number of bytes';
  if (!SHA256.test(row.sha256 ?? '')) return 'has no SHA-256 of 64 hex digits';
  if (!COMMIT.test(row.commit ?? '')) return 'has no commit of 40 hex digits';
  return null;
}

function push(n, files) {
  if (!/^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(n ?? '') || !files.length) {
    console.log(`INVALID evidence media: push takes a folder name under ${EVIDENCE} and one or more files\n  Fix: node scripts/evidence-media.mjs push <n> <file>...`);
    process.exit(1);
  }
  const ref = `refs/evidence/${n}`;
  git(['fetch', '-q', 'origin', `+${ref}:${ref}`]);
  const parent = git(['rev-parse', '-q', '--verify', `${ref}^{commit}`]).out?.trim();
  const scratch = mkdtempSync(join(tmpdir(), 'deep-evidence-'));
  const env = { GIT_INDEX_FILE: join(scratch, 'index') };
  try {
    if (parent) git(['read-tree', parent], { env });
    const rows = [];
    for (const file of files) {
      const bytes = readFileSync(file);
      const name = basename(file);
      const blob = git(['hash-object', '-w', '--', file]).out.trim();
      const added = git(['update-index', '--add', '--cacheinfo', `100644,${blob},${EVIDENCE}/${n}/${name}`], { env });
      if (!added.ok) throw Error(added.err);
      rows.push({ name, bytes: bytes.length, sha256: hashOf(bytes) });
    }
    const tree = git(['write-tree'], { env }).out.trim();
    const made = git(['commit-tree', tree, ...(parent ? ['-p', parent] : []), '-m', `Evidence for #${n}: ${rows.map((r) => r.name).join(', ')}`]);
    if (!made.ok) throw Error(made.err);
    const commit = made.out.trim();
    for (const step of [['update-ref', ref, commit, ...(parent ? [parent] : [])], ['push', '-q', 'origin', `${commit}:${ref}`]]) {
      const ran = git(step);
      if (!ran.ok) throw Error(`git ${step[0]}: ${ran.err}`);
    }
    const path = join(root, listPath(n));
    const kept = existsSync(path) ? readRows(readFileSync(path, 'utf8'), listPath(n)).filter((row) => !rows.some((r) => r.name === row.name)) : [];
    const listed = [...kept, ...rows.map((row) => ({ ...row, commit }))].sort((a, b) => a.name.localeCompare(b.name));
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, `${JSON.stringify(listed, null, 2)}\n`);
    const repo = /github\.com[:/](.+?)(?:\.git)?$/.exec(git(['remote', 'get-url', 'origin']).out.trim())?.[1];
    for (const row of rows) console.log(`${row.name}: https://github.com/${repo}/blob/${commit}/${EVIDENCE}/${n}/${row.name}?raw=true`);
    console.log(`Pushed ${rows.length} to ${ref} at ${commit}; ${listPath(n)} lists them`);
  } catch (error) {
    console.log(`BLOCKED evidence media: ${error.message}\n  Fix: Run push again from a checkout whose origin you can push to.`);
    process.exit(2);
  } finally {
    rmSync(scratch, { recursive: true, force: true });
  }
}

function check() {
  needs(EVIDENCE, KEEP);
  const fails = [];
  const blocked = [];
  let keep;
  try {
    keep = JSON.parse(readFileSync(join(root, KEEP), 'utf8'));
    if (!keep || typeof keep !== 'object' || Array.isArray(keep)) throw Error('it is no object of file to reader');
  } catch (error) {
    console.log(`INVALID evidence media: ${KEEP} can't be read: ${error.message}\n  Fix: Restore ${KEEP}: an object mapping each media file a check reads from the tree to that reader.`);
    process.exit(1);
  }
  const listing = git(['ls-files', '-z', '--cached', '--others', '--exclude-standard', '--', EVIDENCE]);
  if (!listing.ok) {
    console.log(`BLOCKED evidence media: git can't list the files under ${EVIDENCE}: ${listing.err}\n  Fix: Run the lint in a git checkout, with git on PATH.`);
    process.exit(2);
  }
  const present = [...new Set(listing.out.split('\0').filter((path) => path && existsSync(join(root, path))))];
  const media = present.filter((path) => MEDIA.test(path));
  for (const [path, reader] of Object.entries(keep)) {
    if (typeof reader !== 'string' || !reader.trim()) fails.push(`FAIL evidence media: ${KEEP} keeps ${path} with no reader`);
    if (!media.includes(path)) fails.push(`FAIL evidence media: ${KEEP} keeps ${path} for ${reader}, and the tree holds no such media file`);
  }
  for (const path of media.filter((path) => !Object.hasOwn(keep, path))) {
    fails.push(`FAIL evidence media: ${path} (${count(statSync(join(root, path)).size)} bytes) is media in main's tree`);
  }
  const at = git(['merge-base', 'HEAD', 'origin/main']).out?.trim();
  let added = 0;
  for (const path of present.filter((path) => LIST.test(path))) {
    const n = LIST.exec(path)[1];
    let rows;
    try {
      rows = readRows(readFileSync(join(root, path), 'utf8'), path);
    } catch (error) {
      fails.push(`FAIL evidence media: ${path} can't be read: ${error.message}`);
      continue;
    }
    const before = at ? git(['show', `${at}:${path}`]) : { ok: false };
    let base = [];
    try {
      if (before.ok) base = readRows(before.out, `${path} at the merge base`);
    } catch {}
    const known = new Set(base.map((row) => JSON.stringify(row)));
    for (const row of rows.filter((row) => !known.has(JSON.stringify(row)))) {
      added += 1;
      const named = `${path} row ${JSON.stringify(row?.name ?? row)}`;
      const wrong = rowShape(row);
      if (wrong) {
        fails.push(`FAIL evidence media: ${named} ${wrong}`);
        continue;
      }
      if (!git(['cat-file', '-e', `${row.commit}^{commit}`]).ok) {
        blocked.push(`BLOCKED evidence media: ${named} names commit ${row.commit}, which this checkout's object store lacks; fetch it with git fetch origin refs/evidence/${n}:refs/evidence/${n}`);
        continue;
      }
      const blob = git(['cat-file', 'blob', `${row.commit}:${EVIDENCE}/${n}/${row.name}`], { encoding: 'buffer' });
      if (!blob.ok) {
        fails.push(`FAIL evidence media: ${named}: commit ${row.commit} holds no ${EVIDENCE}/${n}/${row.name}; the row says sha256 ${row.sha256}`);
        continue;
      }
      const sha256 = hashOf(blob.out);
      if (sha256 !== row.sha256 || blob.out.length !== row.bytes) {
        fails.push(`FAIL evidence media: ${named}: the row says sha256 ${row.sha256} (${count(row.bytes)} bytes), and commit ${row.commit} holds sha256 ${sha256} (${count(blob.out.length)} bytes)`);
      }
    }
  }
  for (const line of [...fails, ...blocked]) console.log(line);
  if (fails.length) {
    console.log(`  Fix: push each picture or recording a FAIL line names to its folder's ref with node scripts/evidence-media.mjs push <n> <file>..., which lists it in ${EVIDENCE}/<n>/media.json, and take it out of the tree; keep in ${KEEP} only a file a check reads from the tree, naming that reader; make each row hold the name, bytes, SHA-256 and commit of the file its commit holds.`);
    process.exit(1);
  }
  if (blocked.length) process.exit(2);
  console.log(`PASS evidence media: ${EVIDENCE} holds no media but the ${Object.keys(keep).length} kept files, and the ${added} rows this change adds name their commit's bytes`);
}

if (process.argv[2] === 'push') push(process.argv[3], process.argv.slice(4));
else check();
