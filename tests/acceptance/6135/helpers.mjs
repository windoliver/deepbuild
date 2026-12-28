import { spawnSync } from 'node:child_process';
import { appendFileSync, existsSync, mkdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const CHECKOUT = realpathSync(fileURLToPath(new URL('../../../', import.meta.url)));
export const WORK = join(realpathSync(tmpdir()), 'deep-6135');
export const ORIGIN = join(WORK, 'origin.git');
export const DIST = 'crates/deep-player/web/dist';
export const SETS = ['figure', 'game2d', 'full'];
export const HOUR = 3_600_000;
const IDENTITY = ['-c', 'user.name=Acceptance 6135', '-c', 'user.email=acceptance-6135@example.invalid', '-c', 'commit.gpgsign=false'];

export function envFor(target) {
  return {
    ...Object.fromEntries(Object.entries(process.env).filter(([key]) => !key.startsWith('GIT_'))),
    PATH: `/opt/homebrew/opt/rustup/bin:${process.env.PATH ?? ''}`,
    CARGO_TARGET_DIR: join(WORK, target),
  };
}
const ENV = envFor('target-main');

function run(cwd, command, args, { env = ENV, input } = {}) {
  const done = spawnSync(command, args, { cwd, env, input, encoding: 'utf8', maxBuffer: 2 ** 30 });
  const stdout = done.stdout ?? '', stderr = done.stderr ?? '';
  return {
    status: done.status, stdout, stderr, lines: stdout.split('\n').map((line) => line.trim()).filter(Boolean),
    shown: `${[command, ...args].join(' ')} in ${cwd}: exit ${done.status}${done.error ? ` (${done.error.message})` : ''}\nstdout:\n${stdout.slice(-4000)}\nstderr:\n${stderr.slice(-4000)}`,
  };
}

export const git = (cwd, args, options) => run(cwd, 'git', args, options);
export function gitOut(cwd, args, options) {
  const done = git(cwd, args, options);
  if (done.status !== 0) throw Error(`BLOCKED: the suite's own git step failed: ${done.shown}`);
  return done.stdout;
}
const atOrigin = (args, options) => gitOut(WORK, ['--git-dir', ORIGIN, ...args], options).trim();
export const isAncestor = (older, newer) => git(WORK, ['--git-dir', ORIGIN, 'merge-base', '--is-ancestor', older, newer]).status === 0;
export const originRef = (ref) => atOrigin(['rev-parse', `${ref}^{commit}`]);

export function leased(cwd, command, env) {
  const done = run(cwd, 'sh', [join(CHECKOUT, 'scripts', 'lease'), ...command], { env });
  if (/^(?:INCONCLUSIVE no grant|BLOCKED throttle)\b/m.test(`${done.stdout}\n${done.stderr}`)) throw Error(`INCONCLUSIVE: the throttle gave ${command.join(' ')} no grant:\n${done.shown}`);
  return done;
}

export const checkLines = (text, check) => text.split('\n').map((line) => line.trim()).filter((line) => new RegExp(`^(?:PASS|FAIL|INVALID|BLOCKED|NOTE) ${check}: `).test(line));
export const repoRules = (cwd) => run(cwd, process.execPath, ['scripts/repo-rules.mjs']);

export function pushedRefs(done) {
  const last = done.lines.at(-1) ?? '';
  const named = /git push origin((?: refs\/player\/[\w-]+)+)\s*$/.exec(last);
  return named ? named[1].trim().split(' ') : null;
}

function pickShaders() {
  const record = JSON.parse(readFileSync(join(CHECKOUT, DIST, 'shaders.json'), 'utf8'));
  const linked = (record.full ?? []).filter((path) => path.endsWith('.wgsl') && existsSync(join(CHECKOUT, path)));
  if (linked.length < 2) throw Error(`BLOCKED: ${DIST}/shaders.json lists fewer than two .wgsl files the full set links: ${linked.join(', ')}`);
  return linked.slice(0, 2);
}

function seedOrigin() {
  mkdirSync(WORK, { recursive: true });
  rmSync(ORIGIN, { recursive: true, force: true });
  gitOut(WORK, ['init', '-q', '--bare', '--initial-branch=main', ORIGIN]);
  const common = resolve(CHECKOUT, gitOut(CHECKOUT, ['rev-parse', '--git-common-dir']).trim());
  writeFileSync(join(ORIGIN, 'objects', 'info', 'alternates'), `${join(common, 'objects')}\n`);
  const listed = [...new Set(gitOut(CHECKOUT, ['ls-files', '-z', '--cached', '--others', '--exclude-standard']).split('\0').filter(Boolean))];
  const index = join(WORK, 'seed.index');
  rmSync(index, { force: true });
  const seeding = { ...ENV, GIT_INDEX_FILE: index };
  gitOut(CHECKOUT, ['--git-dir', ORIGIN, '--work-tree', CHECKOUT, 'update-index', '--add', '--remove', '-z', '--stdin'], { env: seeding, input: `${listed.join('\0')}\0` });
  const tree = gitOut(WORK, ['--git-dir', ORIGIN, 'write-tree'], { env: seeding }).trim();
  rmSync(index, { force: true });
  const head = gitOut(CHECKOUT, ['rev-parse', 'HEAD']).trim();
  const main = atOrigin([...IDENTITY, 'commit-tree', tree, '-p', head, '-m', 'The checkout under test, as the scratch origin\'s main']);
  atOrigin(['update-ref', 'refs/heads/main', main]);
  atOrigin(['fetch', '-q', '--no-tags', CHECKOUT, '+refs/player/*:refs/player/*']);
  const sets = JSON.parse(readFileSync(join(CHECKOUT, DIST, 'sets.json'), 'utf8')).sets;
  for (const set of SETS) {
    const commit = sets[set]?.wasm?.commit;
    const held = git(WORK, ['--git-dir', ORIGIN, 'rev-parse', '-q', '--verify', `refs/player/${set}^{commit}`]).status === 0 && commit && isAncestor(commit, `refs/player/${set}`);
    if (!held) throw Error(`BLOCKED: the checkout's refs/player/${set} doesn't reach the commit ${commit} its sets.json names; fetch them in the checkout with git fetch origin '+refs/player/*:refs/player/*'`);
  }
  return main;
}

function cloneOf(name, branch) {
  const dir = join(WORK, 'clones', name);
  rmSync(dir, { recursive: true, force: true });
  mkdirSync(join(WORK, 'clones'), { recursive: true });
  gitOut(WORK, ['clone', '-q', '--shared', ORIGIN, dir]);
  gitOut(dir, ['fetch', '-q', 'origin', '+refs/player/*:refs/player/*']);
  for (const [key, value] of [['user.name', 'Acceptance 6135'], ['user.email', 'acceptance-6135@example.invalid'], ['commit.gpgsign', 'false']]) gitOut(dir, ['config', key, value]);
  if (branch) gitOut(dir, ['checkout', '-q', '-b', branch]);
  return dir;
}

const tipsAtOrigin = () => Object.fromEntries(SETS.map((set) => [set, originRef(`refs/player/${set}`)]));

function land() {
  const shaders = pickShaders();
  const base = seedOrigin();
  const sides = [{ name: 'a', shader: shaders[0] }, { name: 'b', shader: shaders[1] }];
  const steps = [];
  const out = { shaders, base, sides, steps, baseTips: tipsAtOrigin(), done: false };
  const did = (what, done) => {
    steps.push({ what, ok: done.status === 0, shown: done.shown });
    return done.status === 0;
  };
  for (const side of sides) {
    side.dir = cloneOf(side.name, `branch-${side.name}`);
    side.env = envFor(`target-${side.name}`);
  }
  for (const side of sides) {
    side.text = `\nfn planted_6135_${side.name}() -> f32 { return 6135.0; }\n`;
    appendFileSync(join(side.dir, side.shader), side.text);
    gitOut(side.dir, ['add', '--', side.shader]);
    gitOut(side.dir, ['commit', '-q', '-m', `Branch ${side.name}: change ${side.shader}`]);
    side.build = leased(side.dir, [process.execPath, 'scripts/player-wasm.mjs'], side.env);
    if (!did(`branch ${side.name}: node scripts/player-wasm.mjs`, side.build)) return out;
    gitOut(side.dir, ['add', '--update', '--', DIST]);
    if (!did(`branch ${side.name}: commit the build's tracked files under ${DIST}`, git(side.dir, ['commit', '-q', '-m', `Branch ${side.name}: build the web player`]))) return out;
    side.built = gitOut(side.dir, ['rev-parse', 'HEAD']).trim();
  }
  const [a, b] = sides;

  a.merge = leased(a.dir, [process.execPath, 'scripts/player-merge.mjs'], a.env);
  if (!did('branch a: node scripts/player-merge.mjs, with main already in it', a.merge)) return out;
  a.refs = pushedRefs(a.build);
  if (a.refs && !did(`branch a: git push origin ${a.refs.join(' ')}`, git(a.dir, ['push', 'origin', ...a.refs]))) return out;
  if (!did('branch a lands: git push origin HEAD:refs/heads/main', git(a.dir, ['push', 'origin', 'HEAD:refs/heads/main']))) return out;
  out.mainAfterA = originRef('refs/heads/main');
  out.tipsAfterA = tipsAtOrigin();

  b.merge = leased(b.dir, [process.execPath, 'scripts/player-merge.mjs'], b.env);
  if (!did('branch b: node scripts/player-merge.mjs, with branch a landed on main', b.merge)) return out;
  b.head = gitOut(b.dir, ['rev-list', '--parents', '-n', '1', 'HEAD']).trim().split(' ');
  b.unmerged = gitOut(b.dir, ['ls-files', '-u']).trim();
  b.status = gitOut(b.dir, ['status', '--porcelain', '--untracked-files=no']).trim();
  b.dist = Object.fromEntries(gitOut(b.dir, ['ls-files', '-z', '--', DIST]).split('\0').filter(Boolean).map((path) => [path, readFileSync(join(b.dir, path), 'utf8')]));
  b.refs = pushedRefs(b.merge);
  if (b.refs && !did(`branch b: git push origin ${b.refs.join(' ')}`, git(b.dir, ['push', 'origin', ...b.refs]))) return out;
  if (!did('branch b lands: git push origin HEAD:refs/heads/main', git(b.dir, ['push', 'origin', 'HEAD:refs/heads/main']))) return out;
  out.main = originRef('refs/heads/main');
  out.tips = tipsAtOrigin();
  out.mainClone = cloneOf('main');
  out.done = true;
  return out;
}

let landed;
export function landing() {
  if (!landed) {
    try {
      landed = { value: land() };
    } catch (error) {
      landed = { error };
    }
  }
  if (landed.error) throw landed.error;
  return landed.value;
}

export function stoppedAt(out) {
  const failed = out.steps.find((step) => !step.ok);
  return failed ? `the landing stopped at: ${failed.what}\n${failed.shown}` : 'the landing did not finish';
}
