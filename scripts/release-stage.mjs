#!/usr/bin/env node
// The npm packages' layout (#41), run by scripts/release-pack.mjs inside its clean checkout of the release commit:
//   node scripts/release-stage.mjs --out <dir>
// It installs this checkout's locked dependencies, builds every workspace and deep-hook (dist profile; --here, release), then lays
// out under <dir>, ready for `npm pack`:
//   deepbuild/  the `deep` command: the workspaces the CLI loads at the checkout's relative paths (package.json and
//               runtime files, built dist/ without tests, maps or declarations), the root folders their code reads
//               (adapters/, the first-party packs/, skills/deepbuild/ and skills/deepbuild-canvas/, deep-hook's default rules, setup's one list of steps, the banner's mark), and the third-party
//               packages they load, bundled with what they don't need at run time left out. bin/deep.mjs is
//               scripts/npm-launcher.mjs. This platform's deep-hook package is its optional dependency.
//   deep-hook-<platform>-<arch>/  `@deepbuild/deep-hook-<platform>-<arch>`, for this host's platform and linux-x64 and
//               linux-arm64: bin/deep-hook, bin/deep-js-list (checks-command's test lister), bin/deep-evidence (the evidence store's SHA-256) and SQLite's native module,
//               and this host's bin/deep-show and bin/fonts, the canvas core; built-<platform>-<arch>/ holds them as built, for release-verify, macOS's signed there, hardened, with the identity DEEP_APP_SIGN names (#1833).
// <dir>/stage.json lists the package folders, each with its built tree when it has one.
//   node scripts/release-stage.mjs --out <dir> --here
// lays out the same two packages for this host alone, from this checkout as it is already built (no npm ci, no
// workspace build, no Linux deep-hook), for the app's runtime folder on a machine that can't link for Linux (#1349).
// A release never passes it: scripts/release-pack.mjs runs the full stage. With --here, --plant <name> bakes the hub plant <name> in for app-runtime.mjs (#2137).
import { spawnSync } from 'node:child_process';
import { chmodSync, constants, copyFileSync, cpSync, existsSync, mkdirSync, readdirSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { userInfo } from 'node:os';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { pathToFileURL } from 'node:url';

const fail = (message) => {
  console.error(`release-stage: ${message}`);
  process.exit(1);
};
const at = process.argv.indexOf('--out');
if (at < 0 || !process.argv[at + 1]) fail('usage: release-stage.mjs --out <dir>');
const out = resolve(process.argv[at + 1]);
const here = process.argv.includes('--here');
const hubPlant = process.argv.includes('--plant') ? process.argv[process.argv.indexOf('--plant') + 1] ?? '' : undefined;
if (hubPlant !== undefined && (!here || !hubPlant)) fail('--plant <name> stages a planted hub with --here alone; a release never carries one');
const REPO = realpathSync(process.cwd());
const run = (cmd, args, env = process.env) => {
  const r = spawnSync(cmd, args, { cwd: REPO, env, encoding: 'utf8', maxBuffer: 1 << 28 });
  if (r.status !== 0) fail(`${cmd} ${args.join(' ')} failed: ${(r.stderr || r.stdout || String(r.error)).slice(-4000)}`);
  return r.stdout;
};
const WINDOWS = process.platform === 'win32';
const npm = (args) => (WINDOWS ? run(process.execPath, [join(dirname(process.execPath), 'node_modules', 'npm', 'bin', 'npm-cli.js'), ...args]) : run('npm', args));
const program = (name) => (WINDOWS ? `${name}.exe` : name);
const filesUnder = (dir, folder) => readdirSync(join(dir, folder), { withFileTypes: true }).flatMap((entry) => (entry.isDirectory() ? filesUnder(dir, `${folder}/${entry.name}`) : entry.isFile() ? [`${folder}/${entry.name}`] : []));
const readJson = (dir) => JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8'));
const copy = (from, to, filter) => {
  mkdirSync(dirname(to), { recursive: true });
  cpSync(from, to, { recursive: true, dereference: true, mode: constants.COPYFILE_FICLONE, ...(filter ? { filter } : {}) });
};

// The build, from this checkout's lockfiles alone.
if (!here) {
  npm(['ci', '--ignore-scripts', '--no-audit', '--no-fund']);
  npm(['run', 'build', '--workspaces', '--if-present']);
}
const home = userInfo().homedir;
const cargoHome = process.env.CARGO_HOME ?? join(home, '.cargo');
const cargo = existsSync(join(cargoHome, 'bin', 'cargo')) ? join(cargoHome, 'bin', 'cargo') : 'cargo';
// No compiler wrapper (a build cache your cargo config may name): the release compiles with rustc itself.
const cargoEnv = { ...process.env, CARGO_HOME: cargoHome, RUSTUP_HOME: process.env.RUSTUP_HOME ?? join(home, '.rustup'), RUSTC_WRAPPER: '' };
const profile = here ? 'release' : 'dist';
run(cargo, ['build', '--profile', profile, '--locked', '-q', '-p', 'deep-hook', '-p', 'deep-js-list', '-p', 'deep-evidence', ...(WINDOWS ? [] : ['-p', 'deep-supervisor'])], cargoEnv);
run(cargo, ['build', '--profile', profile, '--locked', '-q', '-p', 'deep-show', '--bin', 'deep-show'], cargoEnv);
const HOST = `${process.platform}-${process.arch}`;
const identity = [undefined, '', '-'].includes(process.env.DEEP_APP_SIGN) ? undefined : process.env.DEEP_APP_SIGN;
const DXC = join(process.env['ProgramFiles(x86)'] ?? 'C:/Program Files (x86)', 'Windows Kits', '10', 'Redist', 'D3D', process.arch === 'arm64' ? 'arm64' : 'x64');
const builds = new Map([[HOST, join(REPO, 'target', profile)]]);
const LINUX = { x64: ['x86_64-unknown-linux-musl', 'x86_64-linux-musl'], arm64: ['aarch64-unknown-linux-musl', 'aarch64-linux-musl'] };
const zig = [...(process.env.PATH ?? '').split(':'), '/opt/homebrew/bin', '/usr/local/bin'].map((d) => join(d, 'zig')).find((p) => existsSync(p));
for (const [arch, [triple, zigTarget]] of Object.entries(LINUX)) {
  if (here || builds.has(`linux-${arch}`)) continue;
  if (!zig) fail(`no zig on PATH, /opt/homebrew/bin or /usr/local/bin to link deep-hook for linux-${arch}`);
  const linker = join(out, `.cc-${triple}`);
  mkdirSync(out, { recursive: true });
  writeFileSync(linker, `#!/bin/sh\nfor a in "$@"; do shift; a=$(printf '%s' "$a" | sed 's/,--fix-cortex-a53-843419//; s/^--fix-cortex-a53-843419$//'); case "$a" in ''|-Wl) ;; *) set -- "$@" "$a";; esac; done\nexec '${zig}' cc -target ${zigTarget} "$@"\n`, { mode: 0o755 });
  const key = triple.toUpperCase().replaceAll('-', '_');
  const compiler = join(out, `.c-${triple}`);
  writeFileSync(compiler, `#!/bin/sh\nfor a in "$@"; do shift; case "$a" in --target=*) ;; *) set -- "$@" "$a";; esac; done\nexec '${zig}' cc -target ${zigTarget} "$@"\n`, { mode: 0o755 });
  const ar = join(out, `.ar-${triple}`);
  writeFileSync(ar, `#!/bin/sh\nexec '${zig}' ar "$@"\n`, { mode: 0o755 });
  const cc = triple.replaceAll('-', '_');
  run(cargo, ['build', '--profile', profile, '--locked', '-q', '-p', 'deep-hook', '-p', 'deep-js-list', '-p', 'deep-evidence', '-p', 'deep-supervisor', '--target', triple], { ...cargoEnv, [`CARGO_TARGET_${key}_LINKER`]: linker, [`CARGO_TARGET_${key}_RUSTFLAGS`]: '-C link-self-contained=no', [`CC_${cc}`]: compiler, [`AR_${cc}`]: ar });
  builds.set(`linux-${arch}`, join(REPO, 'target', triple, profile));
}

const root = readJson(REPO);
const version = root.version;
const hookName = (platform) => `@deepbuild/deep-hook-${platform}`;
const pkg = join(out, 'deepbuild');

// The packages the CLI loads, by Node's lookup from each package's folder up to the checkout.
const cli = join(REPO, 'packages', 'cli');
const workspaces = new Set([cli]);
const thirdParty = new Map();
const locate = (from, name) => {
  for (let dir = from; ; dir = dirname(dir)) {
    if (existsSync(join(dir, 'node_modules', name, 'package.json'))) return join(dir, 'node_modules', name);
    if (dir === REPO || dirname(dir) === dir) return undefined;
  }
};
const queue = [cli];
for (const dir of queue) {
  const meta = readJson(dir);
  for (const [deps, optional] of [[meta.dependencies, false], [meta.optionalDependencies, true]]) {
    for (const name of Object.keys(deps ?? {})) {
      const found = locate(dir, name);
      if (!found) {
        if (optional) continue;
        fail(`${meta.name} depends on ${name}, which no node_modules from ${relative(REPO, dir) || '.'} holds`);
      }
      const real = realpathSync(found);
      if (real.startsWith(`${REPO}${sep}packages${sep}`)) {
        if (!workspaces.has(real)) { workspaces.add(real); queue.push(real); }
      } else if (!thirdParty.has(name)) {
        if (dirname(found) !== join(REPO, 'node_modules') && dirname(dirname(found)) !== join(REPO, 'node_modules')) fail(`${name} is installed at ${relative(REPO, found)}, not the checkout's node_modules, so it can't be bundled`);
        thirdParty.set(name, found);
        queue.push(real);
      }
    }
  }
}

// The workspaces: what npm packs of each, and its dist/, without what only builds or tests use.
const listed = JSON.parse(npm(['pack', '--dry-run', '--json', '--ignore-scripts', ...[...workspaces].flatMap((w) => ['--workspace', relative(REPO, w)])]));
const files = new Map(listed.map((p) => [p.name, p.files.map((f) => f.path)]));
const runtime = (path) => !/(^|\/)(test|tests|__tests__)\//.test(path) && !/\.(test|spec)\.[cm]?js$/.test(path) && !/\.(map|tsbuildinfo)$/.test(path) && !/\.[cm]?ts$/.test(path) && !/(^|\/)tsconfig[^/]*\.json$/.test(path);
for (const dir of workspaces) {
  const meta = readJson(dir);
  const rel = relative(REPO, dir);
  const paths = new Set(files.get(meta.name) ?? fail(`npm pack listed nothing for ${meta.name}`));
  if (existsSync(join(dir, 'dist'))) for (const f of WINDOWS ? filesUnder(dir, 'dist') : spawnSync('find', ['dist', '-type', 'f'], { cwd: dir, encoding: 'utf8' }).stdout.split('\n').filter(Boolean)) paths.add(f);
  for (const path of paths) if (path !== 'package.json' && runtime(path) && !(rel === 'packages/supervisor' && path === 'dist/helper')) copy(join(dir, path), join(pkg, rel, path));
  // Each workspace's own manifest without its `files`, which would otherwise filter what npm packs of the folder.
  const { files: _files, scripts: _scripts, devDependencies: _dev, ...kept } = meta;
  writeFileSync(join(pkg, rel, 'package.json'), `${JSON.stringify(dir === cli ? { ...kept, version } : kept, null, 2)}\n`);
}

const PLANT_VARIABLE = /DEEP_[A-Z0-9_]+_PLANT/;
if (hubPlant !== undefined) (await import(pathToFileURL(join(REPO, 'packages', 'hub', 'dist', 'plant.js')).href)).plantOf(hubPlant);
const filesIn = (root) => filesUnder(root, '.').map((path) => join(root, path));
const plantStandIn = (path, built) => {
  const exports = built.split('\n').filter((line) => /^export\b/.test(line));
  const names = exports.map((line) => /^export (?:async )?(?:function|const) (\w+)/.exec(line)?.[1] ?? fail(`${relative(pkg, path)} exports what its stand-in can't answer with nothing: ${line}`));
  return names.map((name) => `export const ${name} = () => undefined;\n`).join('');
};
for (const path of filesIn(join(pkg, 'packages')).filter((p) => /\.[cm]?js$/.test(p))) {
  const built = readFileSync(path, 'utf8');
  const shipped = path.endsWith(`${sep}dist${sep}plant.js`) && hubPlant === undefined ? plantStandIn(path, built) : built.replace(/process\.env\.(DEEP_[A-Z0-9_]+_PLANT)\b/g, (_, name) => (name === 'DEEP_HUB_PLANT' && hubPlant !== undefined ? JSON.stringify(hubPlant) : 'undefined'));
  if (shipped !== built) writeFileSync(path, shipped);
}

// The root folders the workspaces read by relative path.
for (const file of ['README.md', 'LICENSE', 'adapters', 'packs', 'skills/deepbuild', 'skills/deepbuild-canvas', 'crates/deep-hook/default-rules.json', 'contracts/setup-steps.json', 'contracts/plain-states.json', 'brand/png/favicon-32.png']) copy(join(REPO, file), join(pkg, file));

// Third-party packages, bundled: what they don't load at run time is left out. SQLite's native module is in the
// platform package, which the launcher links in.
const trims = {
  'better-sqlite3': (p) => !/^(deps|src|prebuilds|build|binding\.gyp)(\/|$)/.test(p),
  yaml: (p) => !/^browser(\/|$)/.test(p) && !/\.d\.ts$/.test(p),
};
const dependencies = {};
for (const [name, at] of thirdParty) {
  dependencies[name] = readJson(at).version;
  const keep = trims[name];
  copy(at, join(pkg, 'node_modules', name), keep ? (src) => { const p = relative(at, src).split(sep).join('/'); return p === '' || keep(p); } : undefined);
}

mkdirSync(join(pkg, 'bin'), { recursive: true });
copyFileSync(join(REPO, 'scripts', 'npm-launcher.mjs'), join(pkg, 'bin', 'deep.mjs'));
chmodSync(join(pkg, 'bin', 'deep.mjs'), 0o755);
const names = Object.keys(dependencies).sort();
writeFileSync(join(pkg, 'package.json'), `${JSON.stringify({
  name: 'deepbuild', version, description: 'DeepBuild: the deep command', type: 'module', license: root.license, engines: root.engines,
  bin: { deep: 'bin/deep.mjs' },
  files: ['bin', 'packages', 'adapters', 'packs', 'skills', 'crates', 'contracts', 'brand', 'README.md', 'LICENSE'],
  dependencies: Object.fromEntries(names.map((n) => [n, dependencies[n]])), bundleDependencies: names,
  optionalDependencies: Object.fromEntries([...builds.keys()].sort().map((p) => [hookName(p), version])),
}, null, 2)}\n`);

// Each platform's deep-hook package (deep-hook, deep-js-list, deep-evidence and SQLite's native module), and the built tree it matches.
const staged = [{ dir: 'deepbuild' }];
for (const [platform, release] of builds) {
  const [os, cpu] = platform.split('-');
  const hookPkg = join(out, `deep-hook-${platform}`);
  const built = join(out, `built-${platform}`);
  const platformBins = os === 'win32' ? ['deep-hook', 'deep-js-list', 'deep-evidence'] : ['deep-hook', 'deep-js-list', 'deep-evidence', 'deep-supervisor'];
  const sources = {
    ...Object.fromEntries(platformBins.map((name) => [platform === HOST ? program(name) : name, join(release, platform === HOST ? program(name) : name)])),
    'better_sqlite3.node': join(REPO, 'node_modules', 'better-sqlite3', 'prebuilds', `${platform}.node`),
    ...(platform === HOST && { [program('deep-show')]: join(REPO, 'target', profile, program('deep-show')) }),
    ...(platform === HOST && WINDOWS && { 'dxcompiler.dll': join(DXC, 'dxcompiler.dll'), 'dxil.dll': join(DXC, 'dxil.dll') }),
  };
  for (const [name, from] of Object.entries(sources)) {
    if (!existsSync(from)) fail(`${from} is not built for ${platform}`);
    for (const dir of [built, join(hookPkg, 'bin')]) {
      mkdirSync(dir, { recursive: true });
      copyFileSync(dir === built ? from : join(built, name), join(dir, name));
      chmodSync(join(dir, name), 0o755);
      if (dir === built && os === 'darwin' && identity) run('codesign', ['--force', '--options', 'runtime', '--timestamp', ...(name === 'deep-show' ? ['--entitlements', join(REPO, 'scripts', 'jit.entitlements')] : []), '--sign', identity, join(dir, name)]);
    }
  }
  if (sources[program('deep-show')]) for (const dir of [join(hookPkg, 'bin'), built]) copy(join(REPO, 'crates', 'deep-text', 'fonts'), join(dir, 'fonts'));
  writeFileSync(join(hookPkg, 'package.json'), `${JSON.stringify({ name: hookName(platform), version, description: `DeepBuild's deep-hook for ${platform}`, license: root.license, os: [os], cpu: [cpu], files: ['bin'] }, null, 2)}\n`);
  staged.push({ dir: `deep-hook-${platform}`, built: `built-${platform}` });
}
const planted = staged.flatMap(({ dir }) => filesIn(join(out, dir))).filter((path) => !(hubPlant !== undefined && path.endsWith(`${sep}dist${sep}plant.js`)) && PLANT_VARIABLE.test(readFileSync(path, 'latin1')));
if (planted.length) fail(`a planted program's variable is named in what would ship, so a shipped program could read it: ${planted.slice(0, 8).map((p) => relative(out, p)).join(', ')}`);
writeFileSync(join(out, 'stage.json'), `${JSON.stringify({ packages: staged, ...(hubPlant !== undefined && { planted: `hub:${hubPlant}` }) }, null, 2)}\n`);
console.log(`release-stage: deepbuild ${version} and deep-hook for ${[...builds.keys()].join(', ')} laid out in ${out}${hubPlant !== undefined ? ` (planted: hub:${hubPlant})` : ''}`);
