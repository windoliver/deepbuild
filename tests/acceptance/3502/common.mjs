import { spawnSync } from 'node:child_process';
import { accessSync, constants, existsSync, mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { homedir, loadavg, tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

export const REPO = fileURLToPath(new URL('../../../', import.meta.url)).replace(/\/$/, '');
export const SUITE = fileURLToPath(new URL('./', import.meta.url)).replace(/\/$/, '');
export const FIXTURES = join(SUITE, 'fixtures');

export const FLOOR = '0.3.13';
export const TREES = ['gpui-pre', 'gpui-pre-apple', 'gpui-pre-macos'];
export const TABLE = 'vendor/gpui-pre-apple/upstream/README.md';
export const KIT = 'https://github.com/longbridge/gpui-kit';
export const EVIDENCE = 'docs/evidence/3502';

export function blocked(why) {
  throw Error(`BLOCKED: ${why}`);
}
export function inconclusive(why, readings = []) {
  throw Error(`INCONCLUSIVE: ${why}${readings.length ? `\n${readings.slice(0, 40).join('\n')}` : ''}`);
}
export const clip = (text, most = 1500) => (text.length > most ? `${text.slice(0, most / 2)} … ${text.slice(-most / 2)}` : text);
export const tilde = (text) => String(text).split(homedir()).join('~');
export const read = (root, path) => (existsSync(join(root, path)) ? readFileSync(join(root, path), 'utf8') : null);

const made = [];
export function tempDir(tag) {
  const dir = mkdtempSync(join(tmpdir(), `deep-3502-${tag}-`));
  made.push(dir);
  return dir;
}
process.on('exit', () => { for (const dir of made) rmSync(dir, { recursive: true, force: true }); });

const parts = (version) => version.split('.').map(Number);
export function atLeast(version, floor) {
  const [a, b] = [parts(version), parts(floor)];
  for (let index = 0; index < 3; index += 1) if (a[index] !== b[index]) return a[index] > b[index];
  return true;
}

export const treeVersion = (root, tree) => /^\[package\][^[]*?^version = "([^"]+)"/ms.exec(read(root, `vendor/${tree}/Cargo.toml`) ?? '')?.[1] ?? null;

export function lockPackages(root) {
  return (read(root, 'Cargo.lock') ?? '').split('[[package]]').slice(1).map((block) => ({
    name: /^name = "([^"]+)"/m.exec(block)?.[1], version: /^version = "([^"]+)"/m.exec(block)?.[1], source: /^source = "([^"]+)"/m.exec(block)?.[1] ?? null,
  }));
}

function manifests(root) {
  const crates = existsSync(join(root, 'crates')) ? readdirSync(join(root, 'crates'), { withFileTypes: true }).filter((entry) => entry.isDirectory()).map(({ name }) => `crates/${name}/Cargo.toml`) : [];
  return ['Cargo.toml', ...crates].filter((path) => existsSync(join(root, path)));
}

export function judgePin(root = REPO) {
  const failures = [];
  const versions = Object.fromEntries(TREES.map((tree) => [tree, treeVersion(root, tree)]));
  for (const tree of TREES) {
    if (!versions[tree]) failures.push(`vendor/${tree}/Cargo.toml names no [package] version`);
    else if (!/^\d+\.\d+\.\d+$/.test(versions[tree])) failures.push(`vendor/${tree} is ${versions[tree]}, which is no release's version`);
    else if (!atLeast(versions[tree], FLOOR)) failures.push(`vendor/${tree} is ${versions[tree]}, before ${FLOOR}`);
  }
  const distinct = [...new Set(Object.values(versions).filter(Boolean))];
  if (distinct.length > 1) failures.push(`the three trees are not one release: ${TREES.map((tree) => `vendor/${tree} ${versions[tree] ?? 'unknown'}`).join(', ')}`);
  if (failures.length) return failures;
  const [release] = distinct;

  const lock = lockPackages(root);
  for (const tree of TREES) {
    const found = lock.filter(({ name }) => name === tree);
    if (found.length !== 1) failures.push(`Cargo.lock holds ${found.length} packages named ${tree} (${found.map(({ version, source }) => `${version} from ${source ?? 'a path'}`).join(', ') || 'none'}), not the one vendored tree`);
    else if (found[0].source) failures.push(`Cargo.lock resolves ${tree} from ${found[0].source}, not from vendor/${tree}`);
    else if (found[0].version !== release) failures.push(`Cargo.lock holds ${tree} ${found[0].version}, and vendor/${tree} is ${release}`);
  }

  const revs = new Map();
  const config = read(root, '.cargo/config.toml') ?? '';
  for (const path of manifests(root)) {
    const text = read(root, path);
    if (/^\s*\[patch[.\]]/m.test(text)) failures.push(`${path} holds a [patch] table; .cargo/config.toml holds the only patches`);
    let table = null;
    for (const line of text.split('\n')) {
      table = /^\s*\[(?:[\w.'"-]+\.)?(gpui-pre(?:-apple|-macos)?)\]\s*$/.exec(line)?.[1] ?? (/^\s*\[/.test(line) ? null : table);
      const inline = /^\s*(gpui-pre(?:-apple|-macos)?)\s*=\s*(?:"([^"]+)"|\{.*?\bversion\s*=\s*"([^"]+)")/.exec(line);
      const dotted = table && /^\s*version\s*=\s*"([^"]+)"/.exec(line);
      const [tree, asked] = inline ? [inline[1], inline[2] ?? inline[3]] : dotted ? [table, dotted[1]] : [];
      if (tree && asked.replace(/^[=^~\s]+/, '') !== release) failures.push(`${path} asks for ${tree} "${asked}", and vendor/${tree} is ${release}`);
    }
  }
  for (const path of [...manifests(root), '.cargo/config.toml']) {
    for (const [, url, rev] of (read(root, path) ?? '').matchAll(/git\s*=\s*"([^"]*gpui-kit[^"]*)"[^\n]*?\brev\s*=\s*"([0-9a-f]+)"/g)) {
      if (url !== KIT) failures.push(`${path} takes the toolkit from ${url}, a fork: gpui-kit and gpui-shell come from ${KIT}`);
      revs.set(rev, [...(revs.get(rev) ?? []), path]);
    }
  }
  if (!revs.size) failures.push(`no manifest names a commit of ${KIT}`);
  if (revs.size > 1) failures.push(`gpui-kit and gpui-shell are pinned to ${revs.size} commits: ${[...revs].map(([rev, paths]) => `${rev.slice(0, 12)} in ${[...new Set(paths)].join(', ')}`).join('; ')}`);
  const [rev] = [...revs.keys()];
  for (const name of ['gpui-kit', 'gpui-shell']) {
    const found = lock.filter((each) => each.name === name);
    const want = `git+${KIT}?rev=${rev}#${rev}`;
    if (found.length !== 1) failures.push(`Cargo.lock holds ${found.length} packages named ${name}`);
    else if (rev && found[0].source !== want) failures.push(`Cargo.lock resolves ${name} from ${found[0].source ?? 'a path'}, not from the commit the manifests name (${want})`);
  }
  for (const tree of TREES) {
    if (!RegExp(`^${tree}\\s*=\\s*\\{\\s*path\\s*=\\s*"vendor/${tree}"\\s*\\}`, 'm').test(config)) failures.push(`.cargo/config.toml doesn't put ${tree} on vendor/${tree}`);
  }
  return [...new Set(failures)];
}

export function requireNewPin(root = REPO) {
  const failures = judgePin(root);
  if (failures.length) throw Error(`this tree isn't on the new pin, one release at or past ${FLOOR}:\n${failures.join('\n')}`);
}

export const CARRIED = '## Carried patches';
export const RETIRED = '## Retired rows';
export const COLUMNS = 'Behavior|Issue|Files|Test|Budget|Removal';
export const RETIRED_COLUMNS = 'Behavior|Issue|Test|Upstream change';

const cells = (line) => line.trim().replace(/^\||\|$/g, '').split('|').map((cell) => cell.trim());
function tableUnder(text, heading) {
  const lines = text.split('\n');
  const start = lines.indexOf(heading);
  if (start < 0) return null;
  const table = [];
  for (let at = start + 1; at < lines.length && !lines[at].startsWith('#'); at += 1) {
    if (lines[at].startsWith('|')) table.push(lines[at]);
    else if (table.length) break;
  }
  return table.length < 2 ? null : { columns: cells(table[0]).join('|'), rows: table.slice(2).map(cells) };
}

export function carriedRows(text) {
  const table = tableUnder(text ?? '', CARRIED);
  if (!table || table.columns !== COLUMNS) return null;
  return table.rows.map(([behavior, issue, files, test, budget, removal]) => ({
    behavior, issue, test: test ?? '', budget: budget ?? '', removal: removal ?? '', files: [...(files ?? '').matchAll(/`([^`]+)`/g)].map(([, file]) => file),
  }));
}

export function retiredRows(text) {
  if (!(text ?? '').split('\n').includes(RETIRED)) return [];
  const table = tableUnder(text, RETIRED);
  if (!table || table.columns !== RETIRED_COLUMNS) return null;
  return table.rows.map(([behavior, issue, test, upstream]) => ({ behavior, issue, test: test ?? '', upstream: upstream ?? '' }));
}

export function rowTest(cell) {
  const [, path, name] = /^`(.+?) › (.+)`$/.exec(cell ?? '') ?? [];
  return path ? { path, name } : null;
}
export const rowName = (row) => `${row.issue} ${row.behavior}`;
export const inGpui = (row) => row.files.some((file) => TREES.some((tree) => file.startsWith(`vendor/${tree}/`)));

export function releaseDir(crate, version) {
  const stub = process.env.DEEP_VENDOR_RELEASES;
  const dir = stub ? join(resolve(stub), `${crate}-${version}`) : join(homedir(), '.cache/deepbuild/vendor-releases', `${crate}-${version}`);
  return existsSync(dir) ? dir : null;
}

const git = (root, args) => spawnSync('git', args, { cwd: root, encoding: 'utf8', maxBuffer: 1 << 28 });
export function mergeBase(root = REPO) {
  const run = git(root, ['merge-base', 'HEAD', 'origin/main']);
  if (run.status !== 0 || !/^[0-9a-f]{40}$/.test(run.stdout.trim())) blocked(`the merge base can't be read (git merge-base HEAD origin/main): ${clip(`${run.stderr}${run.error?.message ?? ''}`, 600)}`);
  return run.stdout.trim();
}
export function showAt(root, rev, path) {
  const run = git(root, ['show', `${rev}:${path}`]);
  if (run.status !== 0) blocked(`${path} can't be read at ${rev.slice(0, 12)} (git show): ${clip(run.stderr, 600)}`);
  return run.stdout;
}

const benchmark = () => import(pathToFileURL(join(REPO, 'scripts/benchmark.mjs')).href);
export const load = () => loadavg()[0];

export async function judgeLimit(limit, runs, loads) {
  const { judgeLimit: judge, fingerprint } = await benchmark();
  return judge({ limit, runs, fingerprint: fingerprint(), loads });
}

export async function timingProblem() {
  const now = load();
  const verdict = await judgeLimit(1, [0, 0, 0, 0, 0], Array.from({ length: 5 }, () => ({ start: now, end: now })));
  return verdict.status === 'PASS' ? null : verdict.reason;
}
export const referenceModels = async () => (await benchmark()).references.map(({ model }) => model);

const CARGO_ENV = { CARGO_INCREMENTAL: process.env.CARGO_INCREMENTAL ?? '0', CARGO_PROFILE_DEV_DEBUG: process.env.CARGO_PROFILE_DEV_DEBUG ?? '0' };
const built = new Map();
export function debugBinary(name) {
  if (built.has(name)) return built.get(name);
  const supplied = process.env.DEEP_BIN_DIR;
  const path = join(supplied === undefined ? join(REPO, 'target', 'debug') : resolve(supplied), name);
  if (supplied === undefined) {
    const run = spawnSync('cargo', ['build', '--locked', '--bin', name], { cwd: REPO, encoding: 'utf8', maxBuffer: 1 << 26, env: { ...process.env, ...CARGO_ENV } });
    if (run.error) blocked(`cargo could not run: ${run.error.message}`);
    if (run.status !== 0) blocked(`cargo build --locked --bin ${name} failed:\n${clip(tilde(run.stderr.split('\n').filter((line) => !/Blocking waiting|Compiling|Finished|Download/.test(line)).join('\n')), 4000)}`);
  } else if (supplied.trim() === '') blocked('DEEP_BIN_DIR is empty');
  try { accessSync(path, constants.X_OK); } catch { blocked(`the binary ${name} isn't at ${tilde(path)}`); }
  built.set(name, path);
  return path;
}
export function releaseBinary(name) {
  const key = `release ${name}`;
  if (built.has(key)) return built.get(key);
  const run = spawnSync('cargo', ['build', '--locked', '--release', '--bin', name], { cwd: REPO, encoding: 'utf8', maxBuffer: 1 << 26 });
  if (run.error) blocked(`cargo could not run: ${run.error.message}`);
  if (run.status !== 0) blocked(`cargo build --locked --release --bin ${name} failed:\n${clip(tilde(run.stderr.split('\n').filter((line) => !/Blocking waiting|Compiling|Finished|Download/.test(line)).join('\n')), 4000)}`);
  const path = join(REPO, 'target', 'release', name);
  try { accessSync(path, constants.X_OK); } catch { blocked(`the binary ${name} isn't at ${tilde(path)}`); }
  built.set(key, path);
  return path;
}
export function givenBinary(variable, what) {
  const path = process.env[variable];
  if (!path) blocked(`${variable} is unset: it carries the path of ${what} (README: The merge base)`);
  try { accessSync(path, constants.X_OK); } catch { blocked(`${variable} names ${tilde(path)}, which is missing or not executable`); }
  return path;
}
