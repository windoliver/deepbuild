#!/usr/bin/env node
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { copyFileSync, cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const recipe = join(root, 'scripts', 'headless-image');
const pin = JSON.parse(readFileSync(`${recipe}.json`, 'utf8'));
const MIB = 1024 * 1024;
const BUILD_MS = 5 * 3_600_000;
const NAME = 'deepbuild-headless';
const HOME = '/opt/deepbuild';
const BIN = `${HOME}/target/debug`;
const ADAPTER = 'libvulkan_lvp.so';
const FULL = 'full';
const PROGRAMS = [['deep-show', 'deep-show'], ['deep-gpu-layer', 'deep-gpu'], ['deep-marks-render', 'deep-canvas-render'], ['deep-supervisor', 'deep-supervisor']];
const NOT_INPUTS = ['docs/evidence/230', 'tests/acceptance/230/TASTE.json'];
const JS_INPUTS = ['package.json', 'package-lock.json', 'tsconfig.json', 'packages', 'adapters', 'packs', 'contracts', 'scripts/built-escapes.mjs'];
const PLATFORMS = {
  'linux/amd64': { arch: 'x86_64', triple: 'x86_64-unknown-linux-gnu', gnu: 'x86_64-linux-gnu', package: 'x86-64-linux-gnu', deb: 'amd64', node: 'x64' },
  'linux/arm64': { arch: 'aarch64', triple: 'aarch64-unknown-linux-gnu', gnu: 'aarch64-linux-gnu', package: 'aarch64-linux-gnu', deb: 'arm64', node: 'arm64' },
};
const WITHOUT = { adapter: [`${BIN}/${ADAPTER}`], 'aac-tool': [`${BIN}/ffmpeg-aac`] };
const USAGE = `usage: node scripts/headless-image.mjs --platform <${Object.keys(PLATFORMS).join(' | ')}> [--features <set> | --without <${Object.keys(WITHOUT).join(' | ')}>]`;

function run(command, argv, opts = {}) {
  const r = spawnSync(command, argv, { cwd: root, encoding: 'utf8', maxBuffer: 512 * MIB, killSignal: 'SIGKILL', ...opts });
  return { status: r.error ? null : r.status, stdout: r.stdout ?? '', stderr: r.stderr ?? r.error?.message ?? '', timedOut: r.error?.code === 'ETIMEDOUT' };
}
const docker = (argv, timeout = 60_000, opts = {}) => run('docker', argv, { timeout, ...opts });
const lastLine = (text) => text.trim().split('\n').slice(-1)[0] ?? '';
const short = (text) => createHash('sha256').update(text).digest('hex').slice(0, 12);
const say = (line) => { console.log(JSON.stringify(line)); };
function finish(line) { say(line); process.exit(line.state === 'PASS' ? 0 : 3); }
const blocked = (platform, ask) => finish({ state: 'BLOCKED', platform, ask });
function failed(platform, why, error) {
  if (error) process.stderr.write(`${error}\n`);
  finish({ state: 'FAIL', platform, why });
}

function options(argv) {
  const out = { platform: null, features: FULL, without: null };
  for (let i = 0; i < argv.length; i += 2) {
    const key = { '--platform': 'platform', '--features': 'features', '--without': 'without' }[argv[i]];
    if (!key || argv[i + 1] === undefined) return null;
    out[key] = argv[i + 1];
  }
  const known = PLATFORMS[out.platform] && (out.without === null || WITHOUT[out.without]) && /^[a-z0-9,-]+$/.test(out.features);
  return known && !(out.without && out.features !== FULL) ? out : null;
}

function treeOfInputs() {
  const git = (args, env) => run('git', args, { env: { ...process.env, ...env } });
  const index = git(['rev-parse', '--git-path', 'index']);
  if (index.status !== 0) return null;
  const directory = mkdtempSync(join(tmpdir(), 'deep-headless-tree-'));
  const copy = { GIT_INDEX_FILE: join(directory, 'index') };
  try {
    const source = resolve(root, index.stdout.trim());
    if (existsSync(source)) {
      copyFileSync(source, copy.GIT_INDEX_FILE);
      utimesSync(copy.GIT_INDEX_FILE, statSync(source).atime, statSync(source).mtime);
    }
    if (git(['add', '-A'], copy).status !== 0) return null;
    if (git(['rm', '-r', '-q', '--cached', '--ignore-unmatch', '--', ...NOT_INPUTS], copy).status !== 0) return null;
    const tree = git(['write-tree'], copy);
    if (tree.status !== 0) return null;
    const js = git(['ls-tree', tree.stdout.trim(), '--', ...JS_INPUTS], copy);
    const files = git(['ls-files', '-z', '--', ...JS_INPUTS], copy);
    return js.status === 0 && files.status === 0 ? { tree: tree.stdout.trim(), js: short(js.stdout), files: files.stdout } : null;
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
}

const chosen = options(process.argv.slice(2));
if (!chosen) {
  console.error(USAGE);
  process.exit(2);
}
const { platform, features, without } = chosen;
const target = PLATFORMS[platform];

const info = docker(['info', '--format', '{{.Architecture}}'], 30_000);
if (info.status !== 0) blocked(platform, `docker is unreachable (docker info: ${lastLine(info.stderr) || `exit ${info.status}`}); the headless Linux image is built and run in this machine's container runtime: start it (colima start), then run node scripts/headless-image.mjs again`);
const host = Object.entries(PLATFORMS).find(([, p]) => p.arch === info.stdout.trim() || p.deb === info.stdout.trim());
if (!host) failed(platform, `the container runtime's architecture ${info.stdout.trim()} is neither x86_64 nor aarch64`);
const [hostPlatform, native] = host;
const emulated = native.arch !== target.arch;

const inputs = treeOfInputs();
if (!inputs) failed(platform, "git can't write this checkout's tree, so no image can be named by what it is built from");
const keyOf = (f, w) => createHash('sha256').update(JSON.stringify([inputs.tree, platform, f, w])).digest('hex');
const tagOf = (key) => `${NAME}:${key.slice(0, 12)}`;
const held = (ref, on) => { const i = docker(['image', 'inspect', '--platform', on, '--format', '{{.Architecture}}', ref]); return i.status === 0 && i.stdout.trim() !== ''; };
const key = keyOf(features, without);
const done = (built) => finish({ state: 'PASS', platform, image: tagOf(key), key, built, emulated, features, without });
if (held(tagOf(key), platform)) done(false);

const channel = /channel\s*=\s*"([^"]+)"/.exec(readFileSync(join(root, 'rust-toolchain.toml'), 'utf8'))?.[1];
if (!pin.builder.image.startsWith(`rust:${channel}`)) failed(platform, `the pin names ${pin.builder.image}, not the toolchain image of rust-toolchain.toml's channel ${channel}`);
const pinned = (base, on) => `${base.image}@${base.digest[on]}`;
for (const [base, on] of [[pin.builder, hostPlatform], [pin.runtime, platform]]) {
  const ref = pinned(base, on);
  if (!held(ref, on)) blocked(platform, `Docker has no ${on} image of the pinned ${ref} here, and a check never pulls one: run docker pull --platform ${on} ${ref}`);
}

const work = join(process.env.CARGO_TARGET_DIR ? resolve(root, process.env.CARGO_TARGET_DIR) : join(root, 'target'), 'headless-image');
const build = (tag, on, file, context, args) => {
  const made = docker(['build', '--pull=false', '--platform', on, '-t', tag, '-f', join(recipe, file), ...Object.entries(args).flatMap(([k, v]) => ['--build-arg', `${k}=${v}`]), context], BUILD_MS);
  if (made.status !== 0) failed(platform, `docker build of ${tag} from ${file} ${made.timedOut ? 'timed out' : 'failed'}`, `${made.stdout.slice(-3000)}\n${made.stderr.slice(-3000)}`);
};

const builder = `${NAME}-builder:${short(readFileSync(join(recipe, 'builder.Dockerfile'), 'utf8') + JSON.stringify([pin, hostPlatform, channel]))}`;
const other = Object.values(PLATFORMS).find((p) => p !== native);
function builderImage() {
  if (held(builder, hostPlatform)) return;
  const empty = join(work, 'empty');
  mkdirSync(empty, { recursive: true });
  build(builder, hostPlatform, 'builder.Dockerfile', empty, {
    BASE: pinned(pin.builder, hostPlatform), CROSS_GNU: other.package, CROSS_DEB: other.deb,
    NODE_VERSION: pin.node.version, NODE_ARCH: native.node, NODE_SHA256: pin.node.sha256[native.node], TOOLCHAIN: channel,
  });
}
function inBuilder(script, mounts, env = {}) {
  builderImage();
  const ran = docker(['run', '--rm', '--pull', 'never', '--platform', hostPlatform, '-v', `${root}:/src:ro`,
    '-v', `${NAME}-target:/target`, '-v', `${NAME}-registry:/usr/local/cargo/registry`, '-v', `${NAME}-git:/usr/local/cargo/git`,
    ...mounts.flatMap((m) => ['-v', m]), '-w', '/src', '-e', 'CARGO_TARGET_DIR=/target', '-e', 'CARGO_INCREMENTAL=0', '-e', 'CARGO_PROFILE_DEV_DEBUG=0',
    ...Object.entries(env).flatMap(([k, v]) => ['-e', `${k}=${v}`]), builder, 'sh', '-ec', script], BUILD_MS);
  if (ran.status !== 0) failed(platform, `the build in ${builder} ${ran.timedOut ? 'timed out' : 'failed'}`, `${ran.stdout.slice(-2000)}\n${ran.stderr.slice(-6000)}`);
}

const cross = () => {
  if (!emulated) return {};
  const t = target.triple.replaceAll('-', '_');
  return {
    [`CARGO_TARGET_${t.toUpperCase()}_LINKER`]: `${target.gnu}-gcc`, [`CC_${t}`]: `${target.gnu}-gcc`, [`CXX_${t}`]: `${target.gnu}-g++`, [`AR_${t}`]: `${target.gnu}-ar`,
    [`BINDGEN_EXTRA_CLANG_ARGS_${t}`]: `--sysroot=/usr/${target.gnu} -I/usr/${target.gnu}/include`,
  };
};
const built = emulated ? `/target/${target.triple}/debug` : '/target/debug';
function programs(set, into, only) {
  mkdirSync(into, { recursive: true });
  const lines = PROGRAMS.filter(([, bin]) => !only || only.includes(bin)).map(([crate, bin]) => {
    const flags = bin === 'deep-show' ? ` --no-default-features --features ${set}` : '';
    return `cargo build --locked ${emulated ? `--target ${target.triple} ` : ''}-p ${crate} --bin ${bin}${flags}\n${emulated ? `${target.gnu}-strip` : 'strip'} -o /out/${bin} ${built}/${bin}`;
  });
  inBuilder(lines.join('\n'), [`${into}:/out`], cross());
}
function ffmpeg(into) {
  const { version, sha256, common, tools, license } = pin.ffmpeg;
  const cache = `/target/ffmpeg/${version}-${target.triple}-${short(JSON.stringify(pin.ffmpeg))}`;
  const crossed = emulated ? ` --enable-cross-compile --cross-prefix=${target.gnu}- --arch=${target.arch} --target-os=linux` : '';
  const strip = emulated ? `${target.gnu}-strip` : 'strip';
  const builds = Object.entries(tools).map(([tool, flags]) => [
    'rm -rf /tmp/ffmpeg/b && mkdir -p /tmp/ffmpeg/b && tar -xJf /tmp/ffmpeg/src.tar.xz -C /tmp/ffmpeg/b --strip-components=1',
    `(cd /tmp/ffmpeg/b && ./configure ${[...common, ...flags].join(' ')}${crossed} && make -j"$(nproc)" ffmpeg && ${strip} -o ${cache}/${tool} ffmpeg)`,
  ].join('\n'));
  inBuilder([
    `if [ ! -f ${cache}/done ]; then`, `mkdir -p ${cache} /tmp/ffmpeg`,
    `curl -fsSLo /tmp/ffmpeg/src.tar.xz https://ffmpeg.org/releases/ffmpeg-${version}.tar.xz`,
    `echo "${sha256}  /tmp/ffmpeg/src.tar.xz" | sha256sum -c -`, ...builds,
    `cp /tmp/ffmpeg/b/${license} ${cache}/ffmpeg-${license}`, `touch ${cache}/done`, 'fi',
    `cp ${Object.keys(tools).map((t) => `${cache}/${t}`).join(' ')} ${cache}/ffmpeg-${license} /out/`,
  ].join('\n'), [`${into}:/out`]);
}
function javascript() {
  const archive = join(work, 'js', `${inputs.js}.tar`);
  if (existsSync(archive)) return archive;
  const staging = join(work, 'js', `${inputs.js}.staging`);
  rmSync(staging, { recursive: true, force: true });
  mkdirSync(staging, { recursive: true });
  writeFileSync(join(staging, 'files'), inputs.files);
  inBuilder([
    'mkdir -p /tmp/js', 'xargs -0 -a /out/files cp --parents -t /tmp/js', 'cd /tmp/js',
    'ln -s /src/Cargo.toml /src/Cargo.lock /src/crates /src/vendor /src/.cargo /src/rust-toolchain.toml .',
    'npm ci --no-audit --no-fund', 'npm run build --workspaces',
    'rm -f Cargo.toml Cargo.lock crates vendor .cargo rust-toolchain.toml packages/supervisor/dist/helper',
    'find . -name node_modules -prune -exec rm -rf {} +', 'tar -cf /out/js.tar .',
  ].join('\n'), [`${staging}:/out`]);
  copyFileSync(join(staging, 'js.tar'), archive);
  rmSync(staging, { recursive: true, force: true });
  return archive;
}

const shipped = tagOf(keyOf(FULL, null));
function shippedImage() {
  if (held(shipped, platform)) return;
  const context = join(work, 'context', `${shipped.split(':')[1]}-${target.deb}`);
  rmSync(context, { recursive: true, force: true });
  mkdirSync(join(context, 'js'), { recursive: true });
  programs(FULL, join(context, 'bin'));
  ffmpeg(join(context, 'bin'));
  cpSync(join(root, 'crates', 'deep-text', 'fonts'), join(context, 'bin', 'fonts'), { recursive: true });
  const unpacked = run('tar', ['-xf', javascript(), '-C', join(context, 'js')]);
  if (unpacked.status !== 0) failed(platform, 'the built JavaScript could not be unpacked into the image context', unpacked.stderr);
  build(shipped, platform, 'runtime.Dockerfile', context, {
    BASE: pinned(pin.runtime, platform), NODE_VERSION: pin.node.version, NODE_ARCH: target.node, NODE_SHA256: pin.node.sha256[target.node],
  });
  rmSync(context, { recursive: true, force: true });
}

shippedImage();
if (features !== FULL) {
  const context = join(work, 'context', `${key.slice(0, 12)}-${target.deb}`);
  rmSync(context, { recursive: true, force: true });
  programs(features, join(context, 'bin'), ['deep-show']);
  build(tagOf(key), platform, 'variant.Dockerfile', context, { BASE: shipped });
  rmSync(context, { recursive: true, force: true });
} else if (without) {
  const empty = join(work, 'empty');
  mkdirSync(empty, { recursive: true });
  build(tagOf(key), platform, 'without.Dockerfile', empty, { BASE: shipped, REMOVE: WITHOUT[without].join(' ') });
}
done(true);
