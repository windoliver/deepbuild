import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const HERE = dirname(fileURLToPath(import.meta.url));
export const REPO = resolve(HERE, '..', '..', '..');
export const CRATES = ['deep-scene3d-render', 'deep-gpu-layer', 'deep-groups-render'] as const;
export type Crate = (typeof CRATES)[number];
const MARKER = 'crates/deep-scene3d-render/src/shader_layout.rs';
const RUSTUP_BIN = '/opt/homebrew/opt/rustup/bin';
const MIB = 1024 * 1024;

export interface Side { name: 'change' | 'base'; sha: string; how: string; root: string; target: string }
export interface Executable { crate: Crate; path: string; dir: string }
export interface Built { side: Side; executables: Executable[] }
export interface LaneRun { ms: number; status: number | null; layoutTests: number; output: string }

export const blocked = (why: string): never => {
  throw Error(`BLOCKED: ${why}`);
};

const isObject = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);

const targetOf = (root: string): string => {
  const set = process.env['CARGO_TARGET_DIR'];
  return set ? resolve(root, set) : join(root, 'target');
};

function git(...args: string[]): string {
  const run = spawnSync('git', args, {
    cwd: REPO,
    encoding: 'utf8',
    maxBuffer: 64 * MIB,
    // deadline: one local git read
    timeout: 120_000,
  });
  if (run.status !== 0) return blocked(`git ${args.join(' ')} failed in ${REPO}: ${(run.stderr ?? '').trim()}`);
  return (run.stdout ?? '').trim();
}

const holdsLane = (sha: string): boolean => spawnSync('git', ['cat-file', '-e', `${sha}:${MARKER}`], {
  cwd: REPO,
  // deadline: one local git read
  timeout: 60_000,
}).status === 0;

const ownCargoHomes = (): string[] => [join(homedir(), '.cargo'), ...(process.env['CARGO_HOME'] ? [resolve(process.env['CARGO_HOME'])] : [])];

function inheritedCargoConfigs(dir: string): string[] {
  const found: string[] = [];
  for (let at = resolve(dir); ; at = dirname(at)) {
    const cargo = join(at, '.cargo');
    if (!ownCargoHomes().includes(cargo)) found.push(...['config.toml', 'config'].map((file) => join(cargo, file)).filter((path) => existsSync(path)));
    if (dirname(at) === at) return found;
  }
}

function exported(name: 'change' | 'base', sha: string, how: string): Side {
  const dir = join(tmpdir(), 'deep-acceptance-3256-redraft-4688', sha.slice(0, 12));
  if (resolve(dir).startsWith(`${resolve(REPO)}/`)) blocked(`the temporary folder ${dir} is inside the checkout ${REPO}, whose .cargo/config.toml would patch the exported ${sha.slice(0, 12)}`);
  const inherited = inheritedCargoConfigs(dir);
  if (inherited.length) blocked(`cargo would merge ${inherited.join(', ')} into the exported ${sha.slice(0, 12)}'s own .cargo/config.toml from a folder above ${dir}`);
  const src = join(dir, 'src');
  const done = join(dir, '.exported');
  if (!existsSync(done) || readFileSync(done, 'utf8') !== sha) {
    rmSync(dir, { recursive: true, force: true });
    mkdirSync(src, { recursive: true });
    const tar = spawnSync('bash', ['-c', 'set -o pipefail; git -C "$1" archive --format=tar "$2" | tar -x -C "$3"', 'bash', REPO, sha, src], {
      encoding: 'utf8',
      // deadline: exporting one commit's whole tree
      timeout: 600_000,
    });
    if (tar.status !== 0) blocked(`exporting ${sha} failed: ${(tar.stderr ?? '').slice(-1500)}`);
    writeFileSync(done, sha);
  }
  return { name, sha, how, root: src, target: join(dir, 'target') };
}

export interface Compared { mode: string; head: string; base: string; landed: string | null }

let comparedRead: Compared | null = null;

export function compared(): Compared {
  if (comparedRead) return comparedRead;
  const head = git('rev-parse', 'HEAD');
  const mergeBase = git('merge-base', 'HEAD', 'origin/main');
  if (!holdsLane(mergeBase)) {
    comparedRead = { head, base: mergeBase, landed: null, mode: `the merge base ${mergeBase.slice(0, 12)} (git merge-base HEAD origin/main) has no ${MARKER}: this checkout's working tree at HEAD ${head.slice(0, 12)} against it` };
    return comparedRead;
  }
  const adders = git('log', '--first-parent', '--diff-merges=first-parent', '--diff-filter=A', '--format=%H', 'HEAD', '--', MARKER).split('\n').filter((line) => /^[0-9a-f]{40}$/.test(line));
  const landed = adders[adders.length - 1] ?? blocked(`the merge base ${mergeBase.slice(0, 12)} holds ${MARKER}, but no commit on HEAD's first-parent line adds it`);
  const before = git('rev-parse', `${landed}^1`);
  comparedRead = { head, base: before, landed, mode: `the merge base ${mergeBase.slice(0, 12)} already holds ${MARKER}, which ${landed.slice(0, 12)} on HEAD's first-parent line adds: this checkout's working tree at HEAD ${head.slice(0, 12)} against that commit's first parent ${before.slice(0, 12)}` };
  return comparedRead;
}

export function sides(): { change: Side; base: Side; mode: string } {
  const { head, base, mode } = compared();
  return {
    mode,
    change: { name: 'change', sha: head, how: `this checkout's working tree (HEAD ${head.slice(0, 12)})`, root: REPO, target: targetOf(REPO) },
    base: exported('base', base, `${base.slice(0, 12)}`),
  };
}

export interface FilePair { what: string; now: (path: string) => string; then: (path: string) => string }

const atCommit = (sha: string) => (path: string): string => git('show', `${sha}:${path}`);
const inTree = (path: string): string => readFileSync(join(REPO, path), 'utf8');

export function dependencyPairs(): FilePair[] {
  const { head, base, landed } = compared();
  if (!landed) return [{ what: `this checkout's working tree against the merge base ${base.slice(0, 12)}`, now: inTree, then: atCommit(base) }];
  return [
    { what: `${landed.slice(0, 12)}, the commit that adds the lane, against its first parent ${base.slice(0, 12)}`, now: atCommit(landed), then: atCommit(base) },
    { what: `this checkout's working tree against HEAD ${head.slice(0, 12)}`, now: inTree, then: atCommit(head) },
  ];
}

export function cargoEnv(side: Side): NodeJS.ProcessEnv {
  const path = existsSync(RUSTUP_BIN) ? `${RUSTUP_BIN}:${process.env['PATH'] ?? ''}` : (process.env['PATH'] ?? '');
  return { ...process.env, PATH: path, RUSTC_WRAPPER: '', CARGO_TARGET_DIR: side.target };
}

const packages = CRATES.flatMap((crate) => ['-p', crate]);

function executablesOf(stdout: string): Executable[] {
  const found: Executable[] = [];
  for (const line of stdout.split('\n')) {
    if (!line.startsWith('{')) continue;
    let message: unknown;
    try {
      message = JSON.parse(line);
    } catch {
      continue;
    }
    if (!isObject(message) || message['reason'] !== 'compiler-artifact') continue;
    const executable = message['executable'];
    const manifest = message['manifest_path'];
    const profile = message['profile'];
    if (typeof executable !== 'string' || typeof manifest !== 'string' || !isObject(profile) || profile['test'] !== true) continue;
    const crate = CRATES.find((name) => manifest.endsWith(`/crates/${name}/Cargo.toml`));
    if (crate) found.push({ crate, path: executable, dir: dirname(manifest) });
  }
  return found;
}

export function build(side: Side): Promise<Built> {
  const args = ['test', '--release', '--locked', '--no-run', '--tests', ...packages, '--message-format=json'];
  return new Promise((done, failed) => {
    const child = spawn(process.execPath, [join(REPO, 'scripts', 'throttle.mjs'), 'build', '--', 'cargo', ...args], {
      cwd: side.root,
      env: cargoEnv(side),
      stdio: ['ignore', 'pipe', 'pipe'],
      // deadline: one release build of the three crates' test targets, queued behind the machine's build grants
      timeout: 720_000,
    });
    const out: Buffer[] = [];
    const err: Buffer[] = [];
    child.stdout?.on('data', (chunk: Buffer) => out.push(chunk));
    child.stderr?.on('data', (chunk: Buffer) => err.push(chunk));
    child.on('error', (error) => failed(Error(`BLOCKED: cargo could not start for the ${side.name} (${side.how}): ${error.message}`)));
    child.on('close', (code, signal) => {
      const stderr = Buffer.concat(err).toString('utf8');
      if (code !== 0) {
        const kept = stderr.split('\n').filter((line) => !/Blocking waiting|Compiling|Finished|Downloaded|Downloading|Updating|Locking/.test(line)).join('\n');
        failed(Error(`BLOCKED: cargo ${args.join(' ')} for the ${side.name} (${side.how}) exited ${code ?? signal}: ${kept.slice(-3000)}`));
        return;
      }
      const executables = executablesOf(Buffer.concat(out).toString('utf8'));
      const missing = CRATES.filter((crate) => !executables.some((e) => e.crate === crate));
      if (missing.length) {
        failed(Error(`BLOCKED: the ${side.name}'s build (${side.how}) named no test executable for ${missing.join(', ')}`));
        return;
      }
      done({ side, executables });
    });
  });
}

const LAYOUT_TEST = /^test \S*shader_layout\S* \.\.\. ok$/gm;

export function lane(side: Side): LaneRun {
  const started = performance.now();
  const run = spawnSync('cargo', ['test', '--release', '--locked', '--no-fail-fast', '--tests', ...packages], {
    cwd: side.root,
    env: cargoEnv(side),
    encoding: 'utf8',
    maxBuffer: 256 * MIB,
    // deadline: one run of the three crates' unit lanes, built already
    timeout: 600_000,
  });
  const ms = performance.now() - started;
  const output = `${run.stdout ?? ''}${run.stderr ?? ''}`;
  return { ms, status: run.status, layoutTests: (output.match(LAYOUT_TEST) ?? []).length, output };
}

export function lockPackages(text: string): Set<string> {
  const found = new Set<string>();
  for (const block of text.split('[[package]]').slice(1)) {
    const name = block.match(/^name = "([^"]+)"$/m)?.[1];
    const version = block.match(/^version = "([^"]+)"$/m)?.[1];
    if (name && version) found.add(`${name} ${version}`);
  }
  return found;
}

export function manifestDependencies(text: string): Set<string> {
  const found = new Set<string>();
  let inDependencies = false;
  for (const raw of text.split('\n')) {
    const line = raw.trim();
    const header = line.match(/^\[([^\]]+)\]$/);
    if (header) {
      const table = header[1] ?? '';
      const named = table.match(/dependencies\.([A-Za-z0-9_-]+)$/);
      if (named?.[1]) found.add(named[1]);
      inDependencies = /(^|\.)(dev-|build-)?dependencies$/.test(table);
      continue;
    }
    if (!inDependencies) continue;
    const key = line.match(/^([A-Za-z0-9_-]+)\s*=/);
    if (key?.[1]) found.add(key[1]);
  }
  return found;
}
