import { spawn, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { constants, copyFileSync, existsSync, lstatSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, readlinkSync, realpathSync, rmSync, statSync, symlinkSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { delimiter, dirname, join, posix } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

export const root = realpathSync(fileURLToPath(new URL('../../../', import.meta.url)));
export const REPO_URL = 'https://github.com/windoliver/deepbuild';
export const MEDIA = /\.(?:png|apng|mp4|mov|gif|jpg|jpeg|webp|webm)$/i;
export const LIMIT_BYTES = 110 * 1024 * 1024;

const toolHomes = { RUSTUP_HOME: process.env.RUSTUP_HOME ?? join(homedir(), '.rustup'), CARGO_HOME: process.env.CARGO_HOME ?? join(homedir(), '.cargo') };

export function cleanEnv(extra = {}) {
  const env = { ...process.env, ...toolHomes, ...extra };
  for (const key of Object.keys(env)) if (/^GIT_/.test(key)) delete env[key];
  for (const key of ['DEEP_PREFLIGHT', 'DEEP_OPEN_ISSUES', 'DEEP_BIN_DIR', 'DEEP_PROOF_VITEST_REPORT', 'DEEP_THROTTLE_TABLE', 'DEEP_THROTTLE_READINGS']) delete env[key];
  return { ...env, ...Object.fromEntries(Object.entries(extra).filter(([key]) => /^GIT_/.test(key))) };
}

const IDENTITY = ['-c', 'user.name=Fixture', '-c', 'user.email=fixture@example.invalid', '-c', 'commit.gpgsign=false', '-c', 'core.hooksPath=/dev/null'];
export function git(cwd, args, { env = {}, input, binary = false } = {}) {
  const r = spawnSync('git', [...IDENTITY, ...args], { cwd, env: cleanEnv(env), input, encoding: binary ? 'buffer' : 'utf8', maxBuffer: 1 << 30 });
  if (r.status !== 0) throw new Error(`git ${args.join(' ')} failed in ${cwd}: ${String(r.stderr)}`);
  return r.stdout;
}
export const tryGit = (cwd, args) => spawnSync('git', [...IDENTITY, ...args], { cwd, env: cleanEnv(), encoding: 'utf8', maxBuffer: 1 << 30 });

export const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex');
export const mergeBase = () => git(root, ['merge-base', 'HEAD', 'origin/main']).trim();

export function treeOf(rev, path = 'docs/evidence') {
  return git(root, ['ls-tree', '-r', '-l', '--full-tree', rev, '--', path]).split('\n').filter(Boolean).map((line) => {
    const [meta, file] = line.split('\t');
    const [, type, oid, size] = meta.trim().split(/\s+/);
    return { type, oid, size: Number(size), path: file };
  }).filter((entry) => entry.type === 'blob');
}

export function blobsAt(cwd, specs) {
  if (!specs.length) return [];
  const out = git(cwd, ['cat-file', '--batch-check=%(objectname) %(objecttype) %(objectsize)'], { input: `${specs.join('\n')}\n` });
  return out.split('\n').filter(Boolean).map((line) => (/ missing$/.test(line) ? null : { oid: line.split(' ')[0], type: line.split(' ')[1], size: Number(line.split(' ')[2]) }));
}

export function workTreeEvidence() {
  return git(root, ['ls-files', '-z', '--cached', '--', 'docs/evidence']).split('\0').filter(Boolean)
    .map((path) => ({ path, size: statSync(join(root, path), { throwIfNoEntry: false })?.size ?? 0 }));
}

function rowsIn(value) {
  if (Array.isArray(value) && value.some((row) => row && typeof row === 'object' && !Array.isArray(row))) return { rows: value, key: null };
  if (value && typeof value === 'object') for (const [key, child] of Object.entries(value)) {
    if (Array.isArray(child) && child.some((row) => row && typeof row === 'object')) return { rows: child, key };
  }
  return null;
}

export function readRow(row) {
  const values = Object.entries(row ?? {});
  const commit = values.find(([, v]) => typeof v === 'string' && /^[0-9a-f]{40}$/.test(v));
  const hash = values.find(([, v]) => typeof v === 'string' && /^(?:sha256:)?[0-9a-f]{64}$/.test(v));
  const name = values.find(([, v]) => typeof v === 'string' && MEDIA.test(v));
  const bytes = values.find(([, v]) => Number.isInteger(v));
  return { commit: commit?.[1] ?? null, sha256: hash?.[1]?.replace(/^sha256:/, '') ?? null, name: name?.[1] ?? null, bytes: bytes?.[1] ?? null, keys: { commit: commit?.[0], sha256: hash?.[0], name: name?.[0], bytes: bytes?.[0] }, hashPrefix: hash?.[1]?.startsWith('sha256:') ?? false };
}

export function mediaLists(base) {
  const lists = [];
  const evidence = join(base, 'docs/evidence');
  for (const folder of existsSync(evidence) ? readdirSync(evidence) : []) {
    const file = join(evidence, folder, 'media.json');
    if (!existsSync(file)) continue;
    let value;
    try { value = JSON.parse(readFileSync(file, 'utf8')); } catch { lists.push({ folder, path: `docs/evidence/${folder}/media.json`, value: null, rows: [] }); continue; }
    const found = rowsIn(value);
    lists.push({ folder, path: `docs/evidence/${folder}/media.json`, value, key: found?.key ?? null, rows: found?.rows ?? [] });
  }
  return lists;
}

export function rowShape(base) {
  for (const list of mediaLists(base)) {
    const row = list.rows.find((r) => { const read = readRow(r); return read.commit && read.sha256 && read.name && read.bytes !== null; });
    if (row) {
      const read = readRow(row);
      return { key: list.key, keys: read.keys, fullPath: read.name.includes('/'), hashPrefix: read.hashPrefix, template: row, wrap: list.value };
    }
  }
  return { key: null, keys: { name: 'name', bytes: 'bytes', sha256: 'sha256', commit: 'commit' }, fullPath: false, hashPrefix: false, template: {}, wrap: [] };
}

export function makeRow(shape, folder, { name, bytes, hash, commit }) {
  const row = { ...shape.template };
  row[shape.keys.name] = shape.fullPath ? `docs/evidence/${folder}/${name}` : name;
  row[shape.keys.bytes] = bytes;
  row[shape.keys.sha256] = shape.hashPrefix ? `sha256:${hash}` : hash;
  row[shape.keys.commit] = commit;
  return row;
}

export function mediaJson(shape, rows) {
  if (shape.key === null) return `${JSON.stringify(rows, null, 2)}\n`;
  const wrap = { ...(shape.wrap ?? {}) };
  wrap[shape.key] = rows;
  return `${JSON.stringify(wrap, null, 2)}\n`;
}

export function pictureBytes(kind, size, seed) {
  const head = { png: Buffer.from('89504e470d0a1a0a0000000d49484452', 'hex'), apng: Buffer.from('89504e470d0a1a0a0000000d49484452', 'hex'), mp4: Buffer.from('000000186674797069736f6d', 'hex') }[kind];
  const body = Buffer.alloc(size - head.length);
  for (let i = 0; i < body.length; i++) body[i] = (i * 31 + seed * 7) & 0xff;
  return Buffer.concat([head, body]);
}

export function copyWorkTree(prefix) {
  const copy = realpathSync(mkdtempSync(join(tmpdir(), prefix)));
  for (const path of git(root, ['ls-files', '-z', '--cached', '--others', '--exclude-standard']).split('\0').filter(Boolean)) {
    if (path === 'node_modules' || path.startsWith('node_modules/')) continue;
    const from = join(root, path);
    let stat;
    try { stat = lstatSync(from); } catch { continue; }
    if (stat.isDirectory()) continue;
    const to = join(copy, path);
    mkdirSync(dirname(to), { recursive: true });
    if (stat.isSymbolicLink()) symlinkSync(readlinkSync(from), to);
    else copyFileSync(from, to, constants.COPYFILE_FICLONE);
  }
  git(copy, ['init', '-q', '-b', 'main']);
  writeFileSync(join(copy, '.git/info/exclude'), 'node_modules\n');
  if (existsSync(join(root, 'node_modules'))) symlinkSync(realpathSync(join(root, 'node_modules')), join(copy, 'node_modules'));
  return copy;
}

export function commitAll(copy, message) {
  git(copy, ['add', '-A']);
  git(copy, ['commit', '-q', '--no-verify', '--allow-empty', '-m', message]);
  return git(copy, ['rev-parse', 'HEAD']).trim();
}

export function commitOnRef(copy, ref, parent, files) {
  const index = join(copy, '.git', `index-${ref.replace(/\W/g, '-')}`);
  git(copy, ['read-tree', parent], { env: { GIT_INDEX_FILE: index } });
  for (const [path, bytes] of Object.entries(files)) {
    const oid = git(copy, ['hash-object', '-w', '--stdin'], { input: bytes }).trim();
    git(copy, ['update-index', '--add', '--cacheinfo', `100644,${oid},${path}`], { env: { GIT_INDEX_FILE: index } });
  }
  const tree = git(copy, ['write-tree'], { env: { GIT_INDEX_FILE: index } }).trim();
  const commit = git(copy, ['commit-tree', tree, '-p', parent, '-m', `media for ${ref}`]).trim();
  git(copy, ['update-ref', ref, commit]);
  rmSync(index, { force: true });
  return commit;
}

export function write(copy, path, bytes) {
  mkdirSync(dirname(join(copy, path)), { recursive: true });
  writeFileSync(join(copy, path), bytes);
}

export function lintCommands(copy) {
  const program = `const { checks } = await import(${JSON.stringify(pathToFileURL(join(copy, 'scripts/lanes.mjs')).href)});
const lint = checks.find((lane) => lane.name === 'lint');
process.stdout.write(JSON.stringify(lint ? lint.commands : null));`;
  const r = spawnSync(process.execPath, ['--input-type=module', '-e', program], { cwd: copy, env: cleanEnv(), encoding: 'utf8', maxBuffer: 1 << 26 });
  if (r.status !== 0) throw new Error(`the copy's scripts/lanes.mjs could not be read: ${r.stderr}`);
  const commands = JSON.parse(r.stdout);
  if (!commands) throw new Error('the copy\'s checks has no lint lane');
  return commands.filter(([program]) => program !== 'cargo');
}

function runOne(copy, command, env, limitMs) {
  return new Promise((done) => {
    const [program, ...args] = command;
    const child = spawn(program === 'node' ? process.execPath : program, args, { cwd: copy, env, detached: true });
    let out = '';
    child.stdout.on('data', (chunk) => { out += chunk; });
    child.stderr.on('data', (chunk) => { out += chunk; });
    const stop = setTimeout(() => { try { process.kill(-child.pid, 'SIGKILL'); } catch {} out += `\nSTOPPED after ${limitMs} ms`; }, limitMs);
    child.on('close', (code) => { clearTimeout(stop); done({ command: command.slice(1).join(' '), code, out }); });
  });
}

export async function runLint(copy, { parallel = 6, limitMs = 6 * 60_000 } = {}) {
  const home = mkdtempSync(join(tmpdir(), 'blind-4075-home-'));
  const env = cleanEnv({ HOME: home, PATH: [dirname(process.execPath), process.env.PATH].join(delimiter) });
  const queue = lintCommands(copy);
  const results = [];
  await Promise.all(Array.from({ length: parallel }, async () => {
    while (queue.length) results.push(await runOne(copy, queue.shift(), env, limitMs));
  }));
  rmSync(home, { recursive: true, force: true });
  return results;
}

export function findings(results, needle) {
  const out = [];
  for (const { command, code, out: text } of results) {
    const lines = text.split('\n');
    lines.forEach((line, i) => {
      if (!line.includes(needle) || !/\b(?:FAIL|INVALID|BLOCKED)\b/.test(lines.slice(Math.max(0, i - 3), i + 1).join('\n'))) return;
      out.push({ command, code, text: lines.slice(Math.max(0, i - 3), i + 4).join('\n') });
    });
  }
  return out;
}

export const summary = (results) => results.map(({ command, code, out }) => `${command}: exit ${code}${code ? `\n  ${out.split('\n').filter(Boolean).slice(-4).join('\n  ')}` : ''}`).join('\n');

export function keepList(base, surfacesPath = 'brand/surfaces.json') {
  const surfaces = existsSync(join(base, surfacesPath)) ? readFileSync(join(base, surfacesPath), 'utf8') : '';
  const named = [...new Set(surfaces.match(/docs\/evidence\/[^"\s]+/g) ?? [])].filter((p) => MEDIA.test(p));
  const files = git(base, ['ls-files', '-z', '--cached', '--others', '--exclude-standard']).split('\0')
    .filter((p) => /\.jsonc?$/.test(p) && p !== surfacesPath && !p.startsWith('tests/acceptance/') && !/^docs\/evidence\/[^/]+\/media\.json$/.test(p) && !p.startsWith('node_modules/'));
  for (const path of files) {
    let text;
    try { text = readFileSync(join(base, path), 'utf8'); } catch { continue; }
    if (named.some((picture) => text.includes(picture)) && text.includes(surfacesPath)) return { path, text, named };
  }
  return { path: null, text: null, named };
}

export function withKeepEntry(text, existing, planted) {
  const value = JSON.parse(text);
  const visit = (node) => {
    if (Array.isArray(node)) {
      const at = node.findIndex((item) => item === existing || (item && typeof item === 'object' && JSON.stringify(item).includes(existing)));
      if (at !== -1) {
        node.push(typeof node[at] === 'string' ? planted : JSON.parse(JSON.stringify(node[at]).split(existing).join(planted)));
        return true;
      }
      return node.some(visit);
    }
    if (node && typeof node === 'object') {
      if (existing in node) { node[planted] = JSON.parse(JSON.stringify(node[existing])); return true; }
      return Object.values(node).some(visit);
    }
    return false;
  };
  if (!visit(value)) throw new Error(`no entry naming ${existing} was found to copy`);
  return `${JSON.stringify(value, null, 2)}\n`;
}

export function unusedFolder(base, from) {
  for (let n = from; ; n++) if (!existsSync(join(base, 'docs/evidence', String(n)))) return String(n);
}

export function relativeLinks(rev) {
  const markdown = treeOf(rev).filter((entry) => entry.path.endsWith('.md'));
  const media = new Map(treeOf(rev).filter((entry) => MEDIA.test(entry.path)).map((entry) => [entry.path, entry]));
  const links = [];
  for (const file of markdown) {
    const text = git(root, ['cat-file', 'blob', file.oid]);
    for (const match of text.matchAll(/\]\(\s*<?([^)\s>]+)>?(?:\s+"[^"]*")?\s*\)|\bsrc\s*=\s*["']([^"']+)["']/g)) {
      const target = (match[1] ?? match[2]).split('#')[0].split('?')[0];
      if (/^(?:[a-z]+:|\/|#)/i.test(target) || !MEDIA.test(target)) continue;
      const resolved = posix.normalize(posix.join(posix.dirname(file.path), decodeURIComponent(target)));
      links.push({ file: file.path, link: match[1] ?? match[2], target: resolved, base: media.get(resolved) ?? null });
    }
  }
  return links;
}

export function linkNow(text, baseLink, target) {
  const name = posix.basename(target);
  const candidates = [...text.matchAll(/\]\(\s*<?([^)\s>]+)>?(?:\s+"[^"]*")?\s*\)|\bsrc\s*=\s*["']([^"']+)["']/g)].map((m) => m[1] ?? m[2]);
  if (candidates.includes(baseLink)) return { kind: 'relative', link: baseLink };
  const byCommit = candidates.find((link) => link.includes(name) && /github\.com\/windoliver\/deepbuild\/(?:blob|raw)\/[0-9a-f]{7,40}\/|raw\.githubusercontent\.com\/windoliver\/deepbuild\/[0-9a-f]{7,40}\//.test(link));
  if (!byCommit) return { kind: 'gone', link: null };
  const m = byCommit.match(/(?:github\.com\/windoliver\/deepbuild\/(?:blob|raw)\/|raw\.githubusercontent\.com\/windoliver\/deepbuild\/)([0-9a-f]{7,40})\/([^?#)\s]+)/);
  return { kind: 'commit', link: byCommit, commit: m[1], path: decodeURIComponent(m[2]) };
}

export function judgeLinks(links, readMarkdown, blobOf) {
  const broken = [];
  for (const link of links) {
    const text = readMarkdown(link.file);
    if (text === null) { broken.push(`${link.file}: the file is gone, so its link to ${link.target} is too`); continue; }
    const now = linkNow(text, link.link, link.target);
    if (now.kind === 'gone') broken.push(`${link.file}: no link to ${link.target} by its relative path or by commit`);
    else if (now.kind === 'relative') {
      const held = blobOf(null, link.target);
      if (held !== link.base.oid) broken.push(`${link.file}: relative link ${link.link} opens ${held ? `other bytes (${held})` : 'nothing'} in the tree, not ${link.base.oid}`);
    } else {
      const held = blobOf(now.commit, now.path);
      if (held !== link.base.oid) broken.push(`${link.file}: link ${now.link} holds ${held ?? 'nothing in this object store'}, not the merge base's ${link.base.oid}`);
    }
  }
  return broken;
}

export async function fetchBytes(url) {
  const response = await fetch(url, { redirect: 'follow', signal: AbortSignal.timeout(60_000) });
  return { status: response.status, bytes: response.ok ? Buffer.from(await response.arrayBuffer()) : null };
}

export async function online() {
  try {
    const response = await fetch(`${REPO_URL}/raw/218b175a7fa67ebbbf72561d29d63b3a54706a4c/brand/surfaces.json`, { redirect: 'follow', signal: AbortSignal.timeout(20_000) });
    return response.ok;
  } catch {
    return false;
  }
}

export function addedAt(rev) {
  const out = git(root, ['log', '--diff-filter=A', '--name-only', '--format=%x00%H %ct', rev, '--', 'docs/evidence']);
  const first = new Map();
  for (const chunk of out.split('\0').filter(Boolean)) {
    const [head, ...files] = chunk.split('\n').filter(Boolean);
    const [commit, time] = head.split(' ');
    for (const file of files) if (MEDIA.test(file)) first.set(file, { commit, time: Number(time) });
  }
  return first;
}

export function pickThree(rev) {
  const media = treeOf(rev).filter((entry) => MEDIA.test(entry.path));
  const added = addedAt(rev);
  const dated = media.filter((entry) => added.has(entry.path)).map((entry) => ({ ...entry, ...added.get(entry.path) }));
  const holding = (entry) => {
    const at = blobsAt(root, [`${entry.commit}:${entry.path}`])[0];
    return at?.oid === entry.oid ? entry : { ...entry, commit: git(root, ['log', '-1', '--format=%H', rev, '--', entry.path]).trim() };
  };
  const byTime = [...dated].sort((a, b) => a.time - b.time || a.path.localeCompare(b.path));
  const largest = [...dated].sort((a, b) => b.size - a.size)[0];
  return { oldest: holding(byTime[0]), largest: holding(largest), newest: holding(byTime[byTime.length - 1]) };
}

export function isAncestor(cwd, older, newer) {
  return tryGit(cwd, ['merge-base', '--is-ancestor', older, newer]).status === 0;
}

export function unitLaneRun(prefix, testSource, plantedTest) {
  const sandbox = realpathSync(mkdtempSync(join(tmpdir(), prefix)));
  const repo = join(sandbox, 'repo');
  const home = join(sandbox, 'home');
  const tmp = join(sandbox, 'tmp');
  for (const dir of [repo, home, tmp]) mkdirSync(dir);
  for (const file of git(root, ['ls-files', '-z', '-co', '--exclude-standard']).split('\0').filter((f) => f && (!f.includes('/') || f.startsWith('scripts/') || f === 'tests/vitest-setup.ts'))) {
    const from = join(root, file);
    if (!existsSync(from) || !lstatSync(from).isFile()) continue;
    mkdirSync(dirname(join(repo, file)), { recursive: true });
    copyFileSync(from, join(repo, file), constants.COPYFILE_FICLONE);
  }
  symlinkSync(join(root, 'node_modules'), join(repo, 'node_modules'));
  write(repo, plantedTest, testSource);
  git(repo, ['init', '-q', '-b', 'main']);
  writeFileSync(join(repo, '.git/info/exclude'), '/node_modules\n');
  git(repo, ['add', '-A']);
  git(repo, ['commit', '-q', '--no-verify', '-m', 'the tree the run starts on']);
  git(repo, ['update-ref', 'refs/remotes/origin/main', 'HEAD']);
  const before = git(repo, ['status', '--porcelain', '--untracked-files=all']).split('\n').filter(Boolean);
  const program = `const { checks, runLanes } = await import(${JSON.stringify(pathToFileURL(join(repo, 'scripts/lanes.mjs')).href)});
const unit = checks.find((lane) => lane.name === 'unit');
if (!unit) { console.log('NO LANE: checks has no unit lane'); process.exit(3); }
process.exitCode = runLanes([{ ...unit, commands: [unit.commands[0]] }]);`;
  const env = cleanEnv({ HOME: home, TMPDIR: tmp, PATH: [dirname(process.execPath), process.env.PATH].join(delimiter) });
  const r = spawnSync(process.execPath, ['--input-type=module', '-e', program], { cwd: repo, env, encoding: 'utf8', timeout: 8 * 60_000, maxBuffer: 1 << 28 });
  const output = `${r.stdout ?? ''}${r.stderr ?? ''}${r.signal ? `\nSTOPPED (${r.signal})` : ''}`;
  const after = git(repo, ['status', '--porcelain', '--untracked-files=all']).split('\n').filter(Boolean);
  const written = (dir) => (existsSync(join(repo, dir)) ? readdirSync(join(repo, dir), { recursive: true }).map(String) : []);
  return { sandbox, repo, exit: r.status, output, before, after, written };
}

export function baseScripts(rev, entry) {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), 'blind-4075-base-scripts-')));
  const seen = new Set();
  const take = (path) => {
    if (seen.has(path)) return;
    seen.add(path);
    const text = git(root, ['show', `${rev}:${path}`]);
    write(dir, path, text);
    for (const m of text.matchAll(/(?:from\s+|import\s*\(\s*)['"](\.{1,2}\/[^'"]+)['"]/g)) take(posix.normalize(posix.join(posix.dirname(path), m[1])));
  };
  take(entry);
  return dir;
}

export const removeDir = (dir) => dir && rmSync(dir, { recursive: true, force: true });
