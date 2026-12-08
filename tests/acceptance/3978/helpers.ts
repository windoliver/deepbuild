import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { copyFileSync, existsSync, mkdtempSync, rmSync } from 'node:fs';
import { cpus, loadavg, tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, expect } from 'vitest';
import {
  CARGO_ENV, REPO, TARGET, TIMEOUT, arr, box, canonical, cargoError, num, obj, show, sphere, world,
  type JsonObject, type JsonValue
} from '../1918/helpers.ts';

export { TIMEOUT, caught, none, physicsBin, prebuild, show, type JsonObject } from '../1918/helpers.ts';

export const CRITERIA = {
  1: '#3978.b7788ebb',
  2: '#3978.010ad454',
  3: '#3978.ab238341',
  4: '#3978.7216ac01',
} as const;

const MIB = 1024 * 1024;
export const THREADS = [1, 2, 4] as const;
export const STEPS = 600;
const STACKS = 40;
const BRICKS = 99;
const SLEEPERS = 6000;
export const PLANTED = 'island_occurrences_in_finish_order';

export function inconclusive(why: string): never {
  throw Error(`INCONCLUSIVE: ${why}; this is not a pass`);
}

const pad = (n: number, width: number): string => String(n).padStart(width, '0');
const brickId = (stack: number, n: number): string => `b${pad(n, 3)}s${pad(stack, 2)}`;
const sleeperId = (n: number): string => `r${pad(n, 4)}`;

const BRICK = 0.4;
const LAYER = 0.2;
const LAYERS = 11;
const PER_LAYER = 9;

function wall(stack: number, x0: number, z0: number, into: JsonObject): void {
  for (let layer = 0; layer < LAYERS; layer++) {
    for (let i = 0; i < PER_LAYER; i++) {
      const x = x0 + (i + 0.5 + (layer % 2) * 0.25) * BRICK;
      into[brickId(stack, layer * PER_LAYER + i)] = { kind: 'dynamic', shapes: [{ shape: 'brick', contact_material: 'brick' }], pose: { pos: [x, LAYER / 2 + layer * LAYER, z0] }, sleep: false };
    }
  }
  const top = LAYERS * LAYER;
  into[brickId(stack, BRICKS)] = { kind: 'dynamic', shapes: [{ shape: 'ball', contact_material: 'ball' }], pose: { pos: [x0 + 4.5 * BRICK, top + 0.6, z0] }, sleep: false };
}

const wallAt = (stack: number): [number, number] => [-30 + 8 * (stack % 8), -12 + 6 * Math.floor(stack / 8)];

const MATERIALS: JsonObject = {
  ground: { friction: 0.6, restitution: 0 },
  ice: { friction: 0, restitution: 0 },
  brick: { friction: 0.6, restitution: 0, density: 500 },
  ball: { friction: 0.3, restitution: 1, density: 100 },
  crate: { friction: 0.6, restitution: 0, density: 500 },
  block: { friction: 0.5, restitution: 0, density: 500 },
  bumper: { friction: 0, restitution: 1, density: 500 },
};

const SHAPES: JsonObject = {
  floor: box([120, 0.1, 120]),
  brick: box([BRICK / 2, LAYER / 2, BRICK / 2]),
  ball: sphere(0.1),
  crate: box([0.1, 0.1, 0.1]),
  block: box([0.25, 0.25, 0.25]),
  pad: box([0.01, 0.2, 0.2]),
};

const ground = (material: string): JsonObject => ({ kind: 'static', shapes: [{ shape: 'floor', contact_material: material }], pose: { pos: [0, -0.1, 0] } });

function worldOf(bodies: JsonObject, contacts: number): JsonObject {
  return world({
    seed: 3978,
    parallel_islands: true,
    capacity: { bodies: Object.keys(bodies).length, shapes: Object.keys(bodies).length * 2, joints: 0, contacts, particles: 0 },
    solver: { sleep: { on: true, speed: 0.05, time: 0.05 } },
    checkpoint: { every: 300, budget: 256 * MIB },
    contact_materials: MATERIALS,
    shapes: SHAPES,
    bodies,
  });
}

export function tenThousand(): JsonObject {
  const bodies: JsonObject = { floor: ground('ground') };
  for (let s = 0; s < STACKS; s++) wall(s, ...wallAt(s), bodies);
  for (let n = 0; n < SLEEPERS; n++) {
    bodies[sleeperId(n)] = { kind: 'dynamic', shapes: [{ shape: 'crate', contact_material: 'crate' }], pose: { pos: [-30 + 0.6 * (n % 100), 0.1, 20 + 0.6 * Math.floor(n / 100)] } };
  }
  return worldOf(bodies, 131072);
}

function bodiesWithWalls(walls: number): JsonObject {
  const bodies: JsonObject = {};
  for (let s = 0; s < walls; s++) wall(s, -30 + 8 * s, 10, bodies);
  return bodies;
}

export const COLLIDE_STEP = 120;
export const MEET_STEPS = 240;
const COLUMN = 3;
const columnId = (side: 'a' | 'b', n: number): string => `p${side}${n}`;

export function meeting(): JsonObject {
  const bodies: JsonObject = { floor: ground('ice'), ...bodiesWithWalls(6) };
  const gap = 2;
  const reach = 0.25 + 0.02;
  for (const [side, sign] of [['a', -1], ['b', 1]] as const) {
    for (let n = 0; n < COLUMN; n++) {
      const x = sign * (gap / 2 + reach);
      bodies[columnId(side, n)] = {
        kind: 'dynamic',
        shapes: [
          { shape: 'block', contact_material: 'block' },
          { shape: 'pad', contact_material: 'bumper', offset: { pos: [-sign * 0.26, 0, 0] } },
        ],
        pose: { pos: [x, 0.25 + 0.5 * n, 0] },
        velocity: { linear: [-sign * (gap / 2) / (COLLIDE_STEP / 120), 0, 0] },
        sleep: false,
      };
    }
  }
  return worldOf(bodies, 8192);
}

export const bakeCall = (w: JsonObject, steps: number, threads?: number): JsonObject =>
  ({ call: 'bake', world: w, steps, read: [], checkpoints: true, ...(threads === undefined ? {} : { threads }) });
const timeCall = (w: JsonObject, steps: number, threads: number): JsonObject => ({ call: 'time', world: w, steps, threads });

function replies(status: number | null, stdout: string, stderr: string, count: number, what: string): JsonObject[] {
  expect(status, `${what} exits 0; stdout: ${stdout.slice(0, 1000)}; stderr: ${stderr.slice(-1500)}`).toBe(0);
  const lines = stdout.split('\n').filter((l) => l !== '');
  expect(lines.length, `${what}: one reply per call`).toBe(count);
  return lines.map((l, i) => obj(JSON.parse(l) as JsonValue, `${what}: reply ${i}`));
}

export function ask(bin: string, calls: JsonObject[], planted?: string): JsonObject[] {
  const args = planted ? ['--planted', planted] : [];
  const what = `deep-physics${planted ? ` --planted ${planted}` : ''}`;
  const run = spawnSync(bin, args, { cwd: REPO, input: `${calls.map((c) => JSON.stringify(c)).join('\n')}\n`, encoding: 'utf8', maxBuffer: 4096 * MIB, timeout: TIMEOUT - 300_000, killSignal: 'SIGKILL' });
  const code = (run.error as NodeJS.ErrnoException | undefined)?.code;
  expect(code === 'ETIMEDOUT' ? 'timed out' : '', `${what} finished in time`).toBe('');
  if (run.error && code !== 'EPIPE') throw Error(`${what}: ${run.error.message}`);
  return replies(run.status, run.stdout ?? '', run.stderr ?? '', calls.length, what);
}

const WASM32 = join(REPO, 'scripts', 'physics-wasm32.mjs');
export function onWasm32(calls: JsonObject[]): JsonObject[] {
  const env: NodeJS.ProcessEnv = { ...process.env, ...CARGO_ENV };
  const run = spawnSync(process.execPath, [WASM32], { cwd: REPO, input: `${calls.map((c) => JSON.stringify(c)).join('\n')}\n`, encoding: 'utf8', maxBuffer: 4096 * MIB, env, timeout: TIMEOUT - 300_000, killSignal: 'SIGKILL' });
  const code = (run.error as NodeJS.ErrnoException | undefined)?.code;
  expect(code === 'ETIMEDOUT' ? 'timed out' : '', 'node scripts/physics-wasm32.mjs finished in time').toBe('');
  if (run.error && code !== 'EPIPE') throw Error(`node scripts/physics-wasm32.mjs: ${run.error.message}`);
  return replies(run.status, run.stdout ?? '', run.stderr ?? '', calls.length, 'deep-physics on wasm32 (node scripts/physics-wasm32.mjs)');
}

const sha = (v: string | Buffer): string => createHash('sha256').update(v).digest('hex');

interface Checkpointed { step: number; deep_hash: string; state: string }
export interface Run {
  what: string;
  threads: number | null;
  threadsUsed: number | null;
  stepHashes: string[];
  occurrences: string;
  occurrencesHash: string;
  checkpoints: Checkpointed[];
  islands: JsonValue[];
}

export function runOf(reply: JsonObject, steps: number, what: string): Run {
  expect(reply['ok'], `${what} is baked: ${show(reply).slice(0, 1500)}`).toBe(true);
  const stepHashes = arr(reply['step_hashes'], `${what}: step_hashes`).map(String);
  expect(stepHashes.length, `${what}: a step hash as built and after each of ${steps} steps`).toBe(steps + 1);
  const checkpoints = arr(reply['checkpoints'], `${what}: checkpoints`).map((c, i) => {
    const o = obj(c, `${what}: checkpoints[${i}]`);
    return { step: num(o['step'], `${what}: checkpoints[${i}].step`), deep_hash: String(o['deep_hash']), state: sha(String(o['state'])) };
  });
  const n = (v: JsonValue | undefined): number | null => (typeof v === 'number' ? v : null);
  return {
    what,
    threads: n(reply['threads']),
    threadsUsed: n(reply['threads_used']),
    stepHashes,
    occurrences: sha(canonical(reply['occurrences'])),
    occurrencesHash: String(reply['occurrences_hash']),
    checkpoints,
    islands: Array.isArray(reply['islands']) ? reply['islands'] : [],
  };
}

export function sameRunFailures(want: Run, got: Run): string[] {
  const f: string[] = [];
  const k = want.stepHashes.findIndex((h, i) => got.stepHashes[i] !== h);
  if (got.stepHashes.length !== want.stepHashes.length) f.push(`${got.what}: ${got.stepHashes.length} step hashes, ${want.what} ${want.stepHashes.length}`);
  if (k >= 0) f.push(`${got.what}: the step hash after ${k} steps is ${got.stepHashes[k] ?? 'missing'}, ${want.what}'s ${want.stepHashes[k]}`);
  if (got.occurrences !== want.occurrences) f.push(`${got.what}: the occurrence list differs from ${want.what}'s (SHA-256 ${got.occurrences} against ${want.occurrences})`);
  if (got.occurrencesHash !== want.occurrencesHash) f.push(`${got.what}: occurrences_hash ${got.occurrencesHash}, ${want.what}'s ${want.occurrencesHash}`);
  if (canonical(got.checkpoints as unknown as JsonValue) !== canonical(want.checkpoints as unknown as JsonValue)) {
    f.push(`${got.what}: its checkpoints ${show(got.checkpoints.map((c) => [c.step, c.deep_hash]) as unknown as JsonValue)} differ from ${want.what}'s ${show(want.checkpoints.map((c) => [c.step, c.deep_hash]) as unknown as JsonValue)} (step, deep_hash, or the state's SHA-256)`);
  }
  return f;
}

export function threadFailures(run: Run, threads: number): string[] {
  const f: string[] = [];
  if (run.threads !== threads) f.push(`${run.what}: the reply's threads is ${run.threads}, not ${threads}`);
  if (run.threadsUsed !== threads) f.push(`${run.what}: threads_used is ${run.threadsUsed}, not ${threads}: its islands didn't step on ${threads} threads`);
  return f;
}

const builtRelease: { bin?: string; error?: string; dir?: string } = {};
export function prebuildRelease(): () => string {
  beforeAll(() => {
    builtRelease.dir = mkdtempSync(join(tmpdir(), 'deep-3978-release-'));
    builtRelease.error = cargoError(['build', '--release', '--locked', '-p', 'deep-physics-rapier', '--bin', 'deep-physics']);
    builtRelease.bin = join(builtRelease.dir, 'deep-physics');
    if (builtRelease.error === '') copyFileSync(join(TARGET, 'release', 'deep-physics'), builtRelease.bin);
  }, TIMEOUT);
  afterAll(() => { if (builtRelease.dir) rmSync(builtRelease.dir, { recursive: true, force: true }); });
  return () => {
    expect(builtRelease.error ?? 'not built', 'deep-physics builds in release').toBe('');
    expect(existsSync(builtRelease.bin!), 'the release deep-physics exists').toBe(true);
    return builtRelease.bin!;
  };
}

export interface Timed { threads: number; ms: number[]; p95: number; wall: number; load: number; idle: number | null }

const p95 = (ms: readonly number[]): number => [...ms].sort((a, b) => a - b)[Math.ceil(0.95 * ms.length) - 1]!;

export interface Bench {
  idleMark(): unknown;
  idleSince(mark: unknown): number | null;
  fingerprint(): Record<string, unknown>;
  references: { model: string; chip: string; memoryBytes: number; name: string }[];
}
export const bench = (): Promise<Bench> => import(join(REPO, 'scripts', 'benchmark.mjs')) as Promise<Bench>;

export function timed(b: Bench, bin: string, w: JsonObject, threads: number): Timed {
  const load = loadavg()[0]!;
  const mark = b.idleMark();
  const [r] = ask(bin, [timeCall(w, STEPS, threads)]);
  const idle = b.idleSince(mark);
  expect(r!['ok'], `time on ${threads} threads answers: ${show(r).slice(0, 800)}`).toBe(true);
  expect(r!['threads'], `time's reply names the ${threads} threads it stepped on`).toBe(threads);
  const ms = arr(r!['ms'], 'time: ms').map((x, i) => num(x, `ms[${i}]`));
  expect(ms.length, 'time: one ms a step').toBe(STEPS);
  return { threads, ms, p95: p95(ms), wall: ms.reduce((s, x) => s + x, 0), load, idle };
}

export function offReference(b: Bench, runs: Timed[]): string[] {
  const m = b.fingerprint();
  const off: string[] = [];
  if (!b.references.some((r) => r.model === m['model'] && r.chip === m['chip'] && r.memoryBytes === m['memoryBytes'])) off.push(`${String(m['model'])} (${String(m['chip'])}) is none of the reference Macs`);
  if (m['power'] !== 'ac') off.push(`power is ${String(m['power'])}, not mains`);
  if (m['lowPowerMode'] !== false) off.push(`Low Power Mode is ${String(m['lowPowerMode'])}`);
  if (m['thermalState'] !== 'nominal') off.push(`the thermal state is ${String(m['thermalState'])}`);
  const cores = cpus().length;
  for (const r of runs) {
    if (r.idle === null || r.idle < 1000) off.push(`the ${r.threads}-thread run left ${r.idle === null ? 'unread' : (r.idle / 1000).toFixed(2)} cores idle, under one: loaded`);
    if (r.load > cores - 4) off.push(`the 1-minute load was ${r.load.toFixed(1)} at the ${r.threads}-thread run's start, above ${cores - 4} (${cores} cores less the 4 threads): loaded`);
  }
  return off;
}
