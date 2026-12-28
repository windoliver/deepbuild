import { execFileSync, spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const REPO = fileURLToPath(new URL('../../../', import.meta.url));
export const BIN = 'deep-physics';
export const STEPS = 1200;
export const READING = 'crates/deep-canvas-physics/src/through.rs';
const MIB = 1024 * 1024;
const BUILD = ['build', '--locked', '--release', '-p', 'deep-physics-rapier', '--bin', BIN];

export const blocked = (why) => {
  throw Error(`BLOCKED: ${why}`);
};

function git(...args) {
  const run = spawnSync('git', args, { cwd: REPO, encoding: 'utf8', maxBuffer: 64 * MIB });
  if (run.error || run.status !== 0) blocked(`git ${args.join(' ')} failed: ${(run.stderr || run.error?.message || '').slice(-1000)}`);
  return run.stdout.trim();
}

export function mergeBase() {
  const adds = git('log', '--format=%H', '--diff-filter=A', '--', READING).split('\n').filter((line) => line !== '');
  if (!adds.length) blocked(`no commit in this checkout's history adds ${READING}, the reading #3258 brings, so its merge base can't be placed`);
  const first = adds[adds.length - 1];
  const base = git('rev-parse', `${first}^`);
  const held = spawnSync('git', ['cat-file', '-e', `${base}:${READING}`], { cwd: REPO });
  if (held.status === 0) blocked(`the merge base ${base} already holds ${READING}`);
  return { base, first };
}

function cargo(cwd, target) {
  const env = { ...process.env, RUSTC_WRAPPER: '', ...(target ? { CARGO_TARGET_DIR: target } : {}) };
  const run = spawnSync('cargo', BUILD, { cwd, env, encoding: 'utf8', maxBuffer: 64 * MIB });
  if (run.error && run.error.code === 'ENOENT') blocked('cargo is not on PATH');
  if (run.error || run.status !== 0) blocked(`cargo ${BUILD.join(' ')} in ${cwd} exited ${run.status}: ${(run.stderr || run.error?.message || '').slice(-3000)}`);
  return join(resolve(cwd, target ?? process.env.CARGO_TARGET_DIR ?? 'target'), 'release', BIN);
}

function inheritedCargoConfig(dir) {
  const home = resolve(process.env.CARGO_HOME ?? join(homedir(), '.cargo'));
  for (let up = dirname(dir); ; up = dirname(up)) {
    const found = ['config.toml', 'config'].map((name) => join(up, '.cargo', name)).find((path) => existsSync(path));
    if (found && resolve(up, '.cargo') !== home) return found;
    if (dirname(up) === up) return null;
  }
}

function exported(sha) {
  const dir = join(tmpdir(), 'deepbuild-acceptance-3258-redraft-4688-base', sha.slice(0, 12));
  const inherited = inheritedCargoConfig(dir);
  if (inherited) blocked(`the merge base's export at ${dir} would build under ${inherited}, whose [patch] table cargo merges over the base's own and so breaks its --locked lock file`);
  const done = join(dir, '.exported');
  if (!existsSync(done)) {
    rmSync(dir, { recursive: true, force: true });
    mkdirSync(dir, { recursive: true });
    const tar = `${dir}.tar`;
    execFileSync('git', ['archive', '--format=tar', '-o', tar, sha], { cwd: REPO, stdio: 'ignore' });
    execFileSync('tar', ['-xf', tar, '-C', dir], { stdio: 'ignore' });
    rmSync(tar, { force: true });
    writeFileSync(done, sha);
  }
  return dir;
}

export function binaries() {
  const { base, first } = mergeBase();
  const dir = mkdtempSync(join(tmpdir(), 'deep-3258-4688-'));
  const change = join(dir, 'deep-physics-change');
  copyFileSync(cargo(REPO, null), change);
  const tree = exported(base);
  const before = join(dir, 'deep-physics-base');
  copyFileSync(cargo(tree, join(tree, 'target')), before);
  return { dir, change, base: before, sha: base, first };
}

export function bannerScene() {
  return JSON.parse(readFileSync(join(REPO, 'packs', 'examples', 'labs', 'banner.json'), 'utf8'));
}

export function particles(scene) {
  return Object.values(scene.worlds.lab.soft ?? {}).reduce((sum, soft) => sum + soft.nu * soft.nv, 0);
}

export const bannerAudit = (scene) => ({ call: 'audit', scene, world: 'lab', steps: STEPS });

export function boxesAudit() {
  const bodies = { floor: { kind: 'static', shapes: [{ shape: 'floor', contact_material: 'm' }], pose: { pos: [0, -0.5, 0] } } };
  for (let x = 0; x < 5; x++) {
    for (let y = 0; y < 8; y++) {
      for (let z = 0; z < 5; z++) {
        bodies[`box_${x}_${y}_${z}`] = { kind: 'dynamic', mass: 1, shapes: [{ shape: 'box', contact_material: 'm' }], pose: { pos: [(x - 2) * 0.5, 0.25 + y * 0.5, (z - 2) * 0.5] } };
      }
    }
  }
  const world = {
    kind: 'physics.world@1', dimensions: 3, step_rate: 120, substeps: 4, gravity: [0, -9.81, 0], seed: 3258, mode: 'dynamic',
    capacity: { bodies: 201, shapes: 201, joints: 0, contacts: 8192, particles: 0 },
    backend: { name: 'rapier3d', version: '=0.36.1' },
    contact_materials: { m: { friction: 0.5, restitution: 0 } },
    shapes: { floor: { kind: 'box', half: [10, 0.5, 10] }, box: { kind: 'box', half: [0.25, 0.25, 0.25] } },
    bodies,
  };
  return { call: 'audit', world, steps: STEPS };
}

export function audit(bin, call) {
  const at = performance.now();
  const run = spawnSync(bin, [], { cwd: REPO, input: `${JSON.stringify(call)}\n`, encoding: 'utf8', maxBuffer: 256 * MIB });
  const ms = performance.now() - at;
  const lines = (run.stdout ?? '').split('\n').filter((line) => line !== '');
  const reply = lines.length === 1 ? JSON.parse(lines[0]) : null;
  if (run.error || run.status !== 0 || reply?.ok !== true || reply?.kind !== 'physics.audit') {
    throw Error(`${bin} doesn't audit the world: exit ${run.status}, ${(run.stdout ?? '').slice(0, 1500)} ${(run.stderr || run.error?.message || '').slice(-1500)}`);
  }
  return { ms, reply };
}
