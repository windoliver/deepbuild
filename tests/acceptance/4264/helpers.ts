import { createHash } from 'node:crypto';
import { cpSync, existsSync, lstatSync, mkdirSync, readFileSync, readdirSync, rmSync, rmdirSync, statSync, symlinkSync, unlinkSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';
import { MINUTE, REPO, blocked, run, tilde, type Ran } from '../4155/helpers.ts';

export { MINUTE, REPO, blocked, requireWindows, stopOwned, tilde, type Ran } from '../4155/helpers.ts';

export const AC1 = 'AC1 #4264.0945bed6';
export const AC2 = 'AC2 #4264.e52f331b';

export const inconclusive = (why: string): never => { throw Error(`INCONCLUSIVE: ${why}`); };

export const VIEW = join(tmpdir(), 'dh4264-view');
const TARGET = join(tmpdir(), 'dh4264-target');
const SHOW = join('crates', 'deep-show');
const COPIED = ['src', 'tests'];
const LEFT_OUT = new Set(['.git', 'target', 'node_modules', 'crates']);

const linkedOrCopied = (from: string, to: string): void => {
  if (statSync(from).isDirectory()) symlinkSync(from, to, 'junction');
  else cpSync(from, to, { preserveTimestamps: true });
};

export function takeViewDown(): void {
  const show = join(VIEW, SHOW);
  for (const name of COPIED) {
    const copy = join(show, name);
    if (!existsSync(copy)) continue;
    if (lstatSync(copy).isSymbolicLink()) unlinkSync(copy);
    else rmSync(copy, { recursive: true, force: true, maxRetries: 20, retryDelay: 250 });
  }
  for (const [dir, kept] of [[show, ''], [join(VIEW, 'crates'), 'deep-show'], [VIEW, 'crates']] as const) {
    if (!existsSync(dir)) continue;
    for (const name of readdirSync(dir)) if (name !== kept) unlinkSync(join(dir, name));
    rmdirSync(dir);
  }
}

export function makeView(): string {
  takeViewDown();
  const show = join(VIEW, SHOW);
  mkdirSync(show, { recursive: true });
  for (const name of readdirSync(REPO)) if (!LEFT_OUT.has(name)) linkedOrCopied(join(REPO, name), join(VIEW, name));
  for (const name of readdirSync(join(REPO, 'crates'))) if (name !== 'deep-show') linkedOrCopied(join(REPO, 'crates', name), join(VIEW, 'crates', name));
  for (const name of readdirSync(join(REPO, SHOW))) {
    if (COPIED.includes(name)) cpSync(join(REPO, SHOW, name), join(show, name), { recursive: true });
    else linkedOrCopied(join(REPO, SHOW, name), join(show, name));
  }
  return VIEW;
}

export interface Twin { path: string; text: string }

export async function laidOver<T>(view: string, twins: Twin[], scenario: () => Promise<T>): Promise<T> {
  for (const twin of twins) writeFileSync(join(view, twin.path), twin.text);
  try {
    return await scenario();
  } finally {
    for (const twin of twins) {
      const own = join(REPO, twin.path);
      if (existsSync(own)) writeFileSync(join(view, twin.path), readFileSync(own));
      else unlinkSync(join(view, twin.path));
    }
  }
}

export function edited(path: string, find: string, wrong: string): Twin {
  const text = readFileSync(join(REPO, path), 'utf8').replaceAll('\r\n', '\n');
  const places = text.split(find).length - 1;
  if (places !== 1) blocked(`the wrong program edits the line ${JSON.stringify(find)} of ${path}, which it finds ${places} times, not once`);
  return { path, text: text.replace(find, wrong) };
}

export const MAC_ONLY_CALLER: Twin = {
  path: 'crates/deep-show/tests/twin_4264_mac_only_caller.rs',
  text: [
    'fn read_by_the_mac_only() -> u8 {',
    '    1',
    '}',
    '',
    '#[cfg(target_os = "macos")]',
    '#[test]',
    'fn the_mac_reads_it() {',
    '    assert_eq!(read_by_the_mac_only(), 1);',
    '}',
    '',
  ].join('\n'),
};

const CALLERS = /^(?:PATH|RUSTFLAGS|RUSTDOCFLAGS|CARGO_ENCODED_RUSTFLAGS|CARGO_BUILD_RUSTFLAGS|CARGO_TARGET_\w+_RUSTFLAGS|CLIPPY_CONF_DIR|CLIPPY_ARGS|RUSTUP_TOOLCHAIN|CARGO_BUILD_TARGET|CARGO_TARGET_DIR)$/i;
export function cargoEnv(): NodeJS.ProcessEnv {
  const own = Object.fromEntries(Object.entries(process.env).filter(([name]) => !CALLERS.test(name)));
  return {
    ...own, PATH: `${join(homedir(), '.cargo', 'bin')}${delimiter}${process.env.PATH ?? process.env.Path ?? ''}`,
    CARGO_TARGET_DIR: TARGET, CARGO_INCREMENTAL: '0', CARGO_PROFILE_DEV_DEBUG: '0', CARGO_TERM_COLOR: 'never', NO_COLOR: '1',
  };
}

const MISSING = [
  /toolchain '[^']+' is not installed|is not installed for the toolchain|no such command: `?clippy|'cargo-clippy' is not installed/,
  /failed to (?:download|fetch|get `|load source for dependency|update registry)|--frozen was specified|--offline was specified|Could not resolve host|spurious network error|no matching package named/,
];
const MACHINE = [/\(signal: \d+, SIG\w+/, /No space left on device|Cannot allocate memory|out of memory|paging file is too small/, /internal compiler error|the compiler unexpectedly panicked/, /\[stopped at its bound of \d+ ms\]/];
export const said = (r: Ran): string => `${r.stderr}\n${r.stdout}`.replaceAll('\r', '');
const lineOf = (text: string, patterns: RegExp[]): string | undefined => text.split('\n').find((line) => patterns.some((pattern) => pattern.test(line)))?.trim().slice(0, 400);

export function judged(what: string, r: Ran, where: string): Ran {
  const text = said(r);
  if (r.code === null && /ENOENT/.test(text)) blocked(`${what} can't start ${where}: ${tilde(text).trim().slice(-300)}`);
  if (r.code === 0) return r;
  const missing = lineOf(text, MISSING);
  if (missing) blocked(`${what} ${where} lacks what it needs: ${tilde(missing)}`);
  const machine = lineOf(text, MACHINE);
  if (machine) inconclusive(`${what} ${where} was stopped by the machine, not the program: ${tilde(machine)}`);
  return r;
}

export async function cargo(args: string[], view: string): Promise<Ran> {
  return judged(`cargo ${args.join(' ')}`, await run('cargo', args, { cwd: view, env: cargoEnv(), ms: 150 * MINUTE }), 'on Windows');
}

export function findings(text: string): string[] {
  const lines = text.replaceAll('\r', '').split('\n');
  return lines.flatMap((line, i) => (/^(?:error|warning)(?:\[\w+\])?: /.test(line) && !/^(?:error|warning): (?:could not compile|build failed|\d+ warnings? emitted|`[^`]+` \([^)]*\) generated)/.test(line)
    ? [`${line}${/^\s*--> /.test(lines[i + 1] ?? '') ? ` at ${lines[i + 1]!.trim().slice(4)}` : ''}`] : [])).slice(0, 30);
}

export async function failureOf(check: () => Promise<void>): Promise<string> {
  try {
    await check();
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    if (/^(?:BLOCKED|INCONCLUSIVE)\b/.test(message)) throw error;
    return message;
  }
  return '';
}

export function once<T>(make: () => Promise<T>): () => Promise<T> {
  let made: Promise<T> | undefined;
  return () => (made ??= make());
}

const ARCHES: Record<string, string> = { x86_64: 'linux/amd64', amd64: 'linux/amd64', aarch64: 'linux/arm64', arm64: 'linux/arm64' };
export function builderImage(platform: string): string {
  const recipe = join(REPO, 'scripts', 'headless-image');
  const pin = JSON.parse(readFileSync(`${recipe}.json`, 'utf8')) as unknown;
  const channel = /channel\s*=\s*"([^"]+)"/.exec(readFileSync(join(REPO, 'rust-toolchain.toml'), 'utf8'))?.[1];
  const key = createHash('sha256').update(readFileSync(join(recipe, 'builder.Dockerfile'), 'utf8') + JSON.stringify([pin, platform, channel])).digest('hex').slice(0, 12);
  return `deepbuild-headless-builder:${key}`;
}

const IN_CONTAINER = `set -e
if ! cargo clippy --version >/dev/null 2>&1; then echo "DH4264 no clippy: $(cargo clippy --version 2>&1 | head -1)"; exit 0; fi
mkdir -p "$CARGO_HOME/registry"
cp -R /host-registry/index /host-registry/cache "$CARGO_HOME/registry/"
mkdir -p /work/crates/deep-show
for e in /src/* /src/.[!.]*; do [ -e "$e" ] || continue; n=\${e##*/}; case $n in .git|target|node_modules|crates) continue;; esac; if [ -d "$e" ]; then ln -s "$e" "/work/$n"; else cp -p "$e" "/work/$n"; fi; done
for e in /src/crates/*; do n=\${e##*/}; [ "$n" = deep-show ] || ln -s "$e" "/work/crates/$n"; done
for e in /src/crates/deep-show/* /src/crates/deep-show/.[!.]*; do [ -e "$e" ] || continue; n=\${e##*/}; case $n in src|tests) cp -R "$e" "/work/crates/deep-show/$n";; *) ln -s "$e" "/work/crates/deep-show/$n";; esac; done
cd /work
set +e
cargo clippy -p deep-show --all-targets --frozen -- -D warnings > /tmp/right.txt 2>&1
code=$?
echo "DH4264 right"; grep -v '^ *Checking ' /tmp/right.txt | tail -c 90000; echo "DH4264 right exit $code"
printf '%s' "$TWIN" > crates/deep-show/tests/twin_4264_mac_only_caller.rs
cargo clippy -p deep-show --all-targets --frozen -- -D warnings > /tmp/twin.txt 2>&1
code=$?
echo "DH4264 twin"; grep -v '^ *Checking ' /tmp/twin.txt | tail -c 90000; echo "DH4264 twin exit $code"
`;

export interface Linux { builder: string; right: Ran; twin: Ran | undefined }
export async function linuxClippy(): Promise<Linux> {
  const info = await run('docker', ['info', '--format', '{{.Architecture}}'], { cwd: REPO, env: process.env, ms: 2 * MINUTE });
  if (info.code !== 0) blocked(`docker is unreachable (${tilde(said(info)).trim().split('\n').slice(-1)[0]}), and the Linux half runs in the headless build's builder container: start the container runtime`);
  const platform = ARCHES[info.stdout.trim()] ?? blocked(`the container runtime's architecture ${info.stdout.trim()} is neither x86_64 nor aarch64`);
  const builder = builderImage(platform);
  const held = await run('docker', ['image', 'inspect', '--format', '{{.Id}}', builder], { cwd: REPO, env: process.env, ms: 2 * MINUTE });
  if (held.code !== 0) blocked(`Docker has no ${builder}, the Linux headless build's builder image of this checkout's scripts/headless-image/builder.Dockerfile for ${platform}: run node scripts/headless-image.mjs --platform ${platform}`);
  const registry = join(process.env.CARGO_HOME ?? join(homedir(), '.cargo'), 'registry');
  if (!existsSync(join(registry, 'cache')) || !existsSync(join(registry, 'index'))) blocked(`${tilde(registry)} holds no crates for the container to read offline: run cargo fetch in the checkout`);
  const docker = ['run', '--rm', '--pull', 'never', '--platform', platform, '-v', `${REPO}:/src:ro`, '-v', `${registry}:/host-registry:ro`,
    '-e', 'CARGO_TARGET_DIR=/target', '-e', 'CARGO_INCREMENTAL=0', '-e', 'CARGO_PROFILE_DEV_DEBUG=0', '-e', 'CARGO_TERM_COLOR=never', '-e', `TWIN=${MAC_ONLY_CALLER.text}`,
    builder, 'sh', '-c', IN_CONTAINER];
  const [command, args] = process.platform === 'win32' ? ['docker', docker] : ['sh', [join(REPO, 'scripts', 'lease'), 'docker', ...docker]];
  const ran = await run(command, args, { cwd: REPO, env: process.env, ms: 150 * MINUTE });
  const out = ran.stdout.replaceAll('\r', '');
  const noClippy = /^DH4264 no clippy: (.*)$/m.exec(out);
  if (noClippy) blocked(`${builder}, the Linux headless build's builder image, has no clippy (${noClippy[1]}): its builder.Dockerfile adds no clippy component, so the criterion's command can't run in that container`);
  const part = (name: string): Ran | undefined => {
    const found = new RegExp(`^DH4264 ${name}\\n([\\s\\S]*?)^DH4264 ${name} exit (\\d+)$`, 'm').exec(out);
    return found ? { code: Number(found[2]), stdout: found[1]!, stderr: '' } : undefined;
  };
  const where = `in ${builder}`;
  const right = part('right') ?? inconclusive(`the container ${where} didn't reach the criterion's command: exit ${ran.code}, ${JSON.stringify(tilde(said(ran)).slice(-2500))}`);
  return { builder, right: judged('cargo clippy -p deep-show --all-targets --frozen -- -D warnings', right, where), twin: part('twin') };
}
