import { execFileSync, spawnSync } from 'node:child_process';
import { chmodSync, copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export type JsonValue = null | boolean | number | string | JsonValue[] | { [key: string]: JsonValue };
export type JsonObject = { [key: string]: JsonValue };
export type Profile = 'release' | 'debug';

export const REPO = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const BIN = 'deep-physics';
const MIB = 1024 * 1024;
const RUSTUP_BIN = '/opt/homebrew/opt/rustup/bin';
export const PILE_GOLDEN = 'docs/evidence/2012/golden-macos.json';
export const GOLDENS = ['docs/evidence/2012/golden-macos.json', 'docs/evidence/2010/golden-macos.json'];

export const blocked = (why: string): never => {
  throw Error(`BLOCKED: ${why}`);
};
export const show = (v: JsonValue | undefined): string => (JSON.stringify(v) ?? 'undefined').slice(0, 1500);
export const isObject = (v: JsonValue | undefined): v is JsonObject => typeof v === 'object' && v !== null && !Array.isArray(v);

const targetOf = (root: string): string => (process.env['CARGO_TARGET_DIR'] ? resolve(root, process.env['CARGO_TARGET_DIR']) : join(root, 'target'));
const cargoPath = (): string => (existsSync(RUSTUP_BIN) ? `${RUSTUP_BIN}:${process.env['PATH'] ?? ''}` : (process.env['PATH'] ?? ''));

let scratchDir = '';
export function scratch(): string {
  if (!scratchDir) scratchDir = mkdtempSync(join(tmpdir(), 'deep-3443-redraft-'));
  return scratchDir;
}
export function dropScratch(): void {
  if (scratchDir) rmSync(scratchDir, { recursive: true, force: true });
  scratchDir = '';
}

function cargo(args: string[], cwd: string, target: string): string {
  const run = spawnSync('cargo', args, {
    cwd,
    encoding: 'utf8',
    maxBuffer: 256 * MIB,
    env: { ...process.env, PATH: cargoPath(), RUSTC_WRAPPER: '', CARGO_TARGET_DIR: target },
    // deadline: one first build of Rapier and the workspace in one profile, on a machine that may be shared
    timeout: 480_000,
    killSignal: 'SIGKILL',
  });
  if (run.error) return `cargo ${args.join(' ')}: ${run.error.message}`;
  if (run.status !== 0) return `cargo ${args.join(' ')} exited ${run.status}: ${(run.stderr ?? '').slice(-3000)}`;
  return '';
}

const built = new Map<string, { bin: string; error: string }>();

function buildIn(root: string, target: string, profile: Profile, features: string[], name: string): { bin: string; error: string } {
  const key = `${root}|${profile}|${features.join(',')}`;
  const known = built.get(key);
  if (known) return known;
  const args = ['build', '--locked', ...(profile === 'release' ? ['--release'] : []), '-p', 'deep-physics-rapier', '--bin', BIN, ...(features.length ? ['--features', features.join(',')] : [])];
  const bin = join(scratch(), name);
  const error = cargo(args, root, target);
  if (error === '') {
    copyFileSync(join(target, profile, BIN), bin);
    chmodSync(bin, 0o755);
  }
  const entry = { bin, error };
  built.set(key, entry);
  return entry;
}

export function physicsHere(profile: Profile, features: string[] = []): { bin: string; error: string } {
  return buildIn(REPO, targetOf(REPO), profile, features, `${BIN}-here-${profile}${features.length ? `-${features.join('-')}` : ''}`);
}

let mergeBaseRead = '';
export function mergeBase(): string {
  if (mergeBaseRead) return mergeBaseRead;
  const run = spawnSync('git', ['merge-base', 'HEAD', 'origin/main'], { cwd: REPO, encoding: 'utf8' });
  const sha = (run.stdout ?? '').trim();
  if (run.status !== 0 || !/^[0-9a-f]{40}$/.test(sha)) blocked(`no merge base to compare with (git merge-base HEAD origin/main): ${(run.stderr ?? '').trim()}`);
  mergeBaseRead = sha;
  return sha;
}

function baseTree(sha: string): string {
  const dir = join(targetOf(REPO), 'acceptance-3443-redraft-4688-base', sha.slice(0, 12));
  const done = join(dir, '.exported');
  if (!existsSync(done)) {
    rmSync(dir, { recursive: true, force: true });
    mkdirSync(dir, { recursive: true });
    const tar = join(dir, '..', `${sha.slice(0, 12)}.tar`);
    execFileSync('git', ['archive', '--format=tar', '-o', tar, sha], { cwd: REPO });
    execFileSync('tar', ['-xf', tar, '-C', dir]);
    rmSync(tar, { force: true });
    writeFileSync(done, sha);
  }
  return dir;
}

export function physicsAtBase(profile: Profile): { bin: string; error: string } {
  const sha = mergeBase();
  const dir = baseTree(sha);
  return buildIn(dir, join(dir, 'target'), profile, [], `${BIN}-base-${sha.slice(0, 12)}-${profile}`);
}

export function physics(bin: string, calls: JsonObject[]): JsonObject[] {
  const run = spawnSync(bin, [], {
    cwd: REPO,
    input: `${calls.map((c) => JSON.stringify(c)).join('\n')}\n`,
    encoding: 'utf8',
    maxBuffer: 2048 * MIB,
    // deadline: a few thousand steps of a small world, far under a minute even in a debug build
    timeout: 300_000,
    killSignal: 'SIGKILL',
  });
  if (run.error) throw Error(`${bin}: ${run.error.message}`);
  if (run.status !== 0) throw Error(`${bin} exited ${run.status}: ${(run.stderr ?? '').slice(-2000)}`);
  const lines = (run.stdout ?? '').split('\n').filter((l) => l !== '');
  if (lines.length !== calls.length) throw Error(`${bin} gave ${lines.length} replies to ${calls.length} calls: ${(run.stdout ?? '').slice(0, 1500)}`);
  return lines.map((l) => {
    const v = JSON.parse(l) as JsonValue;
    if (!isObject(v)) throw Error(`${bin} replied ${l.slice(0, 500)}, not an object`);
    return v;
  });
}

export interface Golden { file: string; world: JsonObject; hashes: string[] }
export function golden(file: string): Golden {
  const path = join(REPO, file);
  if (!existsSync(path)) blocked(`${file} isn't in this checkout`);
  const read = JSON.parse(readFileSync(path, 'utf8')) as JsonValue;
  const world = isObject(read) ? read['world'] : undefined;
  const g = isObject(read) ? read['golden'] : undefined;
  const hashes = isObject(g) ? g['step_hashes'] : undefined;
  if (!isObject(world) || !Array.isArray(hashes) || hashes.length < 2 || !hashes.every((h) => typeof h === 'string')) {
    return blocked(`${file} holds no world and golden step hashes`);
  }
  return { file, world, hashes: hashes as string[] };
}

export const pile = (): JsonObject => golden(PILE_GOLDEN).world;

const MATERIALS: JsonObject = { block: { friction: 0.5, restitution: 0.2, density: 500 }, ground: { friction: 0.6, restitution: 0.1, density: 1000 } };

function world3(bodies: JsonObject): JsonObject {
  return {
    kind: 'physics.world@1',
    dimensions: 3,
    step_rate: 120,
    substeps: 4,
    gravity: [0, -9.81, 0],
    seed: 3443,
    mode: 'dynamic',
    capacity: { bodies: 16, shapes: 16, joints: 0, contacts: 256, particles: 0 },
    backend: { name: 'rapier3d', version: '=0.36.1' },
    contact_materials: MATERIALS,
    shapes: { floor: { kind: 'box', half: [30, 0.1, 30] }, cube: { kind: 'box', half: [0.25, 0.25, 0.25] }, ball: { kind: 'sphere', radius: 0.1 } },
    bodies,
  };
}

function world2(bodies: JsonObject): JsonObject {
  return {
    kind: 'physics.world@1',
    dimensions: 2,
    step_rate: 120,
    substeps: 4,
    seed: 3443,
    mode: 'dynamic',
    capacity: { bodies: 16, shapes: 16, joints: 0, contacts: 256, particles: 0 },
    backend: { name: 'rapier2d', version: '=0.36.1' },
    contact_materials: MATERIALS,
    shapes: { floor: { kind: 'segment', a: [-30, 0], b: [30, 0] }, disc: { kind: 'circle', radius: 0.25 }, pebble: { kind: 'circle', radius: 0.1 } },
    bodies,
  };
}

const use = (shape: string, material = 'block'): JsonObject => ({ shape, contact_material: material });

function bodies3(planted: JsonObject): JsonObject {
  return {
    floor: { kind: 'static', shapes: [use('floor', 'ground')], pose: { pos: [0, -0.1, 0] } },
    box_a: { kind: 'dynamic', shapes: [use('cube')], pose: { pos: [0, 0.3, 0] }, mass: 1 },
    box_b: { kind: 'dynamic', shapes: [use('cube')], pose: { pos: [0.05, 0.85, 0.02] }, mass: 1 },
    ...planted,
  };
}

function bodies2(planted: JsonObject): JsonObject {
  return {
    floor: { kind: 'static', shapes: [use('floor', 'ground')] },
    disc_a: { kind: 'dynamic', shapes: [use('disc')], pose: { pos: [0, 0.3] }, mass: 1 },
    disc_b: { kind: 'dynamic', shapes: [use('disc')], pose: { pos: [0.05, 0.85] }, mass: 1 },
    ...planted,
  };
}

export interface Fixture { name: string; world: JsonObject }
export function fixtures(): Fixture[] {
  return [
    { name: '3D, nan_velocity', world: world3(bodies3({ nan_velocity: { kind: 'dynamic', shapes: [use('cube')], pose: { pos: [-3, 2, 0] }, mass: 1, gravity_scale: 0, velocity: { linear: [1.5, 0, 0] } } })) },
    { name: '3D, nan_shape', world: world3(bodies3({ nan_shape: { kind: 'dynamic', shapes: [use('cube'), use('ball')], pose: { pos: [3, 0.3, 0] }, mass: 1 } })) },
    { name: '2D, nan_velocity', world: world2(bodies2({ nan_velocity: { kind: 'dynamic', shapes: [use('disc')], pose: { pos: [-3, 2] }, mass: 1, gravity_scale: 0, velocity: { linear: [1.5, 0] } } })) },
    { name: '2D, nan_shape', world: world2(bodies2({ nan_shape: { kind: 'dynamic', shapes: [use('disc'), use('pebble')], pose: { pos: [3, 0.3] }, mass: 1 } })) },
  ];
}

export const bake = (world: JsonObject, steps: number): JsonObject => ({ call: 'bake', world, steps });

export function baked(reply: JsonObject | undefined, what: string): JsonObject {
  if (!reply || reply['ok'] !== true) throw Error(`${what}: the bake isn't ok: ${show(reply)}`);
  return reply;
}

export function hashesOf(reply: JsonObject, what: string): string[] {
  const h = reply['step_hashes'];
  if (!Array.isArray(h) || !h.every((x) => typeof x === 'string')) throw Error(`${what}: step_hashes isn't a list of hashes: ${show(h)}`);
  return h as string[];
}

export const firstDiffering = (a: string[], b: string[]): number => {
  const n = Math.max(a.length, b.length);
  for (let k = 0; k < n; k++) if (a[k] !== b[k]) return k;
  return -1;
};
