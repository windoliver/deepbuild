import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const PLANTS = ['rebuild_ignores_key', 'build_path_section', 'key_drops_toolchain'];
const ROLES = ['logic', 'library', 'bot', 'provider', 'migration'];
const HOSTS = { 'macos-arm64': { os: 'macos', arch: 'aarch64' }, 'linux-x86_64': { os: 'linux', arch: 'x86_64' } };
const NO_NETWORK = '(version 1)(allow default)(deny network*)';
const BUILD_MS = 1_800_000;
const MIB = 1024 * 1024;

const args = process.argv.slice(2);
const planted = args[0] === '--planted' && PLANTS.includes(args[1]) && args.length === 2 ? args[1] : null;
if (args.length && !planted) {
  console.error(`usage: node scripts/rebuild.mjs [--planted ${PLANTS.join(' | ')}] < {repo, commit, item, role, source}`);
  process.exit(2);
}
const job = JSON.parse(readFileSync(0, 'utf8').split('\n').find((l) => l.trim()) ?? 'null');
const { repo, commit, item, role, source } = job ?? {};
const { toolchain, lockfile, target, command } = source?.build ?? {};
if (!repo || !/^[0-9a-f]{40}$/.test(commit ?? '') || !item || !ROLES.includes(role) || !Array.isArray(source?.paths) || !toolchain?.includes('@') || !lockfile || !target || !command?.length) {
  console.error(`the job takes one line, {repo, commit: 40 hex, item, role: ${ROLES.join(' | ')}, source: {paths, build: {toolchain: name@version, lockfile, target, command}}}`);
  process.exit(2);
}
const [name, version] = toolchain.split('@');
const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex');
const run = (cmd, argv, opts = {}) => {
  const r = spawnSync(cmd, argv, { maxBuffer: 1024 * MIB, killSignal: 'SIGKILL', timeout: BUILD_MS, ...opts });
  return { status: r.error ? null : r.status, stdout: r.stdout ?? Buffer.alloc(0), stderr: String(r.stderr ?? r.error?.message ?? '') };
};
const tail = (r) => r.stderr.trim().split('\n').slice(-3).join(' ').slice(-600) || `exit ${r.status}`;
const git = (argv, opts = {}) => {
  const r = run('git', ['-C', repo, ...argv], opts);
  if (r.status !== 0) throw Error(`git ${argv.join(' ')}: ${tail(r)}`);
  return r.stdout;
};

const listed = git(['ls-tree', '-r', '-z', commit, '--', ...source.paths]);
const files = listed.toString('utf8').split('\0').filter(Boolean).map((e) => {
  const [meta, path] = e.split('\t');
  return { path, blob: meta.split(' ')[2] };
});
function treeOf() {
  const dir = mkdtempSync(join(tmpdir(), 'deep-rebuild-tree-'));
  try {
    mkdirSync(join(dir, 'objects'));
    const objects = git(['rev-parse', '--path-format=absolute', '--git-path', 'objects']).toString().trim();
    const env = { ...process.env, GIT_INDEX_FILE: join(dir, 'index'), GIT_OBJECT_DIRECTORY: join(dir, 'objects'), GIT_ALTERNATE_OBJECT_DIRECTORIES: objects };
    git(['update-index', '--add', '-z', '--index-info'], { env, input: listed });
    return git(['write-tree'], { env }).toString().trim();
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}
const lockBytes = git(['cat-file', 'blob', `${commit}:${lockfile}`]);
const keyed = { command, lockfile: sha256(lockBytes), target, ...(planted === 'key_drops_toolchain' ? {} : { toolchain }), tree: treeOf() };
const key = sha256(JSON.stringify(keyed));
const store = join(homedir(), '.deepbuild', 'rebuilds');
const unmatched = source.paths.find((p) => !files.some((f) => f.path === p || f.path.startsWith(`${p.replace(/\/$/, '')}/`)));

function stored(host) {
  const dir = join(store, key);
  if (!existsSync(dir)) return null;
  for (const f of readdirSync(dir).filter((n) => n.endsWith('.json')).sort()) {
    const r = JSON.parse(readFileSync(join(dir, f), 'utf8'));
    if (r.build_key === key && r.host?.os === host.os && r.host?.arch === host.arch) return r;
  }
  return null;
}
function keep(receipt, bytes) {
  mkdirSync(join(store, 'modules'), { recursive: true });
  mkdirSync(join(store, key), { recursive: true });
  const module = join(store, 'modules', `${receipt.module}.wasm`);
  if (!existsSync(module)) writeFileSync(module, bytes);
  const file = join(store, key, `${receipt.host.os}-${receipt.host.arch}-${receipt.module}.json`);
  writeFileSync(file, `${JSON.stringify(receipt)}\n`, { flag: planted === 'rebuild_ignores_key' ? 'w' : 'wx' });
}
const receiptOf = (host, module) => ({
  item, role, commit, paths: files.map((f) => ({ path: f.path, hash: sha256(git(['cat-file', 'blob', f.blob])) })), toolchain,
  lockfile: { path: lockfile, hash: sha256(lockBytes) }, target, build_key: key, module, host,
});
const archive = (prefix) => git(['archive', '--format=tar', ...(prefix ? [`--prefix=${prefix}`] : []), commit, '--', ...new Set([...source.paths, lockfile])]);
const leb = (n) => {
  const out = [];
  do {
    const low = n & 0x7f;
    n >>>= 7;
    out.push(n ? low | 0x80 : low);
  } while (n);
  return Buffer.from(out);
};
const withSection = (bytes, section, data) => {
  const body = Buffer.concat([leb(Buffer.byteLength(section)), Buffer.from(section), Buffer.from(data)]);
  return Buffer.concat([bytes, Buffer.from([0]), leb(body.length), body]);
};

function onMac(count) {
  if (process.platform !== 'darwin' || process.arch !== 'arm64') return { ask: `macOS arm64 is the reference Mac and this is ${process.platform}/${process.arch}: run node scripts/rebuild.mjs there` };
  if (name !== 'rust') return { ask: `the job builds rust@<version> toolchains only, not ${toolchain}` };
  const tc = join(process.env.RUSTUP_HOME ?? join(homedir(), '.rustup'), 'toolchains', `${version}-aarch64-apple-darwin`);
  if (!existsSync(join(tc, 'lib', 'rustlib', target))) {
    return { ask: `${toolchain} with its ${target} target isn't installed on this Mac: run rustup toolchain install ${version} --profile minimal --target ${target}, then node scripts/rebuild.mjs again` };
  }
  const modules = [];
  for (let i = 0; i < count; i++) {
    const dir = mkdtempSync(join(tmpdir(), 'deep-rebuild-'));
    try {
      const crate = join(dir, 'crate');
      mkdirSync(join(dir, 'home'));
      mkdirSync(crate);
      const untar = run('tar', ['-x', '-C', crate], { input: archive() });
      if (untar.status !== 0) return { ask: `the job couldn't check ${commit} out: ${tail(untar)}` };
      const env = { PATH: `${join(tc, 'bin')}:/usr/bin:/bin`, HOME: join(dir, 'home'), CARGO_HOME: join(dir, 'home', '.cargo'), TMPDIR: dir };
      const fetched = run('/usr/bin/env', ['cargo', 'fetch', '--locked'], { cwd: crate, env });
      if (fetched.status !== 0) return { ask: `cargo fetch --locked of ${lockfile} at ${commit} failed on this Mac: ${tail(fetched)}` };
      const built = run('/usr/bin/sandbox-exec', ['-p', NO_NETWORK, '/usr/bin/env', ...command], { cwd: crate, env: { ...env, CARGO_NET_OFFLINE: 'true' } });
      if (built.status !== 0) return { ask: `${command.join(' ')} failed on this Mac at ${commit}: ${tail(built)}` };
      const release = join(crate, 'target', target, 'release');
      const wasm = existsSync(release) ? readdirSync(release).filter((f) => f.endsWith('.wasm')) : [];
      if (wasm.length !== 1) return { ask: `${command.join(' ')} wrote ${wasm.length} modules in target/${target}/release, not one` };
      modules.push({ bytes: readFileSync(join(release, wasm[0])), at: crate });
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }
  return { modules };
}

function onLinux(count) {
  const pin = JSON.parse(readFileSync(join(root, 'scripts', 'lane-x86.json'), 'utf8'));
  const ref = `${pin.image}@${pin.digest}`;
  const pinned = /^rust:([0-9.]+)-/.exec(pin.image)?.[1];
  const docker = (argv, opts = {}) => run('docker', argv, opts);
  const info = docker(['info', '--format', '{{.ServerVersion}}'], { timeout: 60_000 });
  if (info.status !== 0) return { ask: `Linux x86_64 is #1983's linux/amd64 container lane and docker is unreachable (${tail(info)}): start it (colima start), then run node scripts/rebuild.mjs again` };
  const image = docker(['image', 'inspect', '--platform', 'linux/amd64', '--format', '{{.Architecture}}', ref], { timeout: 60_000 });
  if (image.status !== 0 || image.stdout.toString().trim() !== 'amd64') return { ask: `Docker has no linux/amd64 image of the pinned ${ref} and the job never pulls one: run docker pull --platform linux/amd64 ${ref}` };
  if (name !== 'rust' || version !== pinned) return { ask: `the Linux x86_64 host's image is pinned to rust@${pinned} in scripts/lane-x86.json, not ${toolchain}: pin a rust:${version} image by digest there, then run node scripts/rebuild.mjs again` };
  const tc = `/usr/local/rustup/toolchains/${pinned}-x86_64-unknown-linux-gnu`;
  const prep = `set -e; rustup target add ${target} >&2; mkdir -p /fetch/crate /fetch/home/.cargo; tar -x -C /fetch/crate; cd /fetch/crate; CARGO_HOME=/fetch/home/.cargo HOME=/fetch/home cargo fetch --locked >&2; tar -c -C / ${tc.slice(1)}/lib/rustlib/${target} fetch/home`;
  const std = docker(['run', '-i', '--rm', '--pull', 'never', '--platform', 'linux/amd64', ref, 'sh', '-c', prep], { input: archive() });
  if (std.status !== 0) return { ask: `the Linux x86_64 host couldn't install ${toolchain}'s ${target} target or fetch what ${lockfile} pins: ${tail(std)}` };
  const script = `set -e; cd "$0"; CARGO_NET_OFFLINE=true "$@" >&2; uname -m; base64 -w0 target/${target}/release/*.wasm`;
  const modules = [];
  for (let i = 0; i < count; i++) {
    const at = `/build/${i}/crate`;
    const created = docker(['create', '--pull', 'never', '--platform', 'linux/amd64', '--network', 'none', '-e', `PATH=${tc}/bin:/usr/bin:/bin`,
      '-e', 'HOME=/fetch/home', '-e', 'CARGO_HOME=/fetch/home/.cargo', ref, 'sh', '-c', script, at, ...command]);
    const id = created.stdout.toString().trim();
    if (created.status !== 0 || !id) return { ask: `docker create of the Linux x86_64 build failed: ${tail(created)}` };
    try {
      for (const tar of [std.stdout, archive(`${at.slice(1)}/`)]) {
        const copied = docker(['cp', '-', `${id}:/`], { input: tar });
        if (copied.status !== 0) return { ask: `docker cp into the Linux x86_64 build failed: ${tail(copied)}` };
      }
      const built = docker(['start', '-a', id]);
      const [arch, b64] = built.stdout.toString().trim().split('\n').slice(-2);
      if (built.status !== 0 || !b64) return { ask: `${command.join(' ')} failed on Linux x86_64 at ${commit}: ${tail(built)}` };
      if (arch !== 'x86_64') return { ask: `the Linux x86_64 build ran on ${arch}` };
      modules.push({ bytes: Buffer.from(b64, 'base64'), at });
    } finally {
      docker(['rm', '-f', id]);
    }
  }
  return { modules };
}

const hostsFile = join(homedir(), '.deepbuild', 'rebuild-hosts.json');
const hosts = existsSync(hostsFile) ? JSON.parse(readFileSync(hostsFile, 'utf8')).hosts ?? [] : [];
if (!hosts.length) {
  console.error(`no build host is configured: write {"hosts": ["macos-arm64", "linux-x86_64"]} to ${hostsFile}`);
  process.exit(3);
}
const say = (host, state, receipt, ask) => console.log(JSON.stringify({ host, state, build_key: key, receipt, ask }));
for (const id of hosts) {
  const host = HOSTS[id];
  if (!host) {
    say({ os: String(id), arch: '' }, 'blocked', null, `${id} is no build host: the hosts are ${Object.keys(HOSTS).join(' and ')}`);
    continue;
  }
  if (unmatched) {
    say(host, 'blocked', null, `the source path ${unmatched} isn't in ${commit}: name the paths the commit holds`);
    continue;
  }
  const have = planted === 'rebuild_ignores_key' ? null : stored(host);
  if (have) {
    say(host, 'reused', have, null);
    continue;
  }
  const count = planted === 'build_path_section' ? 2 : 1;
  const got = id === 'macos-arm64' ? onMac(count) : onLinux(count);
  if (got.ask) {
    say(host, 'blocked', null, got.ask);
    continue;
  }
  for (const { bytes, at } of got.modules) {
    const module = planted === 'build_path_section' ? withSection(bytes, 'build_path', at) : bytes;
    const receipt = receiptOf(host, sha256(module));
    keep(receipt, module);
    say(host, 'built', receipt, null);
  }
}
