import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { copyFileSync, cpSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { delimiter, dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

export const suite = dirname(fileURLToPath(import.meta.url));
export const checkout = resolve(suite, '..', '..', '..');
export const node = process.execPath;
export const rulesCommand = [node, 'scripts/repo-rules.mjs'];
export const thirteenAllowed = ['MIT', 'Apache-2.0', 'Apache-2.0 WITH LLVM-exception', 'BSD-2-Clause', 'BSD-3-Clause', '0BSD', 'ISC', 'Zlib', 'CC0-1.0', 'Unicode-3.0', 'CDLA-Permissive-2.0', 'NCSA', 'BlueOak-1.0.0'];
export const twoDevelopmentOnly = ['MPL-2.0', 'CC-BY-4.0'];
const otherTarget = 'cfg(target_os = "freebsd")';
export const openIssue = 2298;

const machineHome = homedir();
const refusedProxy = 'http://127.0.0.1:9';
const cargoFolders = ['/opt/homebrew/opt/rustup/bin', join(machineHome, '.cargo', 'bin')];
const pinnedToolchain = /^\s*channel\s*=\s*"([^"]+)"/m.exec(readFileSync(join(checkout, 'rust-toolchain.toml'), 'utf8'))?.[1];
const scratchFolders = [];
process.on('exit', () => {
  for (const folder of scratchFolders) rmSync(folder, { recursive: true, force: true });
});

export function scratch(name) {
  const folder = realpathSync(mkdtempSync(join(tmpdir(), `da2298-${name}-`)));
  scratchFolders.push(folder);
  return folder;
}

const inherited = (dropped) => Object.fromEntries(Object.entries(process.env).filter(([name]) => !dropped.test(name)));
const pathWithCargo = () => [process.env.PATH, ...cargoFolders].join(delimiter);

export function checkoutEnvironment(extra = {}) {
  return { ...inherited(/^(?:NODE_TEST_CONTEXT|PATH|DEEP_FETCH_NETWORK)$/i), PATH: pathWithCargo(), ...extra };
}

function fixtureEnvironment(home, extra = {}) {
  return {
    ...inherited(/^(?:GIT_.*|DEEP_.*|NODE_TEST_CONTEXT|PATH|HOME|USERPROFILE|[A-Z]+_PROXY)$/i),
    PATH: pathWithCargo(),
    HOME: home,
    USERPROFILE: home,
    RUSTUP_HOME: process.env.RUSTUP_HOME ?? join(machineHome, '.rustup'),
    CARGO_HOME: process.env.CARGO_HOME ?? join(machineHome, '.cargo'),
    ...(pinnedToolchain ? { RUSTUP_TOOLCHAIN: pinnedToolchain } : {}),
    CARGO_NET_OFFLINE: 'true',
    npm_config_offline: 'true',
    HTTP_PROXY: refusedProxy,
    HTTPS_PROXY: refusedProxy,
    ALL_PROXY: refusedProxy,
    http_proxy: refusedProxy,
    https_proxy: refusedProxy,
    all_proxy: refusedProxy,
    GIT_AUTHOR_NAME: 'da2298',
    GIT_AUTHOR_EMAIL: 'da2298@example.invalid',
    GIT_COMMITTER_NAME: 'da2298',
    GIT_COMMITTER_EMAIL: 'da2298@example.invalid',
    ...extra,
  };
}

export function run(command, { cwd, env, limitMinutes = 10 }) {
  const started = performance.now();
  const result = spawnSync(command[0], command.slice(1), { cwd, env, encoding: 'utf8', maxBuffer: 512 * 1024 * 1024, timeout: limitMinutes * 60_000 });
  const ended = performance.now();
  return {
    status: result.status,
    stdout: result.stdout ?? '',
    output: `${result.stdout ?? ''}\n${result.stderr ?? ''}`,
    seconds: (ended - started) / 1000,
    couldNotStart: result.error ? `${command[0]} could not run (${result.error.code ?? result.error.message})` : null,
  };
}

const spellings = (path) => [path, path.split('\\').join('/'), path.split('\\').join('\\\\')];

export function redacted(text) {
  let out = String(text);
  for (const [folder, word] of [[realpathSync(tmpdir()), '<tmp>'], [tmpdir(), '<tmp>'], [checkout, '<checkout>'], [machineHome, '~']])
    for (const spelling of spellings(folder)) out = out.split(spelling).join(word);
  return out.replace(/(?:[A-Za-z]:)?[\\/]+(?:Users|home)[\\/]+[\w.-]+/gi, '~');
}

const states = ['PASS', 'FAIL', 'INVALID', 'BLOCKED', 'INCONCLUSIVE', 'NOTE'];

export function linesOf(output, check) {
  const found = output.split(/\r?\n/).map((line) => ({ line, state: states.find((state) => line.startsWith(`${state} ${check}: `)) })).filter(({ state }) => state);
  const of = (...wanted) => found.filter(({ state }) => wanted.includes(state)).map(({ line }) => line);
  return { all: of(...states), pass: of('PASS'), fail: of('FAIL'), unread: of('INVALID', 'BLOCKED', 'INCONCLUSIVE'), blocked: of('BLOCKED'), said: of('PASS', 'NOTE') };
}

export const firstFailingState = (output) => /^(FAIL|INVALID|BLOCKED|INCONCLUSIVE) /m.exec(output)?.[1] ?? null;

const literal = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
export const namesPackage = (line, name, version) => new RegExp(`(?<![\\w.-])${literal(name)}(?:@|\\s+v?)${literal(version)}(?![\\w+-]|\\.\\w)`).test(line);
export const namesWord = (line, word) => new RegExp(`(?<![\\w.-])${literal(word)}(?![\\w+-]|\\.\\w)`).test(line);

export function shownLines(reading, check) {
  const lines = reading.lines.all.length ? reading.lines.all : [`no line starts with a state and "${check}: " (exit ${reading.status}, ${reading.output.split(/\r?\n/).filter(Boolean).length} lines printed)`];
  return redacted([...lines.slice(0, 12), ...(lines.length > 12 ? [`and ${lines.length - 12} more`] : [])].join('\n'));
}

export function declaredLanes() {
  const code = `const lanes = await import(${JSON.stringify(pathToFileURL(join(checkout, 'scripts', 'lanes.mjs')).href)});
const plain = (list) => (list ?? []).map(({ name, commands }) => ({ name, commands }));
console.log(JSON.stringify({ checks: plain(lanes.checks), releaseLanes: plain(lanes.releaseLanes) }));`;
  const read = run([node, '--input-type=module', '-e', code], { cwd: checkout, env: checkoutEnvironment() });
  if (read.status !== 0) return { checks: [], releaseLanes: [], unread: redacted(read.output.trim().split('\n').slice(-3).join(' ')) };
  return JSON.parse(read.stdout.trim().split('\n').at(-1));
}

export const sameCommand = (left, right) => JSON.stringify(left) === JSON.stringify(right);

export const shippedScripts = {
  name: "this checkout's scripts",
  rules: rulesCommand,
  lay: (root) => cpSync(join(checkout, 'scripts'), join(root, 'scripts'), { recursive: true }),
};

export function plantedReader(fault) {
  return {
    name: `the planted reader ${fault}`,
    rules: rulesCommand,
    lay: (root) => {
      mkdirSync(join(root, 'scripts'), { recursive: true });
      copyFileSync(join(suite, 'plants', 'planted-reader.mjs'), join(root, 'scripts', 'planted-reader.mjs'));
      copyFileSync(join(suite, 'plants', `${fault}.mjs`), join(root, 'scripts', 'repo-rules.mjs'));
    },
  };
}

const sections = { normal: 'dependencies', development: 'dev-dependencies', build: 'build-dependencies', otherTarget: `target.'${otherTarget}'.dependencies` };
const caret = (requirement) => (/^\d/.test(requirement) ? `^${requirement}` : requirement);
const dependencyLines = (dependencies) => Object.entries(dependencies).map(([name, requirement]) => `${name} = "${requirement}"`);

function crateManifest({ name, version, license, licenseFile, dependencies = {} }) {
  return [
    '[package]', `name = "${name}"`, `version = "${version}"`, 'edition = "2021"',
    ...(license === undefined ? [] : [`license = "${license}"`]),
    ...(licenseFile === undefined ? [] : [`license-file = "${licenseFile}"`]),
    '', '[dependencies]', ...dependencyLines(dependencies), '',
  ].join('\n');
}

function appManifest(app) {
  const filled = Object.entries(sections).filter(([kind]) => Object.keys(app[kind] ?? {}).length);
  return [
    '[package]', 'name = "da2298-app"', 'version = "0.0.0"', 'edition = "2021"', 'license = "Apache-2.0"', 'publish = false', '',
    ...filled.flatMap(([kind, section]) => [`[${section}]`, ...dependencyLines(app[kind]), '']),
  ].join('\n');
}

function listedRows(app, npm) {
  const row = (spec) => ({ spec, why: 'a row of the fixture workspace' });
  const cargo = Object.fromEntries(Object.entries(sections).filter(([kind]) => Object.keys(app[kind] ?? {}).length)
    .map(([kind, section]) => [section, Object.fromEntries(Object.entries(app[kind]).map(([name, requirement]) => [name, row(caret(requirement))]))]));
  const installed = Object.fromEntries([['dependencies', npm.filter(({ dev }) => !dev)], ['devDependencies', npm.filter(({ dev }) => dev)]].filter(([, packages]) => packages.length)
    .map(([section, packages]) => [section, Object.fromEntries(packages.map(({ name, version }) => [name, row(version)]))]));
  return { 'app/Cargo.toml': cargo, 'package.json': installed };
}

function npmFiles(npm) {
  const declared = (packages) => Object.fromEntries(packages.map(({ name, version }) => [name, version]));
  const sectionsOf = {
    ...(npm.some(({ dev }) => !dev) ? { dependencies: declared(npm.filter(({ dev }) => !dev)) } : {}),
    ...(npm.some(({ dev }) => dev) ? { devDependencies: declared(npm.filter(({ dev }) => dev)) } : {}),
  };
  const named = { name: 'da2298-fixture', version: '0.0.0' };
  const locked = Object.fromEntries(npm.map(({ name, version, license, dev }) => [`node_modules/${name}`, {
    version,
    resolved: `https://registry.npmjs.org/${name}/-/${name}-${version}.tgz`,
    integrity: `sha512-${Buffer.alloc(64, name).toString('base64')}`,
    ...(dev ? { dev: true } : {}),
    license,
  }]));
  return {
    'package.json': { ...named, private: true, ...sectionsOf },
    'package-lock.json': { ...named, lockfileVersion: 3, requires: true, packages: { '': { ...named, ...sectionsOf }, ...locked } },
    ...Object.fromEntries(npm.map(({ name, version, license }) => [`node_modules/${name}/package.json`, { name, version, license }])),
  };
}

const permissivePackage = { name: 'da2298-permissive-package', version: '1.0.0', license: 'MIT' };

export function buildWorkspace(program, { registry, app, npm = [permissivePackage], exceptions = [], ignore = [], lockRows = [] }) {
  const folder = scratch('workspace');
  const root = join(folder, 'workspace');
  const home = join(folder, 'home');
  mkdirSync(home);
  const put = (path, content) => {
    const file = join(root, ...path.split('/'));
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, typeof content === 'string' ? content : `${JSON.stringify(content, null, 2)}\n`);
  };
  put('Cargo.toml', '[workspace]\nmembers = ["app"]\nresolver = "2"\n');
  put('app/Cargo.toml', appManifest(app));
  put('app/src/lib.rs', '');
  for (const crate of registry) {
    const at = `../registry/${crate.name}-${crate.version}`;
    const manifest = crateManifest(crate);
    put(`${at}/Cargo.toml`, manifest);
    put(`${at}/src/lib.rs`, '');
    put(`${at}/.cargo-checksum.json`, { files: {}, package: createHash('sha256').update(manifest).digest('hex') });
    if (crate.licenseFile !== undefined) put(`${at}/${crate.licenseFile}`, 'The words of a license no expression names.\n');
  }
  put('.cargo/config.toml', '[source.crates-io]\nreplace-with = "da2298-registry"\n\n[source.da2298-registry]\ndirectory = "../registry"\n');
  put('.gitignore', 'node_modules\ntarget\n');
  for (const [path, json] of Object.entries(npmFiles(npm))) put(path, json);
  program.lay(root);
  put('scripts/repo-rules.json', { licenses: { allow: thirteenAllowed, dev_allow: twoDevelopmentOnly, exceptions }, advisories: { ignore }, deps: listedRows(app, npm), allowedFindings: [] });
  put('scripts/fetch-lock.json', { files: lockRows });
  const env = fixtureEnvironment(home);
  const made = (command) => {
    const result = run(command, { cwd: root, env });
    if (result.status !== 0) throw Error(`BLOCKED: the fixture workspace could not be made: ${command.slice(0, 2).join(' ')} ${result.couldNotStart ?? `exited ${result.status}`}: ${redacted(result.output.trim().split('\n').slice(-4).join(' '))}`);
  };
  made(['cargo', 'generate-lockfile', '--offline']);
  made(['git', 'init', '--quiet']);
  made(['git', 'add', '--all']);
  made(['git', 'commit', '--quiet', '--message', 'the fixture workspace']);
  return { root, home, env };
}

export function readLicenses(program, workspace) {
  const result = run(program.rules, { cwd: workspace.root, env: workspace.env });
  return { ...result, lines: linesOf(result.output, 'licenses') };
}

export function runStep(commands, workspace) {
  const issues = join(workspace.home, 'open-issues.json');
  writeFileSync(issues, JSON.stringify([{ number: openIssue, body: 'An open issue of the fixture.' }]));
  const results = commands.map((command) => run(command, { cwd: workspace.root, env: { ...workspace.env, DEEP_PREFLIGHT: 'release', DEEP_OPEN_ISSUES: issues } }));
  const output = results.map((result) => result.output).join('\n');
  return {
    status: results.find(({ status }) => status !== 0)?.status ?? 0,
    output,
    lines: linesOf(output, 'advisories'),
    couldNotStart: results.find(({ couldNotStart }) => couldNotStart)?.couldNotStart ?? null,
  };
}
