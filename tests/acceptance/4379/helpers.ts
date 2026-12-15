import { execFileSync, spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, expect } from 'vitest';
import { REPO, TARGET, cargoError, obj, show, type JsonObject, type JsonValue } from '../2009/helpers.ts';
import { laneImage, readReplies, type Platform } from '../2012/helpers.ts';
import { cloth, cubeScene, labOf, row, softWorld, type World } from '../524/helpers.ts';
import { stack } from '../522/helpers.ts';

export { REPO, TARGET, obj, show, type JsonObject, type JsonValue, type World };

export const CRITERIA = {
  1: '#4379.f5b0c8a5',
  2: '#4379.59701363',
  3: '#4379.f889cd69',
  4: '#4379.c0ff1c74',
} as const;

export const HERE = fileURLToPath(new URL('.', import.meta.url));
export const VBD_SOLVER = /^deep-physics-vbd\b/;
export const PLANTS = { hashmap: 'deep-physics-vbd/test-hashmap-order', fused: 'deep-physics-vbd/test-fused-multiply-add' } as const;
export type Plant = keyof typeof PLANTS;
export const GOLDEN_STEPS = 600;
export const SEEK_TO = 330;
export const SEEK_PLAY = 270;
export const CLOTH_SIDE = 32;
export const CLOTH_STEPS = 600;
export const STEP_P95_MS = 1.5;
export const ROUNDTRIP_US = 50;
export const CHECKPOINT_BYTES = 64 * 1024;
export const RIGID_STEPS = 120;
export const COST_REPEAT = 200;
export const DROP = 5;

const gitEnv = (): NodeJS.ProcessEnv => Object.fromEntries(Object.entries(process.env).filter(([k]) => !k.startsWith('GIT_')));
export const git = (args: string[]): Buffer => execFileSync('git', args, { cwd: REPO, env: gitEnv(), maxBuffer: 1 << 30, stdio: ['ignore', 'pipe', 'pipe'] });
export const tail = (text: string | Buffer | null | undefined): string => String(text ?? '').trim().split('\n').slice(-20).join('\n').slice(-3000);

export function mergeBase(): string {
  try {
    return git(['merge-base', 'HEAD', 'origin/main']).toString().trim();
  } catch (e) {
    return expect.fail(`BLOCKED: HEAD has no merge base with origin/main: ${tail((e as { stderr?: Buffer }).stderr)}`);
  }
}

export function bincodeOneIn(lock: string): string[] {
  const found: string[] = [];
  for (const block of lock.split(/^\[\[package\]\]$/m)) {
    const name = /^name = "([^"]+)"$/m.exec(block)?.[1];
    const version = /^version = "([^"]+)"$/m.exec(block)?.[1];
    if (name === 'bincode' && version !== undefined && /^1\./.test(version)) found.push(`bincode ${version}`);
  }
  return found;
}

const scratchDirs: string[] = [];
afterAll(() => { for (const d of scratchDirs.splice(0)) rmSync(d, { recursive: true, force: true }); });
export function scratchDir(name: string): string {
  const d = mkdtempSync(join(tmpdir(), `deep-4379-${name}-`));
  scratchDirs.push(d);
  return d;
}
export function writtenWorld(doc: JsonObject, name: string): string {
  const path = join(scratchDir(name), `${name}.json`);
  writeFileSync(path, JSON.stringify(doc));
  return path;
}

const WIND = {
  kind: 'wind', velocity: [4, 0, 1.5], gust: { amplitude: 0.5, scale: 2, speed: 3 },
  coupling: { kind: 'aero_triangles', coefficient: 1 }, applies_to: ['banner'],
};
export function windBanner(): World {
  const banner = labOf('banner');
  const doc = { ...banner.doc, forces: { ...((banner.doc['forces'] as JsonObject | undefined) ?? {}), gust: WIND } };
  const worlds = { ...(banner.scene!['worlds'] as JsonObject), lab: doc };
  return { doc, scene: { ...banner.scene!, worlds }, id: banner.id };
}
export function stillBanner(): World {
  return labOf('banner');
}
export const ropeBridge = (): World => labOf('bridge');
export const jelly = (): World => cubeScene();
export const JELLY_TRACK: JsonObject[] = [{ step: 360, kind: 'launch', target: 'ball', data: { linear: [5, 0, 0] } }];

export function goldenWorlds(): { name: string; w: World; track: JsonObject[] }[] {
  return [
    { name: 'the rope bridge', w: ropeBridge(), track: [] },
    { name: 'the wind banner', w: windBanner(), track: [] },
    { name: 'the soft-volume jelly', w: jelly(), track: JELLY_TRACK },
  ];
}

export function net(): JsonObject {
  const side = CLOTH_SIDE;
  return softWorld({
    capacity: { bodies: 8, shapes: 8, joints: 0, contacts: 1024, particles: side * side },
    soft: { net: cloth([-0.775, 3, 0], [0.05, 0, 0], [0, 0, 0.05], side, side, { pins: row(0, side) }) },
  });
}

export const rigidPile = (): JsonObject => stack(5, 8, 5, { parallel_islands: false });

const probeRoot = (): string => join(TARGET, 'acceptance-4379');

function baseTree(base: string): string {
  const dir = join(probeRoot(), `base-${base.slice(0, 12)}`);
  if (existsSync(join(dir, 'Cargo.lock'))) return dir;
  rmSync(dir, { recursive: true, force: true });
  mkdirSync(dir, { recursive: true });
  const archive = git(['archive', '--format=tar', base, 'Cargo.toml', 'Cargo.lock', 'crates', 'vendor', 'packages/contracts', 'packs']);
  const untar = spawnSync('tar', ['-x', '-C', dir], { input: archive, maxBuffer: 1 << 30 });
  if (untar.status !== 0) expect.fail(`BLOCKED: the merge base's tree did not unpack: ${tail(untar.stderr)}`);
  return dir;
}

function patchesOf(tree: string): string[] {
  const manifest = readFileSync(join(tree, 'Cargo.toml'), 'utf8');
  const table = manifest.split(/^\[patch\.crates-io\]\s*$/m)[1]?.split(/^\[/m)[0] ?? '';
  return [...table.matchAll(/^([\w-]+)\s*=\s*\{\s*path\s*=\s*"([^"]+)"\s*\}\s*$/gm)].map(([, name, path]) => `${name} = { path = ${JSON.stringify(join(tree, path!))} }`);
}

function probeManifest(tree: string, side: 'base' | 'change'): string {
  return [
    '[package]', 'name = "probe-4379"', 'version = "0.0.0"', 'edition = "2021"', 'publish = false', '',
    '[[bin]]', 'name = "probe-4379"', 'path = "main.rs"', '',
    '[dependencies]',
    `deep-physics-rapier = { path = ${JSON.stringify(join(tree, 'crates', 'deep-physics-rapier'))} }`,
    `deep-canvas-physics = { path = ${JSON.stringify(join(tree, 'crates', 'deep-canvas-physics'))} }`,
    'serde_json = { version = "1", features = ["preserve_order", "float_roundtrip"] }',
    ...(side === 'base' ? ['base64 = "0.22"'] : []), '',
    '[features]', `default = [${side === 'base' ? '"json-base64"' : ''}]`, 'json-base64 = []', '',
    '[patch.crates-io]', ...patchesOf(tree), '',
    '[profile.release]', 'opt-level = 3', 'debug = false', '',
    '[workspace]', '',
  ].join('\n');
}

const BUILD_WAIT = '240';
export function granted(cls: 'build' | 'timed', argv: string[], env: NodeJS.ProcessEnv = {}): { status: number | null; stdout: string; stderr: string } {
  const run = spawnSync(process.execPath, [join(REPO, 'scripts', 'throttle.mjs'), cls, '--wait', BUILD_WAIT, '--', ...argv], {
    cwd: REPO, encoding: 'utf8', maxBuffer: 1 << 30, timeout: 6 * 3_600_000, killSignal: 'SIGKILL',
    env: { ...process.env, CARGO_INCREMENTAL: '0', CARGO_PROFILE_DEV_DEBUG: '0', ...env },
  });
  if (/^INCONCLUSIVE no grant/m.test(run.stdout ?? '')) expect.fail(`INCONCLUSIVE: no ${cls} grant within ${BUILD_WAIT} minutes, so \`${argv.join(' ')}\` was not run: ${tail(run.stdout)}`);
  if (run.error) expect.fail(`BLOCKED: \`${argv.join(' ')}\` under a ${cls} grant did not finish: ${run.error.message}`);
  return { status: run.status, stdout: run.stdout ?? '', stderr: run.stderr ?? '' };
}

const probes = new Map<string, string>();
export function builtProbe(side: 'base' | 'change'): string {
  const known = probes.get(side);
  if (known) return known;
  const tree = side === 'base' ? baseTree(mergeBase()) : REPO;
  const dir = join(probeRoot(), `probe-${side}`);
  mkdirSync(dir, { recursive: true });
  copyFileSync(join(HERE, 'probe', 'main.rs'), join(dir, 'main.rs'));
  copyFileSync(join(tree, 'Cargo.lock'), join(dir, 'Cargo.lock'));
  writeFileSync(join(dir, 'Cargo.toml'), probeManifest(tree, side));
  const target = join(dir, 'target');
  const run = granted('build', ['cargo', 'build', '--release', '--offline', '--manifest-path', join(dir, 'Cargo.toml')], { CARGO_TARGET_DIR: target });
  expect(run.status, `the ${side} probe (deep-physics-rapier through the Backend seam, from ${side === 'base' ? 'the merge base' : 'the checkout'}) builds: ${tail(run.stderr)}`).toBe(0);
  const bin = join(target, 'release', 'probe-4379');
  probes.set(side, bin);
  return bin;
}

export interface Measured { runs: number[]; loads: { start: number; end: number }[]; idle: (number | null)[]; extra: JsonObject }
export function measured(args: string[]): Measured {
  const run = granted('timed', [process.execPath, join(HERE, 'measure.mjs'), ...args]);
  const line = run.stdout.trim().split('\n').reverse().find((l) => l.startsWith('{'));
  if (run.status !== 0 || !line) expect.fail(`BLOCKED: measure.mjs ${args.join(' ')} exited ${run.status}: ${tail(run.stderr)}\n${tail(run.stdout)}`);
  return JSON.parse(line!) as Measured;
}

export async function judged(name: string, m: Measured, limit: number): Promise<{ status: string; line: string }> {
  const bench = (await import(join(REPO, 'scripts', 'benchmark.mjs'))) as {
    fingerprint: () => Record<string, unknown>;
    judgeLimit: (o: { limit: number; runs: number[]; fingerprint: unknown; loads: unknown; idle: unknown }) => { status: string; reason?: string };
  };
  const machine = bench.fingerprint();
  const verdict = bench.judgeLimit({ limit, runs: m.runs, fingerprint: machine, loads: m.loads, idle: m.idle });
  const line = `${verdict.status} ${name}: ${m.runs.map((r) => r.toPrecision(4)).join(', ')} against ${limit}; idle ${JSON.stringify(m.idle)}; loads ${m.loads.map((l) => `${l.start.toFixed(1)}→${l.end.toFixed(1)}`).join(', ')}; machine ${String(machine['model'])} ${String(machine['chip'])}${verdict.reason ? `: ${verdict.reason}` : ''}`;
  console.log(line);
  return { status: verdict.status, line };
}

export function verdictFailures(verdicts: { status: string; line: string }[]): { failed: string[]; inconclusive: string[] } {
  return {
    failed: verdicts.filter((v) => v.status === 'FAIL' || v.status === 'BLOCKED').map((v) => v.line),
    inconclusive: verdicts.filter((v) => v.status === 'INCONCLUSIVE').map((v) => v.line),
  };
}

const plantBins = new Map<Plant, { bin: string; error: string }>();
export function plantedMacBin(plant: Plant): string {
  let b = plantBins.get(plant);
  if (!b) {
    const dir = scratchDir(`bin-${plant}`);
    const args = ['build', '--locked', '-p', 'deep-physics-rapier', '--bin', 'deep-physics', '--features', PLANTS[plant]];
    b = { bin: join(dir, 'deep-physics'), error: cargoError(args) };
    if (b.error === '') copyFileSync(join(TARGET, 'debug', 'deep-physics'), b.bin);
    plantBins.set(plant, b);
  }
  expect(b.error, `deep-physics builds with --features ${PLANTS[plant]}`).toBe('');
  return b.bin;
}

const laneCache = (platform: Platform): string => join(TARGET, 'acceptance-2012-linux', platform.split('/')[1]!);
function docker(args: string[], input: string | undefined, timeoutMs: number): { status: number | null; stdout: string; stderr: string; timedOut: boolean } {
  const r = spawnSync('docker', args, { encoding: 'utf8', maxBuffer: 2048 * 1024 * 1024, timeout: timeoutMs, killSignal: 'SIGKILL', ...(input !== undefined ? { input } : {}) });
  const timedOut = (r.error as NodeJS.ErrnoException | undefined)?.code === 'ETIMEDOUT';
  return { status: r.status, stdout: r.stdout ?? '', stderr: r.error && !timedOut ? r.error.message : r.stderr ?? '', timedOut };
}
const plantLaneBuilt = new Map<Plant, string>();
export function onLanePlanted(platform: Platform, plant: Plant, calls: JsonObject[]): JsonObject[] {
  const ref = laneImage(platform);
  const cache = laneCache(platform);
  const sub = `planted-${plant}`;
  if (!plantLaneBuilt.has(plant)) {
    for (const d of ['target', 'registry', 'git']) mkdirSync(join(cache, d), { recursive: true });
    const r = docker([
      'run', '--rm', '--pull', 'never', '--platform', platform,
      '-v', `${REPO}:/src:ro`, '-v', `${join(cache, 'target')}:/target`,
      '-v', `${join(cache, 'registry')}:/usr/local/cargo/registry`, '-v', `${join(cache, 'git')}:/usr/local/cargo/git`,
      '-w', '/src', '-e', 'CARGO_INCREMENTAL=0', '-e', 'CARGO_PROFILE_DEV_DEBUG=0',
      '-e', `RUSTUP_TOOLCHAIN=${/channel\s*=\s*"([^"]+)"/.exec(readFileSync(join(REPO, 'rust-toolchain.toml'), 'utf8'))?.[1] ?? ''}`,
      ref, 'cargo', 'build', '--locked', '--target-dir', `/target/${sub}`, '-p', 'deep-physics-rapier', '--bin', 'deep-physics', '--features', PLANTS[plant],
    ], undefined, 4 * 3_600_000);
    plantLaneBuilt.set(plant, r.status === 0 ? '' : `the planted build in the lane's ${platform} image ${r.timedOut ? 'timed out' : 'failed'}: ${tail(r.stderr)}`);
  }
  expect(plantLaneBuilt.get(plant), `deep-physics --features ${PLANTS[plant]} builds in the lane's ${platform} image`).toBe('');
  const text = `${calls.map((c) => JSON.stringify(c)).join('\n')}\n`;
  const r = docker(['run', '--rm', '-i', '--pull', 'never', '--platform', platform, '--network', 'none', '-v', `${join(cache, 'target')}:/target:ro`, ref, `/target/${sub}/debug/deep-physics`], text, 1_800_000);
  expect(r.timedOut ? 'timed out' : '', `the planted deep-physics on ${platform} finished in time`).toBe('');
  return readReplies(r.status, r.stdout, r.stderr, calls, `deep-physics --features ${PLANTS[plant]} on ${platform}`);
}

export function hashList(v: JsonValue | undefined, what: string): string[] {
  expect(Array.isArray(v) && v.every((h) => typeof h === 'string' && /^[0-9a-f]{16}$/.test(h)), `${what} is a list of u64 step hashes as 16 hex: ${show(v)}`).toBe(true);
  return v as string[];
}

export function seekAgainstGolden(seek: JsonObject, golden: JsonObject, what: string): string[] {
  if (seek['ok'] !== true) return [`${what} doesn't answer: ${show(seek)}`];
  const from = seek['from'];
  if (typeof from !== 'number' || from > SEEK_TO || from <= 0) return [`${what}: from is ${show(from)}, not a checkpoint after step 0 at or before step ${SEEK_TO}`];
  const got = hashList(seek['step_hashes'], `${what}: step_hashes`);
  const want = (golden['step_hashes'] as string[]).slice(from, SEEK_TO + SEEK_PLAY + 1);
  if (got.length !== want.length) return [`${what}: ${got.length} step hashes from step ${from}, the golden has ${want.length} for steps ${from} to ${SEEK_TO + SEEK_PLAY}`];
  const k = got.findIndex((h, i) => h !== want[i]);
  return k < 0 ? [] : [`${what}: step ${from + k} hashes ${got[k]} after the fork and ${want[k]} in the golden recorded on the Mac`];
}

export const p95 = (xs: number[]): number => {
  const s = [...xs].sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.ceil(0.95 * s.length) - 1)]!;
};

export function parsedLine(stdout: string, what: string): JsonObject {
  const line = stdout.trim().split('\n').reverse().find((l) => l.startsWith('{'));
  expect(line, `${what} prints a JSON line: ${tail(stdout)}`).toBeDefined();
  return obj(JSON.parse(line!) as JsonValue, what);
}
