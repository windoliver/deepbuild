import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { cpSync, existsSync, lstatSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, readlinkSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const CHECKOUT = realpathSync(fileURLToPath(new URL('../../../', import.meta.url)));
const BUILDER = join(CHECKOUT, 'scripts/build-packages.mjs');
export const BUILT = ['alpha', 'beta', 'delta', 'gamma'];
export const INDEPENDENT = ['alpha', 'beta', 'gamma'];

const json = (value) => `${JSON.stringify(value, null, 2)}\n`;

const BUILD_TOOL = `import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
const log = new URL('../../builds.jsonl', import.meta.url);
const name = JSON.parse(readFileSync('package.json', 'utf8')).name.split('/')[1];
const [ms, ...bundled] = process.argv.slice(2);
const mark = (at) => appendFileSync(log, JSON.stringify({ name, at, t: Date.now() }) + '\\n');
mark('begin');
await new Promise((resolve) => setTimeout(resolve, Number(ms)));
if (bundled.includes('--fail')) {
  process.stderr.write(name + ': the source does not compile\\n');
  process.exit(2);
}
mkdirSync('dist/parts', { recursive: true });
writeFileSync('dist/index.txt', [name + '\\n', ...bundled.map((path) => (existsSync(path) ? readFileSync(path, 'utf8') : 'without ' + path + '\\n'))].join(''));
writeFileSync('dist/parts/name.txt', name);
mark('end');
`;

const manifest = (folder, build, extra = {}) => json({ name: `@fixture/${folder}`, version: '1.0.0', private: true, type: 'module', ...(build ? { scripts: { build } } : {}), ...extra });

const workspaceWhereDeltaBundlesAlpha = (failing) => ({
  'package.json': json({ name: 'fixture-6508', version: '1.0.0', private: true, type: 'module', workspaces: ['packages/*'] }),
  'tools/build.mjs': BUILD_TOOL,
  'packages/alpha/package.json': manifest('alpha', `node ../../tools/build.mjs 900${failing ? ' --fail' : ''}`),
  'packages/beta/package.json': manifest('beta', 'node ../../tools/build.mjs 600'),
  'packages/gamma/package.json': manifest('gamma', 'node ../../tools/build.mjs 600'),
  'packages/delta/package.json': manifest('delta', 'node ../../tools/build.mjs 300 ../alpha/dist/index.txt', { dependencies: { '@fixture/alpha': '1.0.0' } }),
  'packages/notes/package.json': manifest('notes', null),
  'packages/notes/dist/notes.txt': 'Notes are written by hand\n',
});

function write(root, files) {
  for (const [path, content] of Object.entries(files)) {
    mkdirSync(dirname(join(root, path)), { recursive: true });
    writeFileSync(join(root, path), content);
  }
}

function cleanEnvironment() {
  const kept = Object.entries(process.env).filter(([name]) => !['NODE_TEST_CONTEXT', 'NODE_V8_COVERAGE'].includes(name) && !/^npm_/i.test(name));
  return { ...Object.fromEntries(kept), PATH: [dirname(process.execPath), process.env.PATH].join(delimiter), npm_config_update_notifier: 'false' };
}

const quoted = (text) => String(text ?? '').replace(/^/gm, '| ');
const shownRun = (label, run) => `${label}: exit ${run.status} ${run.signal ?? ''} ${run.error?.message ?? ''}\nstdout:\n${quoted(run.stdout)}\nstderr:\n${quoted(run.stderr)}`;

function allowedCpus() {
  const status = existsSync('/proc/self/status') ? readFileSync('/proc/self/status', 'utf8') : '';
  const list = status.match(/^Cpus_allowed_list:\s*(\S+)/m)?.[1] ?? '';
  return list.split(',').filter(Boolean).flatMap((range) => {
    const [from, to = from] = range.split('-').map(Number);
    return Array.from({ length: to - from + 1 }, (_, index) => from + index);
  });
}

function spansOf(log) {
  const spans = {};
  for (const line of existsSync(log) ? readFileSync(log, 'utf8').split('\n').filter(Boolean) : []) {
    const { name, at, t } = JSON.parse(line);
    spans[name] = { ...spans[name], [at]: t };
  }
  return spans;
}

function spansShown(spans) {
  const start = Math.min(...Object.values(spans).map(({ begin }) => begin ?? Infinity));
  return Object.entries(spans).map(([name, { begin, end }]) => `${name} ${begin - start} to ${end === undefined ? 'never ended' : end - start}`).join('\n');
}

function filesUnder(root, folders) {
  const files = {};
  const walk = (path) => {
    const full = join(root, path), entry = lstatSync(full);
    if (entry.isDirectory()) for (const name of readdirSync(full).sort()) walk(`${path}/${name}`);
    else files[path] = createHash('sha256').update(entry.isSymbolicLink() ? `link ${readlinkSync(full)}` : readFileSync(full)).digest('hex');
  };
  for (const folder of folders) if (existsSync(join(root, folder))) walk(folder);
  return files;
}

const packageDists = (root) => readdirSync(join(root, 'packages')).sort().filter((folder) => existsSync(join(root, 'packages', folder, 'package.json'))).map((folder) => `packages/${folder}/dist`);

export function differences(expected, actual) {
  return [...new Set([...Object.keys(expected), ...Object.keys(actual)])].sort().flatMap((path) => {
    if (!(path in actual)) return [`${path} is missing`];
    if (!(path in expected)) return [`${path} is not in the serial build`];
    return expected[path] === actual[path] ? [] : [`${path} differs`];
  });
}

export function temporaryFolder(t) {
  const folder = realpathSync(mkdtempSync(join(tmpdir(), 'deep-6508-')));
  t.after(() => rmSync(folder, { recursive: true, force: true, maxRetries: 5 }));
  return folder;
}

function buildFixture(t, { failing = false, twoCpus = false, serial = false }) {
  const folder = temporaryFolder(t), root = join(folder, 'workspace');
  write(root, workspaceWhereDeltaBundlesAlpha(failing));
  const cpus = allowedCpus().slice(0, 2).join(',');
  const [command, args] = serial ? ['npm', ['run', 'build', '--workspaces', '--if-present']] : twoCpus ? ['taskset', ['-c', cpus, process.execPath, BUILDER]] : [process.execPath, [BUILDER]];
  const run = spawnSync(command, args, { cwd: root, env: cleanEnvironment(), encoding: 'utf8', timeout: 300_000, maxBuffer: 1 << 26 });
  const spans = spansOf(join(folder, 'builds.jsonl'));
  const label = serial ? 'npm run build --workspaces --if-present' : `${twoCpus ? `taskset -c ${cpus} ` : ''}node scripts/build-packages.mjs`;
  return {
    run,
    spans,
    dists: filesUnder(root, packageDists(root)),
    deltaDist: existsSync(join(root, 'packages/delta/dist')),
    shown: `${shownRun(label, run)}\nbuilds, in ms from the first that began:\n${quoted(spansShown(spans))}`,
  };
}

const fixtureRuns = new Map();
export function fixtureBuild(t, options = {}) {
  const key = JSON.stringify(options);
  if (!fixtureRuns.has(key)) fixtureRuns.set(key, buildFixture(t, options));
  return fixtureRuns.get(key);
}

export const finished = (spans) => Object.keys(spans).filter((name) => spans[name].begin !== undefined && spans[name].end !== undefined).sort();

export const overlap = (one, two) => Boolean(one && two) && one.begin < (two.end ?? Infinity) && two.begin < (one.end ?? Infinity);

export function mostAtOnce(spans) {
  const events = Object.values(spans).flatMap(({ begin, end }) => [[begin, 1], [end ?? Infinity, -1]]).sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  let now = 0, most = 0;
  for (const [, step] of events) {
    now += step;
    most = Math.max(most, now);
  }
  return most;
}

export function recorderOfFixtureBuilds(folder) {
  const log = join(folder, 'fixture-builds.jsonl'), file = join(folder, 'recorder.mjs');
  writeFileSync(log, '');
  writeFileSync(file, `import { appendFileSync } from 'node:fs';
import { basename } from 'node:path';
const script = process.argv[1] ?? '';
if (script.endsWith('/scripts/build-packages.mjs')) process.env.DEEP_6508_BUILDER = String(process.pid);
if (script.endsWith('/tools/build.mjs')) appendFileSync(${JSON.stringify(log)}, JSON.stringify({ name: basename(process.cwd()), builder: process.env.DEEP_6508_BUILDER ?? null }) + '\\n');
`);
  return {
    option: `--import=${pathToFileURL(file).href}`,
    builds: () => readFileSync(log, 'utf8').split('\n').filter(Boolean).map((line) => JSON.parse(line)),
  };
}

export function repositoryBuilds(t) {
  const saved = realpathSync(mkdtempSync(join(tmpdir(), 'deep-6508-dist-'))), dists = packageDists(CHECKOUT).filter((folder) => existsSync(join(CHECKOUT, folder)));
  const removeDists = () => {
    for (const folder of packageDists(CHECKOUT)) rmSync(join(CHECKOUT, folder), { recursive: true, force: true, maxRetries: 5 });
  };
  const keep = { recursive: true, preserveTimestamps: true, verbatimSymlinks: true };
  for (const folder of dists) cpSync(join(CHECKOUT, folder), join(saved, folder), keep);
  t.after(() => {
    removeDists();
    for (const folder of dists) cpSync(join(saved, folder), join(CHECKOUT, folder), keep);
    rmSync(saved, { recursive: true, force: true, maxRetries: 5 });
  });
  const options = { cwd: CHECKOUT, env: cleanEnvironment(), encoding: 'utf8', timeout: 1_500_000, maxBuffer: 1 << 28 };
  removeDists();
  const serial = spawnSync('npm', ['run', 'build', '--workspaces', '--if-present'], options);
  const serialFiles = filesUnder(CHECKOUT, packageDists(CHECKOUT));
  removeDists();
  const script = spawnSync(process.execPath, [BUILDER], options);
  const scriptFiles = filesUnder(CHECKOUT, packageDists(CHECKOUT));
  return { serial, serialFiles, scriptFiles, shown: `${shownRun('npm run build --workspaces --if-present', serial)}\n${shownRun('node scripts/build-packages.mjs', script)}` };
}
