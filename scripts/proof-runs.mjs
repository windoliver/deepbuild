// Fails before, and the mutation lane (#569): each tagged test runs on the change, on the merge base,
// on the planted wrong programs its criterion names, and against mutants of the lines the change adds.
// Results come from the runner's report, never from its output. The copies are a bay pair's (#1118)
// when the proof gets one, else temporary.
import { spawn, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { chmodSync, copyFileSync, existsSync, lstatSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, readlinkSync, realpathSync, renameSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { availableParallelism, tmpdir } from 'node:os';
import { basename, dirname, isAbsolute, join, posix, relative, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { claimPair, isBay } from './bays.mjs';
import { crates, exactTree, knownFailures, listed } from './lanes.mjs';
import { buildBinaries, placeHubBinaries, selectBinaries } from './proof-binaries.mjs';
import { acquire, release } from './throttle.mjs';
import { addedLines, git, isRustTestFile, isTestFile, listFiles, named, outsideTests, reachesText, relativeImports, resolveModule, RUNNER_CONFIG, rustTags, rustTests, show, spans, tagsIn, tagsOf, tagsWithImports, TEST_DATA, testImports, testPattern, underTestPaths } from './proof-change.mjs';
import { namedByConfig } from './proof-guard.mjs';

const REPORTER = pathToFileURL(fileURLToPath(new URL('./proof-reporter.mjs', import.meta.url))).href;
const VITEST_REPORTER = fileURLToPath(new URL('./proof-vitest-reporter.mjs', import.meta.url));
const BEFORE_FIX = 'Make each tagged test fail on the merge base at its assertion, or name a planted wrong program its criterion fails in tests/acceptance/<issue>/twins.json; a merge base that cannot install is repaired on main.';
const STALE_FIX = "Write the twin's lines.json again against the file as the change holds it, by a blind redraft of its suite's twin.";
const MUTATION_FIX = 'Assert what the criterion names so a mutant of the added lines fails its tests, or name a planted wrong program in tests/acceptance/<issue>/twins.json; install the tool a BLOCKED line names.';

// Every temporary folder of a run lies in one folder of its own. A run stopped by a signal can't
// remove it, so a watcher outside the run's process group does once the run's process is gone.
let runFolder = null;
export function temporary(prefix) {
  if (!runFolder) {
    runFolder = realpathSync(mkdtempSync(join(tmpdir(), 'deep-proof-run-')));
    spawn('sh', ['-c', 'while kill -0 "$1" 2>/dev/null; do sleep 1; done; rm -rf "$2"', 'sh', String(process.pid), runFolder], { detached: true, stdio: 'ignore' }).unref();
  }
  return mkdtempSync(join(runFolder, prefix));
}
// The proof's bay pair, claimed at its first copy and given back with its temporary folder: null when the
// proof gets none, as a scene a test starts or a proof under another's pair, which keep temporary copies.
let pair;
function bayPair(root) {
  if (pair === undefined) {
    const claimed = claimPair(root, (line) => console.log(line));
    pair = claimed.refused ? null : claimed;
  }
  return pair;
}

/** spawnSync, through the pair in one of its bays, so what a dead proof left running there is stopped at the next claim. */
export function spawnIn(directory, command, args, options) {
  return pair?.run && within(pair.folder, directory) ? pair.run(command, args, options) : spawnSync(command, args, options);
}

/**
 * Seals and gives back the proof's bay pair, and removes the run's folder. It never throws: a folder that can't be
 * removed (a child still writing in it, a file the run can't delete) is left to the watcher, and what was left is
 * returned for the lane to print, so a cleanup failure never replaces the lane's own result.
 */
export function removeTemporaries() {
  const held = pair;
  pair = undefined;
  let unsealed = null;
  if (held?.close) {
    try {
      held.close();
    } catch (error) {
      unsealed = `the bay pair could not be sealed (${error?.message ?? error}); the next claim builds cold`;
    }
  }
  const folder = runFolder;
  runFolder = null;
  if (!folder) return unsealed;
  try {
    rmSync(folder, { recursive: true, force: true });
    return unsealed;
  } catch (error) {
    return [unsealed, `${folder} could not be removed (${error?.code ?? error?.message ?? error}); the run's watcher removes it once this process exits`].filter(Boolean).join('; ');
  }
}

/** The environment for the runs: a lane's own `node --test` must not report to a parent runner. */
export function childEnv(extra = {}) {
  const inherited = { ...process.env };
  delete inherited.DEEP_BIN_DIR;
  delete inherited.DEEP_PROOF_REPORTS;
  delete inherited.DEEP_PROOF_EARLIER;
  const environment = { ...inherited, ...extra };
  delete environment.NODE_TEST_CONTEXT;
  // A test under a mutant that runs the lanes itself mustn't hand that mutant to their own runs.
  delete environment.__STRYKER_ACTIVE_MUTANT__;
  return environment;
}

const firstLine = (text) => String(text).split('\n').map((line) => line.trim()).find(Boolean) ?? '';

/** A temporary checkout of `rev` from `git archive`, so the repository's worktrees and refs stay as they were. */
export function checkout(root, rev, prefix) {
  const directory = temporary(prefix);
  const result = spawnSync('sh', ['-c', 'git -C "$1" archive "$2" | tar -xf - -C "$3"', 'sh', root, rev, directory], { encoding: 'utf8' });
  if (result.status !== 0) throw Error(`git archive ${rev} failed: ${firstLine(result.stderr)}`);
  return directory;
}

const within = (directory, path) => path === directory || path.startsWith(`${directory}/`);

/** Makes room for the file `to` in the checkout at `directory`, never through a link out of it; returns its path. */
export function place(directory, to) {
  const target = join(directory, to);
  // A write through a link, such as into the repository's node_modules, would change files outside;
  // where the nearest existing folder really is shows it before anything is made.
  let existing = dirname(target);
  while (!existsSync(existing)) existing = dirname(existing);
  const parent = realpathSync(existing);
  if (!within(directory, parent)) throw Error(`${to} leads out of the checkout, to ${parent}`);
  mkdirSync(dirname(target), { recursive: true });
  rmSync(target, { force: true });
  return target;
}

function copy(root, path, directory, to = path) {
  put(join(root, path), directory, to);
}

/** Lays `overlay`, path to source file, over the checkout. */
export function lay(directory, overlay) {
  for (const [to, from] of overlay) put(from, directory, to);
}

/** Copies the file `source` to `to` in the checkout; in a bay, one already holding its bytes keeps its mtime. */
function put(source, directory, to) {
  if (isBay(directory) && same(source, join(directory, to)) && within(directory, realpathSync(dirname(join(directory, to))))) return;
  const target = place(directory, to);
  if (lstatSync(source).isSymbolicLink()) symlinkSync(readlinkSync(source), target);
  else copyFileSync(source, target);
}

/**
 * A temporary copy of the change as the worktree holds it, laid out as the merge base's checkout is:
 * no .git, and a node_modules folder whose entries link to the repository's (StrykerJS's sandbox
 * reads no node_modules that is itself a link). A workspace package's relative link is made anew, so
 * it reaches the copy's own package.
 */
function copyChange(root, prefix, modules = root) {
  const directory = temporary(prefix);
  for (const path of listFiles(root)) copy(root, path, directory);
  const link = (folder) => {
    mkdirSync(join(directory, folder), { recursive: true });
    for (const name of readdirSync(join(modules, folder))) {
      const source = join(modules, folder, name), target = join(directory, folder, name);
      if (existsSync(target)) continue;
      const stat = lstatSync(source);
      if (stat.isSymbolicLink() && !isAbsolute(readlinkSync(source))) symlinkSync(readlinkSync(source), target);
      else if (stat.isDirectory() && name.startsWith('@') && folder === 'node_modules') link(join(folder, name));
      // A tool's cache, such as vitest's in .vite, is the copy's own, so no run writes the repository's.
      else if (stat.isDirectory() && name.startsWith('.') && name !== '.bin') mkdirSync(target);
      else symlinkSync(source, target);
    }
  };
  if (modules && existsSync(join(modules, 'node_modules'))) link('node_modules');
  return directory;
}

/**
 * Makes a checkout one the tests can read as they read the repository: a .git of its own holding the
 * repository's refs at the change's HEAD (objects read from the repository, never written there), and
 * the workspaces' builds. Every side gets the same, so a test can't tell them apart by either.
 * Returns why the build failed, or null.
 */
function prepare(root, change, directory, run = build) {
  const common = resolve(root, git(root, ['rev-parse', '--git-common-dir']).trim());
  git(directory, ['init', '-q', '--template=', directory]);
  writeFileSync(join(directory, '.git/objects/info/alternates'), `${join(common, 'objects')}\n`);
  const refs = git(root, ['for-each-ref', '--format=%(objectname) %(refname)']).split('\n').filter(Boolean).map((row) => `create ${row.split(' ')[1]} ${row.split(' ')[0]}`);
  git(directory, ['update-ref', '--stdin'], { input: `${refs.join('\n')}\n`, stdio: ['pipe', 'pipe', 'pipe'] });
  git(directory, ['update-ref', '--no-deref', 'HEAD', change.head]);
  git(directory, ['read-tree', 'HEAD']);
  return run(directory);
}

const workspaces = (directory) => existsSync(join(directory, 'package.json')) && Boolean(JSON.parse(readFileSync(join(directory, 'package.json'), 'utf8')).workspaces);

/**
 * The workspace packages a mutant of `paths` reaches through a build (#1120): the packages holding them and every
 * package that depends on one of those, directly or through others, read from the reverse workspace graph of the
 * packages/* folders in `directory`. A dependent comes after what it depends on, as its build reads their output.
 */
function mutantScope(directory, paths) {
  const folders = readdirSync(join(directory, 'packages')).filter((folder) => existsSync(join(directory, 'packages', folder, 'package.json')));
  const manifests = new Map(folders.map((folder) => [folder, JSON.parse(readFileSync(join(directory, 'packages', folder, 'package.json'), 'utf8'))]));
  const folderOf = new Map([...manifests].map(([folder, { name }]) => [name, folder]));
  const needs = new Map([...manifests].map(([folder, manifest]) => [folder, new Set(['dependencies', 'devDependencies', 'peerDependencies', 'optionalDependencies'].flatMap((field) => Object.keys(manifest[field] ?? {})).map((name) => folderOf.get(name)).filter((other) => other && other !== folder))]));
  const scope = new Set(paths.map((path) => path.split('/')[1]).filter((folder) => manifests.has(folder)));
  for (let grew = true; grew;) {
    grew = false;
    for (const [folder, wants] of needs) {
      if (scope.has(folder) || ![...wants].some((other) => scope.has(other))) continue;
      scope.add(folder);
      grew = true;
    }
  }
  const ordered = [], seen = new Set();
  const visit = (folder) => {
    if (seen.has(folder)) return; // also ends a cycle in the graph
    seen.add(folder);
    for (const other of needs.get(folder)) if (scope.has(other)) visit(other);
    ordered.push(folder);
  };
  for (const folder of [...scope].sort()) visit(folder);
  return ordered;
}

/**
 * The change in a prepared copy: its directory, where its packages are installed, and why it can't
 * run there, or null. Its packages are what its own lock installs, as the merge base's are, not the
 * worktree's, which an install from inputs the lock doesn't hold may have re-pointed.
 */
export function changeCopy(root, change, use = 'change', overlay = new Map()) {
  if (bayPair(root)) return inBay(root, 'change', use, overlay);
  // The install has a folder of its own, which the copy links as it would the repository's, so what
  // the change's build does to the copy's packages can be undone from it. With no lock there is no
  // install to hold the worktree's to, and the copy links the worktree's.
  const locked = ['npm-shrinkwrap.json', 'package-lock.json'].some((lock) => existsSync(join(root, lock)));
  const modules = locked ? copyChange(root, 'deep-proof-modules-', null) : root;
  const failed = modules === root ? null : install(modules);
  const directory = copyChange(root, 'deep-proof-checkout-', modules);
  const blocked = failed ?? prepare(root, change, directory);
  undoBuild(root, directory, [], modules);
  return { directory, modules, blocked };
}

/**
 * Undoes what the change's build wrote in a checkout it ran in, but its output: puts back every file
 * the change holds but those in `keep`, as the mutants StrykerJS writes, and removes any it added that
 * a test run reads as a test's own or as the run's setup: a test, a script under the test paths or a
 * file there a resolver tries first for want of an extension, a runner config, a package, as under a
 * node_modules the copy doesn't link to the repository's, or a link, which can lead a test's imports
 * anywhere. Data it generates, such as a table a test reads, stays.
 */
export function undoBuild(root, directory, keep = [], modules = root) {
  const held = listFiles(root).filter((path) => !keep.includes(path));
  // A bay keeps its own builds and packages, and a file that already holds the change's bytes keeps its mtime, so
  // nothing is rebuilt for it.
  const bay = isBay(directory);
  // Names compare in lower case, as a disk that ignores case resolves Support.json for support.json.
  const tracked = new Set(listFiles(root).map((path) => path.toLowerCase()));
  const heldName = (path) => tracked.has(path.toLowerCase());
  // A json file a resolver tries before a tracked folder's index; a module of its stem it loses to.
  const stems = new Set([...tracked].flatMap((path) => path.split('/').slice(1).map((_, at) => path.split('/').slice(0, at + 1).join('/'))));
  const shadows = (path) => /\.json$/i.test(path) && stems.has(path.slice(0, -'.json'.length).toLowerCase());
  const walk = (folder) => {
    for (const entry of readdirSync(join(directory, folder), { withFileTypes: true })) {
      const path = folder ? `${folder}/${entry.name}` : entry.name;
      if (path === '.git' || (bay && (path === 'target' || path === 'node_modules'))) continue;
      // The copy's node_modules links to the repository's packages, scope by scope, as copyChange laid it.
      // An entry the build replaced, as with a folder of its own, is linked anew.
      if (folder === 'node_modules' || /^node_modules\/@[^/]+$/.test(folder)) {
        const source = join(modules, path), target = join(directory, path);
        if (!existsSync(source)) rmSync(target, { recursive: true, force: true });
        else if (entry.isDirectory() && entry.name.startsWith('@')) walk(path);
        else if (!entry.name.startsWith('.') || entry.name === '.bin') {
          const link = lstatSync(source).isSymbolicLink() && !isAbsolute(readlinkSync(source)) ? readlinkSync(source) : source;
          if (!entry.isSymbolicLink() || readlinkSync(target) !== link) {
            rmSync(target, { recursive: true, force: true });
            symlinkSync(link, target);
          }
        }
      } else if (entry.isSymbolicLink() && !heldName(path)) rmSync(join(directory, path), { force: true });
      else if (entry.isDirectory()) walk(path);
      else if (!heldName(path) && (path.split('/').includes('node_modules') || RUNNER_CONFIG.test(path) || (underTestPaths(path) && (/\.[cm]?[jt]sx?$|(?:^|\/)[^./]+$|(?:^|\/)package\.json$/i.test(path) || shadows(path))))) rmSync(join(directory, path), { force: true });
    }
  };
  walk('');
  for (const path of held) {
    if (bay && same(join(root, path), join(directory, path))) continue;
    copy(root, path, directory);
  }
}

/** Whether two files hold the same bytes, or two links the same target, not following either. */
function same(a, b) {
  try {
    const [one, two] = [lstatSync(a), lstatSync(b)];
    if (one.isSymbolicLink() || two.isSymbolicLink()) return one.isSymbolicLink() && two.isSymbolicLink() && readlinkSync(a) === readlinkSync(b);
    return one.isFile() && two.isFile() && one.mode === two.mode && readFileSync(a).equals(readFileSync(b));
  } catch {
    return false;
  }
}

/**
 * The merge base installed and prepared, in the base bay or a temporary checkout: its directory, and why it can't run
 * there, or null. `use` and `overlay` are as changeCopy's.
 */
export function baseCheckout(root, change, use = 'base', overlay = new Map()) {
  if (bayPair(root)) return inBay(root, 'base', use, overlay);
  const directory = checkout(root, change.base, 'deep-proof-checkout-');
  return { directory, blocked: install(directory) ?? prepare(root, change, directory) };
}

/**
 * A copy in the proof's bay of `role`, replaced to the use's recipe (`use` names it in the record), installed as its
 * lock asks and built: the base's as the merge base holds it, the change's with what the build did undone. `overlay`,
 * path to source, is what the caller lays over the copy, laid here before the build when `early`, as a twin is.
 */
function inBay(root, role, use, overlay, early = false, run = build) {
  if (pair.blocked) return { directory: null, modules: null, blocked: pair.blocked };
  let bay, failed;
  try {
    ({ bay, failed } = pair.use(role, use, overlay));
  } catch (error) {
    return { directory: null, modules: null, blocked: `the ${role} bay could not be replaced: ${firstLine(error.message)}` };
  }
  if (early) {
    try {
      lay(bay, overlay);
    } catch (error) {
      return { directory: null, modules: null, refused: `cannot be laid over the change: ${firstLine(error.message)}` };
    }
  }
  // A build of the same key kept from an earlier use is laid back instead (#3019).
  const blocked = failed ?? pair.build(role, () => run(bay));
  if (role === 'change') undoBuild(root, bay, early ? [...overlay.keys()] : [], bay);
  if (early) lay(bay, overlay);
  return { directory: bay, modules: bay, blocked };
}

/** Installs a checkout's packages from its lock, as npm ci does; returns why it failed, or null. */
function install(directory) {
  if (!existsSync(join(directory, 'package.json'))) return null;
  const result = spawnSync('npm', ['ci', '--no-audit', '--no-fund'], { cwd: directory, env: childEnv(), encoding: 'utf8', maxBuffer: 1 << 28, timeout: TIMEOUT });
  if (timedOut(result)) return `npm ci ${stopped(['npm ci']).get('npm ci')}`;
  if (result.status !== 0) return `npm ci failed there: ${firstLine([result.stderr, result.stdout].join('\n').split('\n').find((line) => /\bnpm (?:error|ERR!)/.test(line) && !/A complete log|^npm error\s*$/.test(line)) ?? result.stderr ?? result.error?.message).replace(/^npm (?:error|ERR!)\s*/, '')}`;
  return null;
}

/** Builds the workspaces of the checkout in `directory`; returns why it failed, or null. */
function build(directory, only = null) {
  if (!workspaces(directory)) return null;
  const folders = (only ?? []).map((folder) => `packages/${folder}`);
  if (only && !folders.length) return null;
  const result = spawnIn(directory, process.execPath, [fileURLToPath(new URL('./build-packages.mjs', import.meta.url)), ...folders], { cwd: directory, env: childEnv(), encoding: 'utf8', maxBuffer: 1 << 28, timeout: TIMEOUT });
  if (result.status !== 0) return `${['node scripts/build-packages.mjs', ...folders].join(' ')} failed: ${firstLine(result.stderr || result.error?.message || result.stdout)}`;
  return null;
}

function keepOutput(root, directory) {
  const held = new Set(listFiles(root)), kept = temporary('deep-proof-output-'), paths = [];
  const walk = (folder) => {
    for (const entry of readdirSync(join(directory, folder), { withFileTypes: true })) {
      const path = folder ? `${folder}/${entry.name}` : entry.name;
      if (entry.name === 'node_modules' || (!folder && ['.git', 'target'].includes(entry.name))) continue;
      if (entry.isDirectory()) walk(path);
      else if (!held.has(path)) {
        put(join(directory, path), kept, path);
        paths.push(path);
      }
    }
  };
  walk('');
  const caches = join(directory, 'node_modules');
  const elsewhere = !isBay(directory) && (existsSync(join(directory, 'target')) || (existsSync(caches) && readdirSync(caches, { withFileTypes: true }).some((entry) => entry.isDirectory() && entry.name.startsWith('.') && entry.name !== '.bin' && readdirSync(join(caches, entry.name)).length)));
  return elsewhere ? null : { kept, paths };
}

function keptStamp(directory) {
  const hash = createHash('sha256');
  const walk = (folder) => {
    for (const entry of readdirSync(join(directory, folder), { withFileTypes: true }).sort((a, b) => (a.name < b.name ? -1 : 1))) {
      const path = `${folder}/${entry.name}`;
      if (entry.isDirectory()) walk(path);
      else {
        const { size, mtimeMs } = lstatSync(join(directory, path));
        hash.update(`${path}\0${size}\0${mtimeMs}\0`);
      }
    }
  };
  try {
    for (const kept of ['target', 'node_modules']) if (existsSync(join(directory, kept))) walk(kept);
  } catch {
    return null;
  }
  return hash.digest('hex');
}

export function twinScope(root, paths) {
  if (!existsSync(join(root, 'packages')) || String(JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')).workspaces) !== 'packages/*') return null;
  const inPackage = (path) => path.toLowerCase().startsWith('packages/') && existsSync(join(root, 'packages', path.split('/')[1], 'package.json'));
  const reads = paths.every(inPackage) ? null : buildReads(root);
  const read = paths.filter((path) => inPackage(path) || !reads || reads.files.has(path.toLowerCase()) || [...reads.folders].some((folder) => path.toLowerCase().startsWith(`${folder}/`)));
  const scope = mutantScope(root, read);
  return read.every((path) => path.startsWith('packages/') && scope.includes(path.split('/')[1]) && !/(?:^|\/)(?:package|package-lock|npm-shrinkwrap)\.json$/i.test(path)) ? scope : null;
}

function specifiers(text) {
  return [
    ...[...text.matchAll(/^\s*import\s+(?:(?:[\w$*{}\s,]|\/\/[^\n]*|\/\*[\s\S]*?\*\/)+?\s+from\s+)?(['"])([^'"\n]+)\1/gm)].map((match) => match[2]),
    ...[...text.matchAll(/^\s*export\s+(?:type\s+)?(?:\*(?:\s+as\s+[\w$]+)?|\{[^}]*\})\s*from\s+(['"])([^'"\n]+)\1/gm)].map((match) => match[2]),
    ...[...text.matchAll(/(?<![\w$.])(?:import|require)\s*\(\s*([^)]*?)\s*\)/g)].map(([, argument]) => /^(['"`])([^'"`$]+)\1$/.exec(argument)?.[2] ?? null),
    ...[...text.matchAll(/^\s*\/\/\/\s*<reference\s+path\s*=\s*(['"])([^'"\n]+)\1/gm)].map((match) => (/^[./]/.test(match[2]) ? match[2] : `./${match[2]}`)),
  ];
}

const QUOTED = /'((?:[^'\\\n]|\\.)*)'|"((?:[^"\\\n]|\\.)*)"|`((?:[^`\\$]|\\.|\$(?!\{))*)`/g;
const pathsWritten = (text, quoted = QUOTED) => [...text.matchAll(quoted)].flatMap((match) => match.slice(1).find((part) => part !== undefined).split(/\s+/)).filter((token) => /^[\w.@~-][\w./@~+-]*$/.test(token));

const pathPrefixes = (text) => [...text.matchAll(/`((?:[^`\\$]|\\.|\$(?!\{))*)\$\{|(['"])((?:[^'"\\\n]|\\.)*)\2\s*\+/g)].map((match) => (match[1] ?? match[3]).split(/\s+/).at(-1)).filter((token) => /^[\w.@~-][\w./@~+-]*$/.test(token) && /^\.|\//.test(token)).map((token) => (token.endsWith('/') ? token : posix.dirname(token)));

const buildReadsOf = new Map();
function buildReads(root) {
  if (!buildReadsOf.has(root)) {
    try {
      buildReadsOf.set(root, followBuilds(root));
    } catch {
      buildReadsOf.set(root, null);
    }
  }
  return buildReadsOf.get(root);
}

function followBuilds(root) {
  const held = new Set(listFiles(root)), heldFolders = new Set([...held].flatMap((path) => path.split('/').slice(1).map((_, at) => path.split('/').slice(0, at + 1).join('/'))));
  const files = new Set(), folders = new Set(), seen = new Set();
  let anywhere = false;
  const at = (from, to) => posix.normalize(posix.join(from, to)).replace(/\/$/, '');
  const inside = (path) => path !== '..' && !path.startsWith('../') && !posix.isAbsolute(path);
  const textOf = (path) => readFileSync(join(root, path), 'utf8');
  const packages = readdirSync(join(root, 'packages')).filter((folder) => held.has(`packages/${folder}/package.json`)).map((folder) => `packages/${folder}`);
  const names = new Map(packages.map((folder) => [JSON.parse(textOf(`${folder}/package.json`)).name, folder]));
  const packageOf = (path) => packages.find((folder) => path.startsWith(`${folder}/`));
  const written = (path, folder) => {
    if (!inside(path)) return;
    if (!folder) files.add(path.toLowerCase());
    else if (path === '.') anywhere = true;
    else folders.add(path.toLowerCase());
  };
  const nameWritten = (bases, token, bare) => {
    if (!bare && !/\/|\.\w+$/.test(token)) return;
    for (const base of bases) {
      const path = at(base, token);
      if (!inside(path) || path === '.') continue;
      if (heldFolders.has(path) || token.endsWith('/')) written(path, true);
      else if (held.has(path) || /\/|\.\w+$/.test(token)) written(path, false);
    }
  };
  const literals = (path, text, bases, bare) => {
    for (const token of pathsWritten(text)) nameWritten(bases, token, bare);
    for (const prefix of pathPrefixes(text)) for (const base of bases.slice(0, -1)) written(at(base, prefix), true);
  };
  const resolved = (path) => [path, ...['.js', '.mjs', '.cjs', '.jsx', '.ts', '.mts', '.cts', '.tsx', '.d.ts'].flatMap((extension) => [`${path}${extension}`, `${path}/index${extension}`]), ...['.ts', '.tsx', '.d.ts'].map((extension) => path.replace(/\.jsx?$/, extension)), path.replace(/\.mjs$/, '.mts'), path.replace(/\.cjs$/, '.cts')].find((candidate) => held.has(candidate));
  const rust = () => {
    if (!held.has('Cargo.toml') || seen.has('\0rust')) return;
    seen.add('\0rust');
    for (const path of ['Cargo.toml', 'Cargo.lock', 'rust-toolchain', 'rust-toolchain.toml']) written(path, false);
    written('.cargo', true);
    const crates = [];
    for (const [, list] of textOf('Cargo.toml').matchAll(/^\s*(?:members|exclude)\s*=\s*\[([^\]]*)\]/gm)) {
      for (const [, pattern] of list.matchAll(/"([^"]+)"/g)) {
        const match = new RegExp(`^${pattern.replace(/[.+^${}()|[\]\\]/g, '\\$&').replaceAll('*', '[^/]*')}/Cargo\\.toml$`);
        crates.push(...[...held].filter((path) => match.test(path)).map((path) => posix.dirname(path)));
      }
    }
    const scan = (path, bases) => {
      for (const token of pathsWritten(textOf(path), /"((?:[^"\\\n]|\\.)*)"/g)) {
        for (const base of bases) if (path.endsWith('.toml') && held.has(`${at(base, token)}/Cargo.toml`) && !crates.includes(at(base, token))) crates.push(at(base, token));
        nameWritten(bases, token, false);
      }
    };
    for (const path of [...held].filter((candidate) => candidate === 'Cargo.toml' || candidate.startsWith('.cargo/'))) scan(path, ['.']);
    for (let index = 0; index < crates.length; index += 1) {
      const crate = crates[index];
      written(crate, true);
      for (const path of [...held].filter((candidate) => candidate.startsWith(`${crate}/`) && /\.(?:rs|toml)$/.test(candidate))) scan(path, [posix.dirname(path), crate]);
    }
  };
  const nameOf = (specifier) => specifier.split('/').slice(0, specifier.startsWith('@') ? 2 : 1).join('/');
  const workspace = (specifier) => names.get(nameOf(specifier));
  const entry = (specifier) => {
    const folder = workspace(specifier), subpath = `.${specifier.slice(nameOf(specifier).length)}`;
    const { exports, main } = JSON.parse(textOf(`${folder}/package.json`));
    const named = subpath === '.' && typeof exports === 'string' ? exports : exports?.[subpath]?.import ?? exports?.[subpath]?.default ?? exports?.[subpath] ?? (subpath === '.' ? main ?? 'index.js' : null);
    return typeof named === 'string' ? at(folder, named) : `${folder}/dist`;
  };
  const loaded = (path) => {
    if (seen.has(`\0load\0${path}`)) return;
    seen.add(`\0load\0${path}`);
    const owner = packageOf(path);
    if (!held.has(path)) {
      const source = ['.ts', '.tsx', '.mts'].map((extension) => path.replace('/dist/', '/src/').replace(/\.[cm]?js$/, extension)).find((candidate) => held.has(candidate));
      if (source) loaded(source);
      else if (owner) for (const file of [...held].filter((candidate) => candidate.startsWith(`${owner}/`) && /\.[cm]?[jt]sx?$/.test(candidate) && !isTestFile(candidate))) loaded(file);
      else written(posix.dirname(path), true);
      return;
    }
    if (isTestFile(path)) return;
    const text = textOf(path), folder = posix.dirname(path);
    literals(path, text, [folder, owner ?? folder, '.'], true);
    if (/\bchild_process\b/.test(text)) rust();
    for (const specifier of specifiers(text)) {
      if (specifier === null || specifier.startsWith('#')) anywhere = true;
      else if (specifier.startsWith('.')) loaded(resolved(at(folder, specifier)) ?? at(folder, specifier));
      else if (specifier && workspace(specifier)) loaded(entry(specifier));
    }
  };
  const module = (path, strict, cwd) => {
    const key = `${path}\0${strict}\0${cwd}`;
    if (seen.has(key)) return true;
    seen.add(key);
    if (!inside(path)) return !strict;
    if (strict && packageOf(path) && (packageOf(path) !== cwd || !held.has(path))) loaded(path);
    if (!held.has(path) && !packageOf(path)) written(posix.dirname(path), true);
    if (!held.has(path)) return !strict || Boolean(packageOf(path));
    written(path, false);
    for (const declaration of [/\.[cm]?js$/.test(path) ? ['.d.ts', '.d.mts', '.d.cts', '.ts', '.mts', '.cts'].map((extension) => path.replace(/\.[cm]?js$/, extension)) : []].flat()) {
      written(declaration, false);
      if (held.has(declaration)) module(declaration, false, cwd);
    }
    const text = textOf(path), folder = posix.dirname(path);
    for (const specifier of specifiers(text)) {
      if (specifier === null) {
        if (strict) return false;
        continue;
      }
      if (specifier.startsWith('#')) {
        if (strict) return false;
        anywhere = true;
        continue;
      }
      if (!specifier.startsWith('.')) {
        if (strict && workspace(specifier)) loaded(entry(specifier));
        continue;
      }
      if (!module(resolved(at(folder, specifier)) ?? at(folder, specifier), strict, cwd)) return false;
    }
    if (!strict) return true;
    literals(path, text, [folder, cwd, '.'], true);
    if (/\bchild_process\b/.test(text)) rust();
    return true;
  };
  const config = (path, take = { files: true, include: true, project: true }) => {
    if (!inside(path)) return false;
    const file = [path, `${path}.json`, `${path}/tsconfig.json`].find((candidate) => held.has(candidate));
    if (!file) return false;
    if (seen.has(`${file}\0${take.files}\0${take.include}\0${take.project}`)) return true;
    seen.add(`${file}\0${take.files}\0${take.include}\0${take.project}`);
    written(file, false);
    let options;
    try {
      options = JSON.parse(textOf(file).replace(/("(?:[^"\\]|\\.)*")|\/\/[^\n]*|\/\*[\s\S]*?\*\//g, (_, string) => string ?? '').replace(/,(\s*[}\]])/g, '$1'));
    } catch {
      return false;
    }
    const folder = posix.dirname(file);
    if (['paths', 'baseUrl', 'typeRoots', 'rootDirs', 'jsxImportSource'].some((option) => options.compilerOptions?.[option] !== undefined)) return false;
    if ([options.compilerOptions?.types ?? []].flat().some((type) => typeof type !== 'string' || /^[./]/.test(type))) return false;
    for (const base of [options.extends ?? []].flat()) {
      if (typeof base !== 'string' || posix.isAbsolute(base) || base.includes('${')) return false;
      const inherits = { files: take.files && !options.files, include: take.include && !options.include, project: false };
      if (!base.startsWith('.') && workspace(base) && ['tsconfig', 'exports'].some((field) => JSON.parse(textOf(`${workspace(base)}/package.json`))[field] !== undefined)) return false;
      if (base.startsWith('.') && !config(at(folder, base), inherits)) return false;
      if (!base.startsWith('.') && workspace(base) && !config(at(workspace(base), `.${base.slice(nameOf(base).length)}`), inherits)) return false;
    }
    for (const reference of options.references ?? []) if (typeof reference?.path !== 'string' || !config(at(folder, reference.path))) return false;
    const patterns = [...(take.files ? options.files ?? [] : []), ...(take.include ? options.include ?? [] : [])];
    if (take.project && !options.files && !options.include) patterns.push('**/*');
    for (const pattern of patterns) {
      if (typeof pattern !== 'string' || pattern.includes('${')) return false;
      const path = at(folder, pattern).split('/');
      const wild = path.findIndex((part) => /[*?]/.test(part));
      const fixed = (wild < 0 ? path : path.slice(0, wild)).join('/') || '.';
      written(fixed, false);
      written(fixed, true);
      for (const file of [...held].filter((candidate) => (candidate === fixed || candidate.startsWith(`${fixed}/`)) && !packageOf(candidate) && /\.[cm]?[jt]sx?$/.test(candidate))) module(file, false, folder);
    }
    return true;
  };
  const command = (folder, line) => {
    if (/[^\w\s./@:=,+&|;-]/.test(line) || /(?:^|[^&])&(?:[^&]|$)/.test(line)) return false;
    for (const part of line.split(/&&|\|\||[;|]/)) {
      const [program, ...rest] = part.trim().split(/\s+/);
      if (program === 'node') {
        if (!rest.length || rest[0].startsWith('-') || !module(at(folder, rest[0]), true, folder)) return false;
        for (const argument of rest.slice(1)) written(at(folder, argument), false);
      } else if (program === 'tsc') {
        const projects = [];
        for (let index = 0, many = false; index < rest.length; index += 1) {
          if (['-p', '--project'].includes(rest[index])) projects.push(rest[(index += 1)]);
          else if (['-b', '--build'].includes(rest[index])) many = true;
          else if (!rest[index].startsWith('-')) {
            if (!many) return false;
            projects.push(rest[index]);
          }
        }
        for (const project of projects.length ? projects : ['tsconfig.json']) if (project === undefined || !config(at(folder, project))) return false;
      } else return false;
    }
    return true;
  };
  for (const path of ['package.json', 'package-lock.json', 'npm-shrinkwrap.json', '.npmrc']) written(path, false);
  if (held.has('.npmrc') && /^\s*(?:node-options|script-shell)\s*=/m.test(textOf('.npmrc'))) return null;
  for (const folder of packages) {
    const { scripts = {} } = JSON.parse(textOf(`${folder}/package.json`));
    for (const name of ['prebuild', 'build', 'postbuild']) if (scripts[name] !== undefined && (typeof scripts[name] !== 'string' || !command(folder, scripts[name]))) return null;
    if (held.has(`${folder}/tsconfig.json`) && !config(`${folder}/tsconfig.json`)) return null;
    for (const path of [...held].filter((candidate) => candidate.startsWith(`${folder}/`) && /\.[cm]?[jt]sx?$/.test(candidate))) module(path, false, folder);
  }
  return anywhere ? null : { files, folders };
}

function buildScope(output, scope) {
  return (directory) => {
    for (const path of output.paths) if (!scope.some((folder) => path.startsWith(`packages/${folder}/`))) put(join(output.kept, path), directory, path);
    return build(directory, scope) && build(directory);
  };
}

/** The paths of a stack's frames outside the runtime and the installed packages, innermost first; a
 * path may hold spaces. Given the failure's message, the frames are the stack's last lines, each `at …`, after that
 * message, so a line of the message shaped like a frame is none (#1838); without it, every such line counts. */
function frames(stack, directory, message = null) {
  let text = String(stack);
  if (message !== null) {
    const after = message ? text.indexOf(message) : -1;
    const lines = (after < 0 ? text : text.slice(after + message.length)).trimEnd().split('\n');
    let first = lines.length;
    while (first > 0 && /^\s*at /.test(lines[first - 1])) first -= 1;
    text = lines.slice(first).join('\n');
  }
  return [...text.matchAll(/^\s*at (?:.*? \()?((?:file:\/\/)?\/.*?):\d+:\d+\)?\s*$/gm)]
    .map(([, location]) => relative(directory, location.startsWith('file:') ? fileURLToPath(location) : location))
    .filter((path) => !path.split('/').includes('node_modules'));
}

// The framework's own assertion failures: node:assert's, chai's under vitest's expect, a custom
// matcher's from expect.extend, one under .resolves or .rejects but not their TypeError for a value
// that isn't a promise, and a snapshot mismatch.
const asserted = (name = '', code = '', message = '', stack = '') => code === 'ERR_ASSERTION' || /AssertionError|JestExtendError/.test(name) || (name !== 'TypeError' && /__VITEST_(?:EXTEND_ASSERTION|RESOLVES|REJECTS)__/.test(stack)) || (name === 'Error' && /^Snapshot .* mismatched/.test(message));

// A failure is at its assertion when it is the framework's own assertion failure, thrown under the
// test paths, which a wrong program can't replace: not one the program under test raises itself.
// An assertion that caught an error, such as not.toThrow or doesNotReject, counts only when the
// caught error's stack runs through the code under test, a file of the checkout outside the test
// paths: a fix for a crash does, a call to a function the base lacks or an import of a module it
// lacks doesn't, and neither does a caught error the report gives only as text, as vitest's toThrow
// does (design: Failing on an assertion). The before lane and the mutation lane's judge both read this.
function atAssertion(directory, { name = 'Error', code, message = '', stack = '', thrown }) {
  const caught = thrown ?? (/ but got '.*'$| but '.*' was thrown$/.test(firstLine(message)) ? { stack: '' } : null);
  if (caught && !frames(caught.stack, directory).some((path) => !path.startsWith('..') && !underTestPaths(path))) return false;
  return asserted(name, code, message, stack) && underTestPaths(frames(stack, directory, message)[0] ?? '..');
}

function failure(directory, error) {
  const { name = 'Error', code, message = '' } = error;
  const cause = `${name}${code && !name.includes(code) ? ` [${code}]` : ''}: ${firstLine(message)}`.split(`${directory}/`).join('');
  const through = [...frames(error.stack ?? '', directory, message), ...frames(error.thrown?.stack ?? '', directory, error.thrown?.message ?? '')];
  return { atAssertion: atAssertion(directory, error), bySubtests: error.failureType === 'subtestsFailed', cause, through };
}

// A run that outlasts this is stopped, and its files count as not run, never as passed or failed.
const TIMEOUT = 20 * 60_000;
const ALONE_TEST_TIMEOUT = 10 * 60_000;
const timedOut = (result) => result.error?.code === 'ETIMEDOUT';
const SLOW_TIMEOUT = 60 * 60_000;
export const fileCap = (file, slow) => (slow.includes(file) ? SLOW_TIMEOUT : TIMEOUT);
const stopped = (files, cap = TIMEOUT) => new Map(files.map((file) => [file, `the run was stopped after ${cap / 60_000} minutes`]));

// Two tests of one full name report under one key: a failure of either stands, so a passing twin of
// a failing test can't hide it, and the key counts the reports that ran and those skipped, so a twin
// can't stand for one never run.
const quiet = (status) => status === 'skip' || status === 'todo';
const keep = (results, key, result) => {
  const old = results.get(key);
  const counts = { ran: (old?.ran ?? 0) + (quiet(result.status) ? 0 : 1), skips: (old?.skips ?? 0) + (quiet(result.status) ? 1 : 0) };
  if (!old || (result.status === 'fail' && old.status !== 'fail') || (quiet(old.status) && !quiet(result.status))) results.set(key, { ...result, ...counts });
  else Object.assign(old, counts);
};

const keeping = { count: 0, unkept: null };
export const unkeptReports = () => keeping.unkept;
function keepReports(side, reports) {
  const folder = process.env.DEEP_PROOF_REPORTS;
  if (!folder || keeping.unkept) return;
  const run = `${String(++keeping.count).padStart(3, '0')}-${side.replace(/[^\w.-]+/g, '-')}`;
  for (const report of reports.filter((path) => existsSync(path))) {
    const file = `${run}/${basename(report)}`;
    try {
      mkdirSync(join(folder, run), { recursive: true });
      copyFileSync(report, join(folder, file));
      const bytes = readFileSync(join(folder, file));
      console.log(`REPORT ${JSON.stringify({ side, file, sha256: createHash('sha256').update(bytes).digest('hex'), bytes: bytes.length })}`);
    } catch (error) {
      keeping.unkept = `the run's report files could not be kept in ${folder} (${error?.code ?? error?.message ?? error})`;
      return;
    }
  }
}

const RECORD = 'proof-record.json';
function keepRecord(record) {
  const folder = process.env.DEEP_PROOF_REPORTS;
  if (keeping.unkept) return;
  try {
    const bytes = Buffer.from(`${JSON.stringify(record, null, 2)}\n`);
    mkdirSync(folder, { recursive: true });
    writeFileSync(join(folder, `${RECORD}.part`), bytes);
    renameSync(join(folder, `${RECORD}.part`), join(folder, RECORD));
    if (record.finished) console.log(`RECORD ${JSON.stringify({ file: RECORD, sha256: createHash('sha256').update(bytes).digest('hex'), bytes: bytes.length })}`);
  } catch (error) {
    keeping.unkept = `the proof's record could not be kept in ${folder} (${error?.code ?? error?.message ?? error})`;
  }
}

function toolchain(root) {
  const version = (program) => {
    const result = spawnSync(program, ['--version'], { cwd: root, env: childEnv(), encoding: 'utf8' });
    return result.status === 0 ? firstLine(result.stdout) : null;
  };
  return { node: process.version, npm: version('npm'), cargo: version('cargo'), rustc: version('rustc'), platform: process.platform, arch: process.arch };
}

function readsOf(root, path, held, folders) {
  const files = new Set([path]), named = new Set();
  for (const file of files) {
    if (!/\.(?:rs|[cm]?[jt]sx?)$/.test(file)) continue;
    const source = show(root, null, file) ?? '';
    if (file.endsWith('.rs')) named.add(`${posix.dirname(file)}/`);
    for (const [, name] of source.matchAll(/\btests\/acceptance\/([^/\s'"`\\]+)/g)) named.add(`tests/acceptance/${name}/`);
    const written = [...source.matchAll(QUOTED)].map((match) => match.slice(1).find((part) => part !== undefined)).filter((text) => /^\.{1,2}\//.test(text)).map((text) => posix.normalize(posix.join(posix.dirname(file), text)).replace(/\/$/, ''));
    for (const to of [...relativeImports(file, source).filter(underTestPaths).map((to) => resolveModule(root, null, to)), ...written]) {
      if (held.has(to) && underTestPaths(to)) files.add(to);
      else if (folders.has(to)) named.add(`${to}/`);
    }
  }
  files.delete(path);
  return [...files, ...named].sort();
}

function earlierRecord(root, own) {
  const folder = process.env.DEEP_PROOF_EARLIER;
  let bytes, record;
  try {
    bytes = readFileSync(join(folder, RECORD));
    record = JSON.parse(bytes);
  } catch (error) {
    return { said: `before: the record in ${folder}: nothing is carried, it cannot be read (${error?.code ?? firstLine(error?.message)})` };
  }
  const named = `before: the record ${createHash('sha256').update(bytes).digest('hex')} of the tree ${record?.tree}`;
  const refused = (why) => ({ said: `${named}: nothing is carried, ${why}` });
  const strings = (list) => Array.isArray(list) && list.every((entry) => typeof entry === 'string');
  if (!/^[0-9a-f]{40,64}$/.test(record?.tree) || !Array.isArray(record.tests) || !record.tests.every((test) => typeof test?.test === 'string' && typeof test.file === 'string' && strings(test.reads))) return refused('it is not a record the before lane wrote');
  if (record.finished !== true) return refused('its proof did not finish');
  if (!own.tree) return refused("git can't write this change's tree");
  if (own.issue === null || record.issue !== own.issue) return refused(`it is of ${Number.isInteger(record.issue) ? `#${record.issue}` : 'no issue'}, not of ${own.issue === null ? 'an issue this change names' : `#${own.issue}`}`);
  if (record.base !== own.base) return refused(`its merge base is ${record.base}, not ${own.base}`);
  const tools = Object.keys({ ...record.toolchain, ...own.toolchain }).filter((tool) => record.toolchain?.[tool] !== own.toolchain[tool]);
  if (tools.length) return refused(`its toolchain differs in ${tools.join(', ')}`);
  if (spawnSync('git', ['cat-file', '-e', `${record.tree}^{tree}`], { cwd: root }).status !== 0) return refused('git holds no such tree');
  const differing = git(root, ['diff', '--name-only', '--no-renames', '-z', record.tree, own.tree]).split('\0').filter(Boolean);
  const outside = differing.filter((path) => !underTestPaths(path));
  if (outside.length) return refused(`${outside[0]}${outside.length > 1 ? ` and ${outside.length - 1} more` : ''} differ${outside.length > 1 ? '' : 's'} from this change's, outside the test paths`);
  return { record, differing, named };
}

function carriedLines(runs, { record, differing, named }) {
  for (const path of runs.files) {
    const lines = record.tests.filter((test) => test.file === path);
    const own = path.match(/^tests\/acceptance\/[^/]+/)?.[0];
    const reads = [...lines.flatMap((test) => test.reads), ...runs.reads.get(path)];
    const reached = (moved) => moved === path || (own && moved.startsWith(`${own}/`)) || reads.some((read) => read === moved || (read.endsWith('/') && moved.startsWith(read)));
    const told = (test) => `PASS before: ${test.test}: `;
    if (!lines.length || !lines.every((test) => test.state === 'PASS' && typeof test.line === 'string' && test.line.startsWith(told(test))) || differing.some(reached)) continue;
    runs.carriedFiles.add(path);
    for (const test of lines) {
      const how = test.line.slice(told(test).length);
      runs.carried.set(test.test, /^carried from the proof of the tree [0-9a-f]+: /.test(how) ? how : `carried from the proof of the tree ${record.tree}: ${how}`);
    }
  }
  return `${named}: carries the lines of ${runs.carriedFiles.size} test file${runs.carriedFiles.size === 1 ? '' : 's'}`;
}

function runNode(directory, files, env, side, cap = TIMEOUT) {
  const report = join(temporary('deep-proof-report-'), 'report.jsonl');
  const result = spawnIn(directory, process.execPath, ['--test', `--test-reporter=${REPORTER}`, `--test-reporter-destination=${report}`, ...files],
    { cwd: directory, env: childEnv(env), encoding: 'utf8', maxBuffer: 1 << 28, timeout: cap });
  keepReports(side, [report]);
  const results = new Map(), fileErrors = new Map(), stacks = new Map(), stderr = new Map(), suites = new Map();
  if (timedOut(result)) return { results, fileErrors, unrunnable: stopped(files, cap) };
  if (!existsSync(report)) return { results, fileErrors, unrunnable: new Map(files.map((file) => [file, `node --test did not run: ${firstLine(result.stderr ?? result.error?.message)}`])) };
  for (const event of readFileSync(report, 'utf8').split('\n').filter(Boolean).map((line) => JSON.parse(line))) {
    const file = event.file && (isAbsolute(event.file) ? relative(directory, event.file) : event.file);
    if (['begin', 'queue', 'complete'].includes(event.type)) continue;
    if (event.type === 'stderr') stderr.set(file, (stderr.get(file) ?? '') + event.message);
    else if (event.type === 'start') stacks.set(file, [...(stacks.get(file) ?? []).slice(0, event.nesting), event.name]);
    else if (event.nesting === 0 && files.includes(event.name)) {
      // The runner's own entry for a file that failed outside every test, such as on its imports.
      if (event.type === 'fail') fileErrors.set(file, firstLine((stderr.get(file) ?? '').split('\n').find((line) => /^\w*Error\b.*:/.test(line)) ?? event.error?.message));
    } else if (event.suite) {
      if (event.type === 'fail') suites.set(file, suites.get(file) ?? `suite ${event.name}: ${firstLine(event.error?.cause?.message ?? event.error?.message)}`);
    } else {
      const name = [...(stacks.get(file) ?? []).slice(0, event.nesting), event.name].join(' › ');
      keep(results, named(file, name), { path: file, name, status: event.skip ? 'skip' : event.todo ? 'todo' : event.type, failure: event.type === 'fail' ? failure(directory, event.error ?? {}) : null });
    }
  }
  for (const [file, cause] of suites) if (!fileErrors.has(file) && ![...results.values()].some((test) => test.path === file && test.status === 'fail')) fileErrors.set(file, cause);
  for (const [file, text] of stderr) if (fileErrors.has(file)) fileErrors.set(file, (firstLine(text.split('\n').find((line) => /^\w*Error\b.*:/.test(line)) ?? fileErrors.get(file))).split(`${directory}/`).join(''));
  return { results, fileErrors, unrunnable: new Map() };
}

function runVitest(directory, files, env, testTimeout, side, cap = TIMEOUT) {
  const results = new Map(), fileErrors = new Map();
  const vitest = join(directory, 'node_modules/vitest/vitest.mjs');
  if (!existsSync(vitest)) return { results, fileErrors, unrunnable: new Map(files.map((file) => [file, 'vitest is not installed in the checkout'])) };
  const reports = temporary('deep-proof-report-'), report = join(reports, 'report.json'), errors = join(reports, 'errors.jsonl');
  // vitest's JSON report for what ran, and ours for how each failure failed. Files run one at a time: an acceptance
  // file starts its own hub, and hubs side by side lease the same ports, so one file's stack answers for another's.
  const result = spawnIn(directory, process.execPath, [vitest, 'run', '--no-file-parallelism', ...(testTimeout ? [`--testTimeout=${testTimeout}`] : []), '--reporter=json', `--outputFile.json=${report}`, `--reporter=${VITEST_REPORTER}`, ...files], { cwd: directory, env: { ...childEnv(env), DEEP_PROOF_VITEST_REPORT: errors }, encoding: 'utf8', maxBuffer: 1 << 28, timeout: cap });
  keepReports(side, [report, errors]);
  if (timedOut(result)) return { results, fileErrors, unrunnable: stopped(files, cap) };
  if (!existsSync(report)) return { results, fileErrors, unrunnable: new Map(files.map((file) => [file, `vitest wrote no report: ${firstLine(result.stderr)}`])) };
  const failures = new Map();
  let unhandled = null;
  for (const line of existsSync(errors) ? readFileSync(errors, 'utf8').split('\n').filter(Boolean) : []) {
    const event = JSON.parse(line);
    if (event.type === 'fail') failures.set(named(relative(directory, event.file), event.name), event.error);
    if (event.type === 'unhandled') unhandled ??= event.message;
  }
  for (const file of JSON.parse(readFileSync(report, 'utf8')).testResults ?? []) {
    const path = relative(directory, file.name);
    // A file failed with none of its tests failing failed outside them, as in a hook or on its imports.
    if (file.status === 'failed' && !file.assertionResults?.some(({ status }) => status === 'failed')) fileErrors.set(path, (firstLine(file.message) || 'failed in a hook').split(`${directory}/`).join(''));
    for (const test of file.assertionResults ?? []) {
      const name = [...test.ancestorTitles, test.title].join(' › ');
      const message = test.failureMessages?.[0] ?? '';
      const [, errorName = 'Error', text = message] = firstLine(message).match(/^(\w*Error)\b[^:]*: ?(.*)$/) ?? [];
      const status = { passed: 'pass', failed: 'fail', todo: 'todo' }[test.status] ?? 'skip';
      keep(results, named(path, name), { path, name, status, failure: status === 'fail' ? failure(directory, failures.get(named(path, name)) ?? { name: errorName, message: text, stack: message }) : null });
    }
  }
  // vitest can't say which file an uncaught error came from, so none of the run's files passes.
  if (unhandled) for (const file of files) if (!fileErrors.has(file)) fileErrors.set(file, `an error no test caught: ${firstLine(unhandled)}`);
  return { results, fileErrors, unrunnable: new Map() };
}

function runCargo(directory, file, env) {
  const results = new Map(), fileErrors = new Map();
  const unrunnable = (cause) => ({ results, fileErrors, unrunnable: new Map([[file, cause]]) });
  let target;
  try {
    target = crates(directory).flatMap((crate) => crate.targets.map(({ key, rerun }) => ({ rerun, path: posix.normalize(posix.join(crate.dir, key.slice(key.indexOf(' ') + 1))) }))).find(({ path, rerun }) => path === file && rerun.includes(' --test '));
  } catch (error) {
    return unrunnable(error.message);
  }
  if (!target) return unrunnable('no [[test]] target of a crate names it');
  const cargo = (more, grant, timeout) => {
    const environment = { ...childEnv(env), CARGO_TERM_COLOR: 'never', ...(grant && { DEEP_THROTTLE: grant.token }) };
    for (const key of ['CARGO_TARGET_DIR', 'CARGO_BUILD_TARGET_DIR']) delete environment[key];
    return spawnIn(directory, 'cargo', ['test', '--locked', ...target.rerun.split(' '), ...more], { cwd: directory, env: environment, encoding: 'utf8', maxBuffer: 1 << 28, timeout });
  };
  const stall = Number(process.env.DEEP_TEST_GRANT_STALL ?? '720');
  const grant = acquire('build', { stall });
  if (!grant) return unrunnable(`INCONCLUSIVE no grant: no build grant changed hands within ${stall} min for its cargo build`);
  let built;
  try {
    built = cargo(['--no-run'], grant, 0);
  } finally {
    release(grant);
  }
  if (built.status !== 0) {
    fileErrors.set(file, `cargo cannot build it: ${firstLine(String(built.stderr ?? built.error?.message).split('\n').find((line) => /^error/.test(line)) ?? `exited ${built.status}`)}`);
    return { results, fileErrors, unrunnable: new Map() };
  }
  const ran = cargo(['--no-fail-fast'], null, TIMEOUT);
  if (timedOut(ran)) return { results, fileErrors, unrunnable: stopped([file]) };
  const lines = String(ran.stdout).split('\n'), panics = new Map();
  for (const [index, line] of lines.entries()) {
    const panic = line.match(/^thread '(.+?)'(?: \(\d+\))? panicked at (.+):(\d+):(\d+):$/);
    if (panic) panics.set(panic[1], { at: posix.normalize(isAbsolute(panic[2]) ? relative(directory, panic[2]) : panic[2]), line: Number(panic[3]), column: Number(panic[4]), message: lines[index + 1] ?? '' });
  }
  for (const line of lines) {
    const [, test, , said] = line.match(/^test (\S+)( - should panic)? \.\.\. (ok|FAILED|ignored)\b/) ?? [];
    if (!test) continue;
    const name = test.split('::').at(-1), panic = panics.get(test);
    let asserts = false;
    if (said === 'FAILED' && panic && underTestPaths(panic.at)) {
      try {
        asserts = /^(?:debug_)?assert(?:_eq|_ne)?!/.test(readFileSync(join(directory, panic.at), 'utf8').split('\n')[panic.line - 1]?.slice(panic.column - 1) ?? '');
      } catch {
        asserts = false;
      }
    }
    const failure = said === 'FAILED' ? { atAssertion: asserts, bySubtests: false, cause: panic ? `panicked at ${panic.at}:${panic.line}: ${firstLine(panic.message)}` : 'failed with no panic of its own thread', through: panic ? [panic.at] : [] } : null;
    keep(results, named(file, name), { path: file, name, status: { ok: 'pass', FAILED: 'fail', ignored: 'skip' }[said], failure });
  }
  if (ran.status !== 0 && ![...results.values()].some(({ status }) => status === 'fail')) fileErrors.set(file, `cargo test failed outside its tests: ${firstLine(String(ran.stderr).split('\n').find((line) => /^error/.test(line)) ?? `exited ${ran.status}`)}`);
  return { results, fileErrors, unrunnable: new Map() };
}

/**
 * Runs test files in `directory`: .mjs and .js with node --test, .ts with the checkout's vitest.
 * fileErrors holds files that failed outside every test, unrunnable those whose runner couldn't run.
 */
function runTests(directory, files, { env = {}, timed = [], alone = [], slow = [], side } = {}) {
  let bin, target, hub;
  try {
    // A bay can be replaced by a twin later in this proof: every use snapshots its own build outside the bay. A test
    // that can start the copy's hub gets this side's hub binaries in the copy's target/, where that hub looks (#2817).
    let names;
    ({ bin: names, target, hub } = selectBinaries(directory, files.filter((file) => !isRustTestFile(file))));
    bin = buildBinaries(directory, join(temporary('deep-proof-binaries-'), 'bin'), [...new Set([...names, ...target])], (command, args, options) => spawnIn(directory, command, args, options), { timeout: 0 });
    env = { ...env, DEEP_BIN_DIR: bin };
  } catch (error) {
    return { results: new Map(), fileErrors: new Map(), unrunnable: new Map(files.map((file) => [file, error.message])) };
  }
  // A runner given no file runs every test it finds, so each starts only with files of its own. Each file runs
  // alone under its own TIMEOUT, so a file stopped at the cap, or whose run wrote no report, blocks only itself (#2813).
  // Tests that name neither the hub's nor the CLI's package run first, with no hub binary in the copy; then the hub's
  // tests, with them (#2817).
  const run = (some) => [some.filter((file) => !hub.includes(file)), some.filter((file) => hub.includes(file))].flatMap((own, withHub) => {
    if (!own.length) return [];
    try {
      placeHubBinaries(directory, bin, withHub ? target : []);
    } catch (error) {
      return [{ results: new Map(), fileErrors: new Map(), unrunnable: new Map(own.map((file) => [file, `BLOCKED test binaries: ${error.message}`])) }];
    }
    return own.map((file) => (isRustTestFile(file) ? runCargo(directory, file, env) : file.endsWith('.ts') ? runVitest(directory, [file], env, listed(alone, file) ? ALONE_TEST_TIMEOUT : undefined, side, fileCap(file, slow)) : runNode(directory, [file], env, side, fileCap(file, slow))));
  });
  const parts = run(files.filter((file) => !timed.includes(file)));
  // The timed set spawns only once it holds timed, so a wait for the grant never eats into its runner's TIMEOUT.
  const timedFiles = files.filter((file) => timed.includes(file));
  if (timedFiles.length) {
    const grant = acquire('timed', { wait: 15 });
    if (!grant) parts.push({ results: new Map(), fileErrors: new Map(), unrunnable: new Map(timedFiles.map((file) => [file, 'INCONCLUSIVE no grant: no timed grant came within 15 minutes'])) });
    else {
      const previous = process.env.DEEP_THROTTLE;
      process.env.DEEP_THROTTLE = grant.token;
      try {
        parts.push(...run(timedFiles));
      } finally {
        if (previous === undefined) delete process.env.DEEP_THROTTLE;
        else process.env.DEEP_THROTTLE = previous;
        release(grant);
      }
    }
  }
  const merged = (key) => new Map(parts.flatMap((part) => [...part[key]]));
  return { results: merged('results'), fileErrors: merged('fileErrors'), unrunnable: merged('unrunnable') };
}

/**
 * The timed, by-hand and alone lists the checkout's lanes.mjs exports (files, or folders ending in /). A timed file runs
 * only under a timed grant; a by-hand file never runs here; an alone vitest file's tests each get ALONE_TEST_TIMEOUT. A checkout with no lanes.mjs has no
 * lists; when they can't be read this returns null: every file is then timed, so none runs ungranted, and none is
 * by hand, so none goes unrun.
 */
export function laneLists(root) {
  if (!existsSync(join(root, 'scripts/lanes.mjs'))) return { timed: [], byHand: [], alone: [], slow: [] };
  const code = `const { timed = [], byHand = [], alone = [], fromLaneFiles = {} } = await import(${JSON.stringify(pathToFileURL(join(root, 'scripts/lanes.mjs')).href)}); console.log(JSON.stringify({ timed, byHand, alone, slow: fromLaneFiles.slow ?? [] }));`;
  const result = spawnSync(process.execPath, ['--input-type=module', '-e', code], { cwd: root, env: childEnv(), encoding: 'utf8' });
  try {
    const lists = JSON.parse(result.stdout.trim().split('\n').at(-1));
    const shaped = (list) => Array.isArray(list) && list.every((entry) => typeof entry === 'string');
    return shaped(lists.timed) && shaped(lists.byHand) && shaped(lists.alone) && shaped(lists.slow) ? lists : null;
  } catch {
    return null;
  }
}

const failedAtAssertion = (result) => result?.status === 'fail' && result.failure.atAssertion;

const DATA = /(?:^|\/)(?:__snapshots__|__fixtures__|fixtures|goldens?|testdata)\//i;

// The twins file of a test's acceptance folder: criterion tags, each to the names of its twins.
function twinsOf(root, path) {
  const [folder] = path.match(/^tests\/acceptance\/[^/]+/) ?? [];
  const file = folder && join(root, folder, 'twins.json');
  if (!file || !existsSync(file)) return { folder, twins: {} };
  let twins;
  try {
    twins = JSON.parse(readFileSync(file, 'utf8'));
  } catch (error) {
    return { folder, twins: {}, error: `${folder}/twins.json is not JSON: ${firstLine(error.message)}` };
  }
  const shaped = twins && typeof twins === 'object' && !Array.isArray(twins) && Object.values(twins).every((names) => Array.isArray(names) && names.every((name) => typeof name === 'string' && /^[\w.-]+$/.test(name) && name !== '..' && name !== '.'));
  return shaped ? { folder, twins } : { folder, twins: {}, error: `${folder}/twins.json must map each criterion tag to a list of twin folder names` };
}

/** The first key a JSON text names twice in one object, or null; the text parses. */
function duplicateKey(text) {
  const objects = [];
  let key = null;
  for (const [token] of text.matchAll(/"(?:[^"\\]|\\.)*"|[{}[\]:,]/g)) {
    if (token === '{' || token === '[') objects.push(token === '{' ? new Set() : null);
    else if (token === '}' || token === ']') objects.pop();
    else if (token === ':' && key !== null && objects.at(-1)) {
      if (objects.at(-1).has(key)) return key;
      objects.at(-1).add(key);
    }
    key = token.startsWith('"') ? JSON.parse(token) : null;
  }
  return null;
}

/**
 * What a twin lays over the change (#1832), path to source: each file of its folder whole, and for each file its
 * lines.json names, the change's file with each edit's `find` lines, matched at exactly one place, replaced by its
 * `wrong` lines. `paths` are the paths it names; `stale` is why its lines don't apply, when they don't: then nothing of
 * it is laid, as laid in part it could fail a test where its wrong program never ran.
 */
function twinOverlay(root, folder, own, all) {
  const file = `${folder}/lines.json`;
  const overlay = new Map(own.filter((path) => path !== file).map((path) => [path.slice(folder.length + 1), join(root, path)]));
  const paths = [...overlay.keys()], whole = paths.length;
  if (!own.includes(file)) return { overlay, paths };
  if (lstatSync(join(root, file)).isSymbolicLink()) return { overlay, paths, stale: `${file} is a link, not the twin's own file` };
  let edits, text;
  try {
    text = readFileSync(join(root, file), 'utf8');
    edits = JSON.parse(text);
  } catch (error) {
    return { overlay, paths, stale: `${file} is not JSON: ${firstLine(error.message)}` };
  }
  // JSON.parse keeps the last of two equal keys, which would lay a twin in part.
  const twice = duplicateKey(text);
  if (twice !== null) return { overlay, paths, stale: `${file} names the key ${twice} twice in one object` };
  const lines = (list, least) => Array.isArray(list) && list.length >= least && list.every((line) => typeof line === 'string' && !/[\r\n]/.test(line));
  const shaped = edits && typeof edits === 'object' && !Array.isArray(edits) && Object.keys(edits).length && Object.entries(edits).every(([path, list]) => /^[^/]/.test(path) && !path.split('/').some((part) => ['', '.', '..'].includes(part))
    && Array.isArray(list) && list.length && list.every((edit) => edit && typeof edit === 'object' && Object.keys(edit).sort().join() === 'find,wrong' && lines(edit.find, 1) && lines(edit.wrong, 0)));
  if (!shaped) return { overlay, paths, stale: `${file} must map each repo path to a list of edits, each { find: [lines], wrong: [lines] }` };
  paths.push(...Object.keys(edits));
  const written = temporary('deep-proof-twin-');
  for (const [path, list] of Object.entries(edits)) {
    // Folded as a disk that ignores case folds it, so a whole file and an edit never land on one file.
    if (paths.slice(0, whole).some((held) => held.toLowerCase() === path.toLowerCase())) return { overlay, paths, stale: `${path} is both held whole and edited by its lines.json` };
    if (!all.includes(path) || lstatSync(join(root, path)).isSymbolicLink()) return { overlay, paths, stale: `${path}, which its lines.json edits, is no file of the change` };
    const bytes = readFileSync(join(root, path));
    const text = bytes.toString('utf8');
    if (!Buffer.from(text, 'utf8').equals(bytes)) return { overlay, paths, stale: `${path}, which its lines.json edits, is not UTF-8 text` };
    const eol = text.includes('\r\n') && !/(^|[^\r])\n/.test(text) ? '\r\n' : '\n';
    const held = text.split(eol);
    const count = held.length - (text.endsWith(eol) ? 1 : 0);
    const places = list.map(({ find }) => [...Array(Math.max(0, count - find.length + 1)).keys()].filter((at) => find.every((line, index) => held[at + index] === line)));
    const missed = places.findIndex((found) => found.length !== 1);
    if (missed >= 0) return { overlay, paths, stale: `${path}: the lines of its edit ${missed + 1} match ${places[missed].length ? `at ${places[missed].length} places (lines ${places[missed].map((at) => at + 1).join(', ')})` : 'nowhere'}` };
    const placed = list.map(({ find, wrong }, index) => ({ at: places[index][0], find, wrong })).sort((a, b) => a.at - b.at);
    const overlap = placed.findIndex((edit, index) => index && edit.at < placed[index - 1].at + placed[index - 1].find.length);
    if (overlap > 0) return { overlay, paths, stale: `${path}: two of its edits overlap at line ${placed[overlap].at + 1}` };
    for (const { at, find, wrong } of placed.reverse()) held.splice(at, find.length, ...wrong);
    const target = join(written, path);
    mkdirSync(dirname(target), { recursive: true });
    writeFileSync(target, held.join(eol));
    chmodSync(target, lstatSync(join(root, path)).mode & 0o777);
    overlay.set(path, target);
  }
  return { overlay, paths };
}

/**
 * Every run the before, trace and mutation lanes read: the tagged tests (those of the change's issue,
 * and with no issue those in files the change touches), on the change, on the merge base, and on the
 * twins of each criterion while a test that names them is proven by neither the merge base nor an earlier twin.
 */
export function prepareRuns({ root, change, issue }, { coverage = false } = {}) {
  const touched = new Set(change.whole.map(({ path }) => path));
  const counts = (tag, path) => (issue?.number ? tag.startsWith(`#${issue.number}.`) : touched.has(path));
  const testFiles = listFiles(root).filter((path) => isTestFile(path) || isRustTestFile(path));
  const reaches = issue?.number ? reachesText(root, null, `#${issue.number}.`) : null;
  const read = testFiles.filter((path) => (!reaches ? touched.has(path) : isRustTestFile(path) ? path.match(/^tests\/acceptance\/(\d+)/)[1] === String(issue.number) : reaches(path)));
  const tagged = read.filter((path) => (isRustTestFile(path) ? rustTags(path, show(root, null, path) ?? '') : tagsWithImports(root, null, path)).some((tag) => counts(tag, path)));
  // A person runs each file the by-hand list names, never a lane (#3310); a first draft that a blind redraft replaced
  // is one. It runs nowhere here, so its tests prove nothing, and a criterion only it tags stays open in trace.
  const lists = tagged.length ? laneLists(root) : null;
  const byHand = lists ? tagged.filter((path) => listed(lists.byHand, path)) : [];
  const files = tagged.filter((path) => !byHand.includes(path));
  const empty = () => ({ results: new Map(), fileErrors: new Map(), unrunnable: new Map() });
  // Its tags still go to trace, which fails one that names no criterion of the issue, as it does for a file that runs.
  const byHandTags = new Map(byHand.map((path) => [path, tagsOf(path, show(root, null, path) ?? '').filter((tag) => counts(tag, path))]));
  const runs = { listed: testFiles.length, read: read.length, files, byHand, byHandTags, tests: [], twins: new Map(), head: empty(), base: empty(), carried: new Map(), carriedFiles: new Set() };
  if (process.env.DEEP_PROOF_REPORTS || process.env.DEEP_PROOF_EARLIER) {
    const held = listFiles(root);
    const folders = new Set(held.filter(underTestPaths).flatMap((path) => path.split('/').slice(1).map((_, at) => path.split('/').slice(0, at + 1).join('/'))));
    runs.reads = new Map(files.map((path) => [path, readsOf(root, path, new Set(held), folders)]));
    runs.record = { issue: issue?.number ? Number(issue.number) : null, finished: false, tree: exactTree(root), base: change.base, toolchain: toolchain(root), tests: [] };
    if (process.env.DEEP_PROOF_REPORTS && !runs.record.tree) keeping.unkept ??= "the proof's record could not be kept: git can't write this change's tree";
    else if (process.env.DEEP_PROOF_REPORTS) keepRecord(runs.record);
    if (process.env.DEEP_PROOF_EARLIER) {
      const earlier = earlierRecord(root, runs.record);
      runs.earlier = earlier.said ?? carriedLines(runs, earlier);
    }
  }
  if (!files.length) return runs;
  const timed = runs.timed = lists ? files.filter((file) => listed(lists.timed, file)) : files;
  const alone = lists?.alone ?? [], slow = lists?.slow ?? [];
  runs.coverage = coverage ? temporary('deep-proof-coverage-') : null;
  // The merge base, with the change's test code: every file under the test paths (tests, helpers
  // wherever they are and however they're imported, fixtures, goldens, twins and setup files), never
  // code beside a colocated test, so a hollow helper the change brings in runs on both. The runner
  // config stays the merge base's, as the guard keeps it once main holds the lanes. It runs before
  // any of the change's code, as its build, can reach it.
  // A fixture project's committed packages are its own too, as a test that runs it reads them.
  const overlay = new Map(listFiles(root).filter((path) => underTestPaths(path) || underTestPaths(`${path.split('/node_modules/')[0]}/package.json`)).map((path) => [path, join(root, path)]));
  const whole = files.filter((path) => !runs.carriedFiles.has(path));
  const { directory: base, blocked } = whole.length ? baseCheckout(root, change, 'before', overlay) : {};
  if (blocked) runs.base.blocked = blocked;
  else if (whole.length) {
    lay(base, overlay);
    runs.base = runTests(base, whole, { timed, alone, slow, side: 'base' });
  }

  // The change runs in a copy prepared as the merge base's checkout is, so a test can't pass on the
  // change and fail on the base by telling the two places apart.
  const head = changeCopy(root, change, 'before');
  const output = !head.blocked && workspaces(head.directory) && whole.some((path) => Object.keys(twinsOf(root, path).twins).length) ? keepOutput(root, head.directory) : null;
  runs.directory = head.directory;
  runs.modules = head.modules;
  runs.bay = Boolean(pair);
  runs.head = head.blocked ? { ...empty(), unrunnable: new Map(files.map((file) => [file, head.blocked])) } : runTests(runs.directory, files, { side: 'change', env: runs.coverage ? { NODE_V8_COVERAGE: runs.coverage } : {}, timed, alone, slow });
  // A test the change adds or edits: its file is new, or a line the change adds or removes is in it.
  const edited = new Map(change.whole.map((file) => [file.path, file.status === 'A' ? true : [...addedLines(file), ...file.hunks.filter(({ added }) => !added.length).map(({ newStart }) => newStart)]]));
  const testsIn = (path, text) => (isRustTestFile(path) ? rustTests(text) : spans(text));
  const sourceSpans = new Map(files.map((path) => [path, testsIn(path, show(root, null, path) ?? '')]));
  const changed = ({ path, name }) => {
    const lines = edited.get(path);
    const span = sourceSpans.get(path).find((candidate) => candidate.name === name);
    return lines === true || Boolean(lines && (!span || lines.some((line) => span.start <= line && line <= span.end)));
  };
  // A test the change could have skipped as it runs, where its merge base run can't show it: one it
  // edits, or one whose file, or a file under the test paths that file imports, the change edits
  // outside every test, such as where a hook is added. Adding a test beside it is no such edit.
  const bare = (rev, file) => {
    const text = show(root, rev, file) ?? '';
    return outsideTests(text, testsIn(file, text).filter(({ leaf }) => leaf)).replace(/\s+/g, '');
  };
  const reached = new Map(files.map((path) => [path, [...testImports(root, null, path).keys()].some((file) => touched.has(file) && bare(change.base, file) !== bare(null, file))]));
  const declaredSkipped = ({ path, name }) => sourceSpans.get(path).some((span) => span.leaf && span.skipped && span.name === name);
  const retired = new Map((knownFailures(root).skips ?? []).filter(({ redraft }) => redraft).map(({ id, redraft }) => [id, redraft]));
  const reportedTests = [...runs.head.results.entries()].map(([key, result]) => {
    const isChanged = changed(result);
    return { key, ...result, changed: isChanged, declaredSkipped: declaredSkipped(result), reached: isChanged || reached.get(result.path), tags: tagsOf(result.path, result.name).filter((tag) => counts(tag, result.path)) };
  }).filter(({ tags }) => tags.length);
  runs.retired = reportedTests.filter(({ key }) => retired.has(key)).map(({ key, tags }) => ({ key, tags, redraft: retired.get(key) }));
  runs.tests = reportedTests.filter(({ key }) => !retired.has(key));
  // A tagged test the source declares and doesn't skip must show in the runner's report: one the
  // runner never reached is no test that passed. A helper's test may run under a suite around its
  // call, so a reported name ending in the declared one counts; a test that skips itself as it runs
  // is reported, and the trace lane counts it as no test.
  // Each unskipped test the source declares of a name that registers whenever its file runs needs a
  // report that ran of its own, and the ones declared under a condition, such as the branches of an
  // if, need one between them. A skip or todo report stands for a test declared skipped first.
  // A report under suites around a helper's call stands for its test, never one under another test.
  const underTest = (path, key, name) => {
    const around = key.slice(path.length + 3, key.length - name.length - 3).split(' › ');
    return around.some((_, index) => runs.head.results.has(named(path, around.slice(0, index + 1).join(' › '))));
  };
  const reported = (path, name) => [...runs.head.results].filter(([key]) => key === named(path, name) || (key.startsWith(`${path} › `) && key.endsWith(` › ${name}`) && !underTest(path, key, name)))
    .reduce((sum, [, result]) => ({ ran: sum.ran + (result.ran ?? 1), skips: sum.skips + (result.skips ?? 0) }), { ran: 0, skips: 0 });
  const runnable = files.filter((path) => !runs.head.fileErrors.has(path) && !runs.head.unrunnable.has(path));
  runs.unrun = runnable.flatMap((path) => {
    const declared = sourceSpans.get(path).filter(({ name, kind, leaf }) => name !== null && kind !== 'describe' && leaf && tagsOf(path, name).some((tag) => counts(tag, path)));
    return [...new Set(declared.filter(({ skipped }) => !skipped).map(({ name }) => name))].filter((name) => {
      const of = declared.filter((test) => test.name === name), live = of.filter(({ skipped }) => !skipped);
      const needed = live.filter(({ runs: always }) => always).length + (live.some(({ runs: always }) => !always) ? 1 : 0);
      const { ran, skips } = reported(path, name);
      return ran + Math.max(0, skips - of.filter(({ skipped }) => skipped).length) < needed;
    }).map((name) => named(path, name));
  });
  // vitest runs only the .only tests of a file that has one, so the file's other tagged tests don't run.
  runs.only = runnable.filter((path) => path.endsWith('.ts') && sourceSpans.get(path).some(({ only }) => only)
    && sourceSpans.get(path).some(({ name, leaf, only, skipped }) => leaf && !only && !skipped && (name === null ? tagsWithImports(root, null, path) : tagsIn(name)).some((tag) => counts(tag, path))));

  // The twins each unproven test's criteria name, in the order twins.json lists them, one checkout per twin built (#6460).
  const needs = new Map(), order = new Map();
  for (const test of runs.tests) {
    const { folder, twins, error } = twinsOf(root, test.path);
    test.twinsError = error;
    test.twins = test.tags.flatMap((tag) => (twins[tag] ?? []).map((twin) => ({ tag, twin, key: `${folder}/twins/${twin}` })));
    if (failedAtAssertion(runs.base.results.get(test.key)) || runs.carriedFiles.has(test.path)) continue;
    order.set(folder, Object.values(twins).flat());
    for (const { key } of test.twins) needs.set(key, [...(needs.get(key) ?? []), test]);
  }
  const all = listFiles(root);
  const fold = (path) => {
    try {
      return relative(root, realpathSync(join(root, path))).toLowerCase();
    } catch {
      return path.toLowerCase();
    }
  };
  const configured = needs.size ? new Set([...namedByConfig(root, null, all)].map(fold)) : new Set();
  const applying = [];
  for (const folder of new Set([...order].flatMap(([suite, names]) => names.map((name) => `${suite}/twins/${name}`)))) {
    if (!needs.has(folder)) continue;
    const twinFiles = [...new Set(needs.get(folder).map(({ path }) => path))];
    const own = all.filter((path) => path.startsWith(`${folder}/`));
    // A twin is a wrong program: it replaces code under test, never a test's own files, or a test that asserts nothing
    // could fail on a twin that rewrites what it compares; code its tests run but don't import is code under test, and a failure through it is none (#3689).
    // Nor installed packages, whose frames a failure's origin passes over.
    const { overlay, paths, stale } = twinOverlay(root, folder, own, all);
    const reach = twinFiles.flatMap((file) => [...testImports(root, null, file)]);
    const imported = new Set(reach.map(([path]) => fold(path)));
    const unresolved = reach.flatMap(([path, source]) => relativeImports(path, source).filter(underTestPaths)).filter((file) => show(root, null, resolveModule(root, null, file)) === null);
    const plantable = (path) => testPattern.test(path) && !path.split('/').includes('node_modules') && !DATA.test(path) && !DATA.test(fold(path)) && !isTestFile(path) && !isTestFile(fold(path)) && !RUNNER_CONFIG.test(path) && !configured.has(fold(path))
      && !fold(path).startsWith('tests/acceptance/') && /\.(?:rs|[cm]?js|tsx?|[cm]ts)$/.test(path) && !imported.has(fold(path));
    const run = (path) => !unresolved.length && plantable(path);
    const tests = paths.filter((path) => (underTestPaths(path) && !run(path)) || path.split('/').includes('node_modules'));
    if (!own.length || tests.length) {
      const why = unresolved.length && tests.some(plantable) ? `; its tests import ${[...new Set(unresolved)].join(', ')}, which don't resolve` : '';
      runs.twins.set(folder, { refused: own.length ? `replaces files under the test paths or node_modules (${tests.join(', ')})${why}` : 'has no files', ...empty() });
      continue;
    }
    const planted = new Set(paths.filter(underTestPaths).map(fold));
    if (stale) {
      runs.twins.set(folder, { stale, ...empty() });
      continue;
    }
    applying.push({ folder, twinFiles, overlay, planted });
  }
  runs.unbuilt = [];
  let spoiled = false;
  for (const { folder, twinFiles, overlay, planted } of applying) {
    if (needs.get(folder).every((test) => wrongProgram(runs, test))) {
      runs.unbuilt.push(folder);
      continue;
    }
    // In the change bay, the twin is a use of its own, laid before the build as in a temporary copy.
    let directory, failed, refused;
    const scope = output && !spoiled && twinScope(root, [...overlay.keys()]);
    const builds = scope ? buildScope(output, scope) : build;
    let stamped = !(runs.bay && output) || spoiled;
    const run = stamped ? builds : (bay) => {
      stamped = true;
      const kept = keptStamp(bay);
      const blocked = builds(bay);
      spoiled = kept === null || keptStamp(bay) !== kept;
      return blocked;
    };
    if (runs.bay) ({ directory, blocked: failed, refused } = inBay(root, 'change', `twin ${folder}`, overlay, true, run));
    else {
      directory = copyChange(root, 'deep-proof-checkout-', runs.modules);
      try {
        lay(directory, overlay);
      } catch (error) {
        refused = `cannot be laid over the change: ${firstLine(error.message)}`;
      }
      if (!refused) {
        failed = prepare(root, change, directory, run);
        undoBuild(root, directory, [], runs.modules);
        lay(directory, overlay);
      }
    }
    spoiled ||= !stamped;
    if (refused) {
      runs.twins.set(folder, { refused, ...empty() });
      continue;
    }
    const ran = failed ? { ...empty(), unrunnable: new Map(twinFiles.map((file) => [file, failed])) } : runTests(directory, twinFiles, { timed, alone, slow, side: `twin:${basename(folder)}` });
    for (const result of ran.results.values()) if (result.failure?.through.some((path) => planted.has(fold(path)))) result.failure.atAssertion = false;
    runs.twins.set(folder, ran);
  }
  return runs;
}

/** The twins of a test laid for it whose lines didn't apply (#1832); none for a test that failed on the merge base at its assertion, which needs none. */
const staleOf = (runs, test) => (failedAtAssertion(runs.base.results.get(test.key)) ? [] : (test.twins ?? []).filter(({ key }) => runs.twins.get(key)?.stale));

/** How a test failed on a wrong program without a mutant, or null. */
function wrongProgram(runs, test) {
  if (runs.carried?.has(test.key)) return runs.carried.get(test.key);
  if (failedAtAssertion(runs.base.results.get(test.key))) return 'failed on the merge base at its assertion';
  if (staleOf(runs, test).length) return null;
  const twin = (test.twins ?? []).find(({ key }) => failedAtAssertion(runs.twins.get(key)?.results.get(test.key)));
  if (twin) return `failed on ${twin.twin} at its assertion`;
  // A parent test fails where its subtests do, as their failure, never at an assertion of its own. It is proven when it
  // failed only by its subtests on the merge base or a twin, and each of its subtests is proven (#1838).
  const subtests = runs.tests.filter(({ path, key }) => path === test.path && key.startsWith(`${test.key} › `) && !key.slice(test.key.length + 3).includes(' › '));
  const bySubtests = (result) => result?.status === 'fail' && result.failure.bySubtests;
  const failed = bySubtests(runs.base.results.get(test.key)) || (test.twins ?? []).some(({ key }) => bySubtests(runs.twins.get(key)?.results.get(test.key)));
  return failed && subtests.length && subtests.every((subtest) => subtest.status === 'pass' && wrongProgram(runs, subtest)) ? `each of its ${subtests.length} subtests is proven` : null;
}

/** The before lane's lines; returns the tests that failed on a wrong program. */
export function before(runs, kills, sayAny, print) {
  const proven = new Set(), first = new Map();
  let told = null;
  const say = (state, lane, detail, fix) => {
    if (told && !first.has(told)) first.set(told, { state, line: `${state} ${lane}: ${detail}` });
    sayAny(state, lane, detail, fix);
  };
  print(`before: listed ${runs.listed} test files, read ${runs.read} of them in full for their tags`);
  if (runs.earlier) print(runs.earlier);
  for (const path of runs.byHand ?? []) print(`before: ${path}: by hand, from the byHand list in scripts/lanes.mjs, so not run here and proves nothing`);
  for (const { key, redraft } of runs.retired ?? []) print(`before: ${key}: LISTED, retired by its redraft ${redraft}`);
  if (runs.timed?.length) print(`before: the timed set, from the timed list in scripts/lanes.mjs, run only under a timed grant (${runs.timed.length}): ${runs.timed.join(' ')}`);
  for (const folder of runs.unbuilt ?? []) print(`before: ${folder}: not built, each test that names it was already proven, so it proves nothing here`);
  for (const [path, cause] of runs.head.fileErrors) say('FAIL', 'before', `${path}: fails on the change outside its tests (${cause})`, BEFORE_FIX);
  const unrunState = (cause) => cause.startsWith('INCONCLUSIVE no grant:') ? 'INCONCLUSIVE' : 'BLOCKED';
  for (const [path, cause] of runs.head.unrunnable) say(unrunState(cause), 'before', `${path}: cannot run on the change: ${cause}`, BEFORE_FIX);
  for (const key of runs.unrun ?? []) say('FAIL', 'before', `${key}: declared and not skipped, but the runner never reported it on the change`, BEFORE_FIX);
  for (const path of runs.only ?? []) say('FAIL', 'before', `${path}: a .only in the file keeps its other tagged tests from running`, BEFORE_FIX);
  for (const test of runs.tests) {
    told = test.key;
    // A twin whose lines no longer apply was laid nowhere: its proof is missing, whatever else the test shows, so the
    // test is proven by nothing else in this run, a mutant or another twin included.
    const stale = staleOf(runs, test);
    for (const { key } of stale) say('BLOCKED', 'before', `${test.key}: its planted wrong program ${key} does not apply: ${runs.twins.get(key).stale}`, STALE_FIX);
    if (quiet(test.status)) {
      // The trace lane counts it as no test. One the source declares unskipped that ran on the merge
      // base, where the test paths are the change's, was skipped by the change's code, such as a hook
      // in a module the test imports; one the change edits, or edits code around, may have been
      // skipped by that edit on the base too. Either proved nothing in this run.
      const base = runs.base.results.get(test.key);
      if (!test.declaredSkipped && base && !quiet(base.status)) say('INCONCLUSIVE', 'before', `${test.key}: declared unskipped, but skipped on the change, though it ran on the merge base, so it proved nothing in this run`, BEFORE_FIX);
      else if (!test.declaredSkipped && (test.reached || runs.carriedFiles?.has(test.path))) say('INCONCLUSIVE', 'before', `${test.key}: declared unskipped, but skipped as it ran on the change, so it proved nothing in this run`, BEFORE_FIX);
      continue;
    }
    if (runs.head.fileErrors.has(test.path)) continue; // its file failed on the change, as listed above
    if (test.status !== 'pass') {
      say('FAIL', 'before', `${test.key}: fails on the change (${test.failure.cause})`, BEFORE_FIX);
      continue;
    }
    if (runs.carriedFiles?.has(test.path) && !runs.carried.has(test.key)) {
      say('BLOCKED', 'before', `${test.key}: the record carries its file's lines and holds none for it, so it ran on no wrong program here`, 'Run the proof again without DEEP_PROOF_EARLIER.');
      continue;
    }
    const how = wrongProgram(runs, test) ?? (kills.get(test.key) ? `killed ${kills.get(test.key)} mutant${kills.get(test.key) === 1 ? '' : 's'}` : null);
    if (how && !stale.length) {
      proven.add(test.key);
      say('PASS', 'before', `${test.key}: ${how}`);
      continue;
    }
    // Proven but for its stale twins, as listed above: a twin that applied failed it at its assertion, or a mutant did.
    if (how || (stale.length && test.twins.some(({ key }) => failedAtAssertion(runs.twins.get(key)?.results.get(test.key))))) continue;
    const base = runs.base.results.get(test.key);
    const refused = test.twins.filter(({ key }) => runs.twins.get(key)?.refused);
    const unrun = test.twins.filter(({ key }) => runs.twins.get(key)?.unrunnable.has(test.path));
    if (test.twinsError) say('BLOCKED', 'before', `${test.key}: ${test.twinsError}`, BEFORE_FIX);
    else if (refused.length) say('FAIL', 'before', `${test.key}: its planted wrong program ${refused.map(({ twin, key }) => `${twin} ${runs.twins.get(key).refused}`).join('; ')}`, BEFORE_FIX);
    else if (runs.base.blocked) say('BLOCKED', 'before', `${test.key}: cannot run on the merge base: ${runs.base.blocked}`, BEFORE_FIX);
    else if (runs.base.unrunnable.has(test.path)) say(unrunState(runs.base.unrunnable.get(test.path)), 'before', `${test.key}: cannot run on the merge base: ${runs.base.unrunnable.get(test.path)}`, BEFORE_FIX);
    else if (unrun.length) say(unrun.every(({ key }) => unrunState(runs.twins.get(key).unrunnable.get(test.path)) === 'INCONCLUSIVE') ? 'INCONCLUSIVE' : 'BLOCKED', 'before', `${test.key}: cannot run on its planted wrong program ${unrun.map(({ twin, key }) => `${twin}: ${runs.twins.get(key).unrunnable.get(test.path)}`).join('; ')}`, BEFORE_FIX);
    // A test that no longer fails on its planted wrong program checks nothing now, edited or not.
    // With a stale twin, its own or a subtest's, which might have proven it, only the BLOCKED lines stand.
    else if (stale.length || runs.tests.some((subtest) => subtest.key.startsWith(`${test.key} › `) && staleOf(runs, subtest).length)) continue;
    else if (test.twins.length) say('FAIL', 'before', `${test.key}: ${[...new Set(test.twins.map(({ tag }) => tag))].join(', ')}: fails on neither the merge base nor its planted wrong program`, BEFORE_FIX);
    // A tagged test this change leaves alone, such as one an earlier change of the issue landed with
    // its fix, isn't this change's proof to fail; it proves its criterion only through a wrong program.
    else if (!test.changed) print(`before: ${test.key}: unchanged by this change and failed on no wrong program in this run, so it proves nothing here`);
    else if (base?.status === 'pass') say('FAIL', 'before', `${test.key}: passed on the merge base`, BEFORE_FIX);
    else say('FAIL', 'before', `${test.key}: failed on the base before its assertion (${base?.failure?.cause ?? runs.base.fileErrors.get(test.path) ?? (base ? `${base.status} there` : 'not collected there')})`, BEFORE_FIX);
  }
  told = null;
  if (!runs.tests.length && !runs.head.fileErrors.size && !runs.unrun?.length && !runs.only?.length) say('PASS', 'before', `no tagged test to run on the merge base${runs.byHand?.length ? ` (${runs.byHand.length} tagged file${runs.byHand.length === 1 ? '' : 's'} by hand, not run)` : ''}`);
  if (process.env.DEEP_PROOF_REPORTS && runs.record?.tree) keepRecord({ ...runs.record, finished: true, tests: runs.tests.map((test) => ({ test: test.key, state: first.get(test.key)?.state ?? null, line: first.get(test.key)?.line ?? null, file: test.path, reads: runs.reads.get(test.path), wrongPrograms: [...new Set(test.twins.map(({ key }) => key))] })) });
  return proven;
}

// Exits 1 when the report of a test run alone holds a failure at an assertion, else 0.
const ASSERTED = `import { readFileSync, rmSync } from 'node:fs';
import { relative } from 'node:path';
import { fileURLToPath } from 'node:url';
const [report] = process.argv.slice(1);
let text = '';
try { text = readFileSync(report, 'utf8'); } catch {}
rmSync(report, { force: true });
const asserted = ${asserted};
const testPattern = ${testPattern};
const TEST_DATA = ${TEST_DATA};
const underTestPaths = ${underTestPaths};
const firstLine = ${firstLine};
${frames}
${atAssertion}
// Both runners' reports are ours: a JSON line per test. A suite's or a file's own failure, such as
// a describe's hook, is no test's, as the before lane reads it.
const own = (event) => !event.suite && !(event.nesting === 0 && event.file?.endsWith(event.name));
const failed = text.split('\\n').filter(Boolean).map((line) => JSON.parse(line)).some((event) => event.type === 'fail' && own(event) && atAssertion(process.cwd(), event.error ?? {}));
process.exit(failed ? 1 : 0);
`;
const quote = (text) => `'${String(text).replace(/'/g, `'\\''`)}'`;
const escape = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// Whether the tagged tests executed the code at a 1-based line and column on the change, from V8's
// block coverage of their run: the innermost range holding it ran at least once. Without coverage
// (vitest files take none) every position counts as executed.
function executed(runs, root, path) {
  if (runs.files.some((file) => file.endsWith('.ts')) || !runs.coverage) return () => true;
  const starts = [0];
  for (const line of show(root, null, path).split('\n')) starts.push(starts.at(-1) + line.length + 1);
  const url = pathToFileURL(join(runs.directory, path)).href;
  const ranges = readdirSync(runs.coverage).filter((name) => name.endsWith('.json'))
    .flatMap((name) => JSON.parse(readFileSync(join(runs.coverage, name), 'utf8')).result ?? [])
    .filter((script) => script.url === url).flatMap(({ functions }) => functions.flatMap(({ ranges: list }) => list));
  return ({ line, column }) => {
    const at = starts[line - 1] + column - 1;
    const inner = ranges.filter(({ startOffset, endOffset }) => startOffset <= at && at < endOffset).sort((a, b) => (a.endOffset - a.startOffset) - (b.endOffset - b.startOffset))[0];
    return inner?.count > 0;
  };
}

function strykerRun(root, copyDirectory, mutate, command) {
  const directory = temporary('deep-proof-stryker-');
  const report = join(directory, 'report.json');
  const config = join(copyDirectory, 'stryker.proof.config.json');
  writeFileSync(config, JSON.stringify({
    testRunner: 'command', commandRunner: { command }, mutate, coverageAnalysis: 'off', reporters: ['json'], jsonReporter: { fileName: report },
    inPlace: true, plugins: [], checkers: [], logLevel: 'error', fileLogLevel: 'off', allowConsoleColors: false,
    concurrency: Math.max(1, Math.floor(availableParallelism() / 2)), timeoutMS: 60_000,
  }));
  const started = Date.now();
  const result = spawnIn(copyDirectory, process.execPath, [join(root, 'node_modules/.bin/stryker'), 'run', config], { cwd: copyDirectory, env: childEnv(), encoding: 'utf8', maxBuffer: 1 << 28, timeout: 4 * TIMEOUT });
  if (!existsSync(report)) {
    // No report is always an error, named even when StrykerJS said nothing: killed by a signal, with the reason when
    // spawnSync stopped it itself (ETIMEDOUT is the lane's own cap, `timeout` above; ENOBUFS its maxBuffer), never
    // started (a spawn error, no status), or exited without writing one.
    const said = firstLine([result.stdout, result.stderr].join('\n').split('\n').find((line) => /error/i.test(line)) ?? result.stderr ?? '');
    const why = result.error ? ` (${result.error.code ?? result.error.message})` : '';
    const ended = result.signal ? `StrykerJS was killed by ${result.signal}${why} after ${Math.round((Date.now() - started) / 1000)} s and left no report`
      : result.status === null ? `StrykerJS could not be started${why}`
        : `StrykerJS exited ${result.status} and left no report`;
    return { error: said ? `${ended}: ${said}` : ended };
  }
  const mutants = [];
  for (const [file, { mutants: list }] of Object.entries(JSON.parse(readFileSync(report, 'utf8')).files ?? {}))
    for (const mutant of list) mutants.push({ ...mutant, path: relative(copyDirectory, isAbsolute(file) ? file : join(copyDirectory, file)) });
  return { mutants };
}

function mutantDiff(source, { location: { start, end }, replacement }) {
  const lines = source.split('\n').slice(start.line - 1, end.line);
  const mutated = `${lines[0].slice(0, start.column - 1)}${replacement}${lines.at(-1).slice(end.column - 1)}`.split('\n');
  return [...lines.map((line) => `    -${line}`), ...mutated.map((line) => `    +${line}`)];
}

/**
 * The mutation lane: StrykerJS mutates the TypeScript lines the change adds under packages/*\/src,
 * cargo-mutants the Rust lines under crates/*\/src. Each test no merge base or twin proved runs alone
 * against the mutants, the rest together; a mutant none kills, on a line a tagged test executes, is
 * listed with its diff. Returns the mutants each test killed, by test.
 */
export function mutation({ root, change }, runs, say, print) {
  const kills = new Map();
  const added = (pattern) => change.whole.filter(({ path, status }) => pattern.test(path) && status !== 'D').map((file) => ({ path: file.path, lines: addedLines(file) })).filter(({ lines }) => lines.length);
  const typescript = added(/^packages\/[^/]+\/src\/.+(?<!\.d|\.test)\.ts$/);
  const rust = added(/^crates\/[^/]+\/src\/.+\.rs$/);
  const tests = runs.tests.filter(({ status }) => status === 'pass');
  const unproven = tests.filter((test) => !isRustTestFile(test.path) && !wrongProgram(runs, test));
  let mutants = 0, survivors = 0, blocked = false;
  if (typescript.length && !existsSync(join(root, 'node_modules/.bin/stryker'))) {
    blocked = true;
    say('BLOCKED', 'mutation', `StrykerJS is not installed (no node_modules/.bin/stryker in the repository checked), so the lines added to ${typescript.map(({ path }) => path).join(', ')} were not mutated`, MUTATION_FIX);
  } else if (typescript.length && !tests.length) {
    blocked = true;
    say('INCONCLUSIVE', 'mutation', `no tagged test passes on the change, so the lines added to ${typescript.map(({ path }) => path).join(', ')} were not mutated`, MUTATION_FIX);
  } else if (typescript.length) {
    const mutate = typescript.flatMap(({ path, lines }) => lines.reduce((ranges, line) => {
      const last = ranges.at(-1);
      if (last && last[1] === line - 1) last[1] = line;
      else ranges.push([line, line]);
      return ranges;
    }, []).map(([from, to]) => `${path}:${from}-${to}`));
    // In a bay, the change bay is the mutants' copy, and undoBuild leaves its packages be.
    const { directory, blocked: unready } = runs.bay ? changeCopy(root, change, 'mutation') : { directory: copyChange(root, 'deep-proof-mutants-', runs.modules ?? root) };
    if (!directory) {
      say('BLOCKED', 'mutation', `cannot prepare the change bay, so the lines added to ${typescript.map(({ path }) => path).join(', ')} were not mutated: ${unready}`, MUTATION_FIX);
      return kills;
    }
    if (!runs.bay) {
      build(directory); // a failed build shows as StrykerJS's failed initial run
      undoBuild(root, directory, [], runs.modules ?? root);
    }
    // StrykerJS writes each mutated file in place, so a file that is a link out of the copy is refused.
    const outside = typescript.filter(({ path }) => {
      try {
        return !within(directory, realpathSync(join(directory, path)));
      } catch {
        return true; // a link to nothing
      }
    });
    if (outside.length) {
      say('BLOCKED', 'mutation', `${outside.map(({ path }) => path).join(', ')}: links out of the checkout or to nothing, so the lines added there were not mutated`, MUTATION_FIX);
      return kills;
    }
    const scope = workspaces(directory) ? mutantScope(directory, typescript.map(({ path }) => path)) : [];
    // A test alone: each runner matches a pattern against its full name, its suites' names and its
    // own joined by a space for node --test and by " > " for vitest.
    // A test alone kills a mutant only by failing at an assertion, judged from its runner's report: a
    // mutant that makes the code throw shows the code ran, not that the test checks it.
    const command = (group, test) => {
      const node = group.filter((file) => !file.endsWith('.ts')), vitest = group.filter((file) => file.endsWith('.ts'));
      const pattern = (joint) => quote(`^${test.name.split(' › ').map(escape).join(joint)}$`);
      const judge = `; ${quote(process.execPath)} --input-type=module -e ${quote(ASSERTED)} "$R"`;
      const runs = [
        node.length && [quote(process.execPath), '--test', ...test ? [`--test-reporter=${quote(REPORTER)}`, '--test-reporter-destination="$R"', `--test-name-pattern=${pattern(' ')}`] : [], ...node.map(quote)].join(' ') + (test ? judge : ''),
        vitest.length && [...test ? ['DEEP_PROOF_VITEST_REPORT="$R"'] : [], quote(process.execPath), 'node_modules/vitest/vitest.mjs', 'run', ...test ? [`--reporter=${quote(VITEST_REPORTER)}`, '-t', pattern(' > ')] : [], ...vitest.map(quote)].join(' ') + (test ? judge : ''),
      ].filter(Boolean).map((run) => (test ? `R=$(mktemp ${quote(reports)}/report.XXXXXX) && { ${run}; }` : run));
      // Mutants reach a package that tests read through its build only once it is rebuilt, and the
      // rebuild is undone as the first build was, keeping the mutants. Only the mutated packages and
      // their dependents are rebuilt: a package's build reads only what it declares it depends on (#1120).
      const undo = `import { undoBuild } from ${JSON.stringify(import.meta.url)}; undoBuild(${JSON.stringify(root)}, process.cwd(), ${JSON.stringify(typescript.map(({ path }) => path))}, ${JSON.stringify(runs.modules ?? root)});`;
      const builds = scope.map((folder) => `npm run build --if-present --workspace=${quote(`packages/${folder}`)} >/dev/null`);
      return [...workspaces(directory) ? [...builds, `${quote(process.execPath)} --input-type=module -e ${quote(undo)}`] : [], ...runs].join(' && ');
    };
    const reports = temporary('deep-proof-report-');
    const groups = unproven.map((test) => [test, [test.path]]);
    const proven = [...new Set(tests.filter((test) => !unproven.includes(test) && !isRustTestFile(test.path)).map(({ path }) => path))];
    // A test that can start the copy's hub runs it from the copy's own target/, which a fresh copy lacks and a bay
    // keeps from an earlier use, a twin's, say: each StrykerJS run gets this copy's own hub binaries, or none (#2835).
    let hub, bin;
    try {
      // The proven tests run together, but those that start the hub apart from those that name neither package, so
      // these never find the hub's binaries.
      const starts = proven.length ? selectBinaries(directory, proven).hub : [];
      for (const files of [proven.filter((path) => !starts.includes(path)), proven.filter((path) => starts.includes(path))]) if (files.length) groups.push([null, files]);
      hub = groups.map(([, files]) => selectBinaries(directory, files).target);
      bin = buildBinaries(directory, join(temporary('deep-proof-binaries-'), 'bin'), [...new Set(hub.flat())], (command, args, options) => spawnIn(directory, command, args, options), { timeout: 0 });
    } catch (error) {
      // buildBinaries and selectBinaries name their verdict first: `BLOCKED test binaries: …`, `INCONCLUSIVE no grant: …`.
      const [, level, why] = /^(BLOCKED|INCONCLUSIVE) (.*)$/s.exec(error.message) ?? [, 'BLOCKED', error.message];
      say(level, 'mutation', `cannot build the hub's binaries for the mutants' copy, so the lines added to ${typescript.map(({ path }) => path).join(', ')} were not mutated: ${why}`, MUTATION_FIX);
      return kills;
    }
    const killed = new Set(), seen = new Map();
    for (const [index, [test, files]] of groups.entries()) {
      try {
        placeHubBinaries(directory, bin, hub[index]);
      } catch (error) {
        blocked = true;
        say('BLOCKED', 'mutation', `cannot put the hub's binaries in the mutants' copy for ${test ? test.key : 'the tagged tests'}: ${error.message}`, MUTATION_FIX);
        break;
      }
      const run = strykerRun(root, directory, mutate, command(files, test));
      if (run.error) {
        blocked = true;
        say('BLOCKED', 'mutation', `StrykerJS could not run ${test ? test.key : 'the tagged tests'}: ${run.error}`, MUTATION_FIX);
        break;
      }
      // A timeout shows the code ran, not that a test checks it: it neither kills nor survives.
      for (const mutant of run.mutants.filter(({ status }) => ['Killed', 'Survived', 'NoCoverage'].includes(status))) {
        const id = `${mutant.path}:${mutant.location.start.line}:${mutant.location.start.column}:${mutant.mutatorName}:${mutant.replacement}`;
        seen.set(id, mutant);
        if (mutant.status === 'Killed') {
          killed.add(id);
          if (test) kills.set(test.key, (kills.get(test.key) ?? 0) + 1);
        }
      }
    }
    if (!blocked) {
      mutants += seen.size;
      for (const [id, mutant] of seen) {
        if (killed.has(id)) continue;
        if (!executed(runs, root, mutant.path)(mutant.location.start)) continue;
        survivors += 1;
        print(`SURVIVED ${mutant.path}:${mutant.location.start.line} (${mutant.mutatorName})`);
        for (const line of mutantDiff(show(root, null, mutant.path), mutant)) print(line);
      }
    }
  }
  if (rust.length) {
    const result = cargoMutants(root, change, rust, say, print);
    blocked ||= result.blocked;
    mutants += result.mutants;
    survivors += result.survivors;
  }
  if (!blocked) {
    const criteria = new Map();
    for (const test of tests) for (const tag of test.tags) criteria.set(tag, [...(criteria.get(tag) ?? []), test]);
    let invalid = 0;
    for (const [id, list] of criteria) {
      if (list.some((test) => wrongProgram(runs, test) || test.twins.some(({ tag }) => tag === id) || kills.get(test.key))) continue;
      invalid += 1;
      say('INVALID', 'mutation', `${id}: its tests kill no mutant and name no planted wrong program (${list.map(({ key }) => key).join(', ')})`, MUTATION_FIX);
    }
    const summary = typescript.length || rust.length ? `${mutants} mutant${mutants === 1 ? '' : 's'} of the added lines, ${survivors} surviving on a line a tagged test executes` : 'the change adds no line under packages/*/src or crates/*/src to mutate';
    if (invalid) print(`mutation: ${summary}`);
    else say('PASS', 'mutation', summary);
  }
  return kills;
}

// cargo-mutants over the Rust lines the change adds. Its runs carry no test names, so its kills prove
// no criterion and its survivors are listed whether or not a tagged test executes their line.
function cargoMutants(root, change, files, say, print) {
  if (spawnSync('cargo', ['mutants', '--version'], { cwd: root, stdio: 'ignore' }).status !== 0) {
    say('BLOCKED', 'mutation', `cargo-mutants is not installed, so the lines added to ${files.map(({ path }) => path).join(', ')} were not mutated`, MUTATION_FIX);
    return { blocked: true, mutants: 0, survivors: 0 };
  }
  const directory = temporary('deep-proof-cargo-mutants-');
  const patch = join(directory, 'change.diff');
  const tracked = new Set(git(root, ['ls-files', '--', ...files.map(({ path }) => path)]).split('\n').filter(Boolean));
  writeFileSync(patch, [
    tracked.size ? git(root, ['diff', '--text', '--no-ext-diff', '--no-textconv', '--no-color', change.base, '--', ...tracked]) : '',
    ...files.filter(({ path }) => !tracked.has(path)).map(({ path }) => spawnSync('git', ['diff', '--text', '--no-index', '--no-color', '/dev/null', path], { cwd: root, encoding: 'utf8' }).stdout),
  ].join(''));
  const result = spawnSync('cargo', ['mutants', '--in-diff', patch, '--output', directory, '--no-shuffle'], { cwd: root, encoding: 'utf8', maxBuffer: 1 << 28, timeout: 4 * TIMEOUT });
  const outcomes = join(directory, 'mutants.out', 'outcomes.json');
  if (!existsSync(outcomes)) {
    say('BLOCKED', 'mutation', `cargo-mutants could not run: ${firstLine(result.stderr)}`, MUTATION_FIX);
    return { blocked: true, mutants: 0, survivors: 0 };
  }
  let mutants = 0, survivors = 0;
  for (const { scenario, summary } of JSON.parse(readFileSync(outcomes, 'utf8')).outcomes ?? []) {
    const mutant = scenario?.Mutant;
    if (!mutant) continue;
    mutants += 1;
    if (summary !== 'MissedMutant') continue;
    survivors += 1;
    const { file, span: { start, end }, replacement } = mutant;
    print(`SURVIVED ${file}:${start.line} (${mutant.genre ?? 'mutant'})`);
    for (const line of mutantDiff(show(root, null, file), { location: { start, end }, replacement })) print(line);
  }
  return { blocked: false, mutants, survivors };
}
