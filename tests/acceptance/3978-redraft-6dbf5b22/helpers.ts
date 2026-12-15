import { spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdtempSync, rmSync } from 'node:fs';
import { cpus, loadavg, tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, expect } from 'vitest';
import {
  REPO, TARGET, TIMEOUT, arr, box, cargoError, num, obj, show, sphere, world,
  type JsonObject, type JsonValue
} from '../1918/helpers.ts';

export { TIMEOUT } from '../1918/helpers.ts';

export const CRITERION = '#3978.6dbf5b22';

const MIB = 1024 * 1024;
export const STEPS = 600;
const STACKS = 40;
const BRICKS = 99;
const SLEEPERS = 6000;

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
  brick: { friction: 0.6, restitution: 0, density: 500 },
  ball: { friction: 0.3, restitution: 1, density: 100 },
  crate: { friction: 0.6, restitution: 0, density: 500 },
};

const SHAPES: JsonObject = {
  floor: box([120, 0.1, 120]),
  brick: box([BRICK / 2, LAYER / 2, BRICK / 2]),
  ball: sphere(0.1),
  crate: box([0.1, 0.1, 0.1]),
};

export function fourThousandActive(): JsonObject {
  const bodies: JsonObject = { floor: { kind: 'static', shapes: [{ shape: 'floor', contact_material: 'ground' }], pose: { pos: [0, -0.1, 0] } } };
  for (let s = 0; s < STACKS; s++) wall(s, ...wallAt(s), bodies);
  for (let n = 0; n < SLEEPERS; n++) {
    bodies[sleeperId(n)] = { kind: 'dynamic', shapes: [{ shape: 'crate', contact_material: 'crate' }], pose: { pos: [-30 + 0.6 * (n % 100), 0.1, 20 + 0.6 * Math.floor(n / 100)] } };
  }
  return world({
    seed: 3978,
    parallel_islands: true,
    capacity: { bodies: Object.keys(bodies).length, shapes: Object.keys(bodies).length * 2, joints: 0, contacts: 131072, particles: 0 },
    solver: { sleep: { on: true, speed: 0.05, time: 0.05 } },
    checkpoint: { every: 300, budget: 256 * MIB },
    contact_materials: MATERIALS,
    shapes: SHAPES,
    bodies,
  });
}

function timeOnce(bin: string, w: JsonObject, threads: number): JsonObject {
  const what = `deep-physics time on ${threads} threads`;
  const run = spawnSync(bin, [], { cwd: REPO, input: `${JSON.stringify({ call: 'time', world: w, steps: STEPS, threads })}\n`, encoding: 'utf8', maxBuffer: 1024 * MIB, timeout: TIMEOUT - 300_000, killSignal: 'SIGKILL' });
  const code = (run.error as NodeJS.ErrnoException | undefined)?.code;
  expect(code === 'ETIMEDOUT' ? 'timed out' : '', `${what} finished in time`).toBe('');
  if (run.error && code !== 'EPIPE') throw Error(`${what}: ${run.error.message}`);
  expect(run.status, `${what} exits 0; stdout: ${(run.stdout ?? '').slice(0, 1000)}; stderr: ${(run.stderr ?? '').slice(-1500)}`).toBe(0);
  const lines = (run.stdout ?? '').split('\n').filter((l) => l !== '');
  expect(lines.length, `${what}: one reply`).toBe(1);
  return obj(JSON.parse(lines[0]!) as JsonValue, `${what}: reply`);
}

const builtRelease: { bin?: string; error?: string; dir?: string } = {};
export function prebuildRelease(): () => string {
  beforeAll(() => {
    builtRelease.dir = mkdtempSync(join(tmpdir(), 'deep-3978-redraft-'));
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

export interface Bench {
  idleMark(): unknown;
  idleSince(mark: unknown): number | null;
  fingerprint(): Record<string, unknown>;
  references: { model: string; chip: string; memoryBytes: number; name: string }[];
}
export const bench = (): Promise<Bench> => import(join(REPO, 'scripts', 'benchmark.mjs')) as Promise<Bench>;

export interface Timed { threads: number; p95: number; wall: number; load: number; idle: number | null }

const p95 = (ms: readonly number[]): number => [...ms].sort((a, b) => a - b)[Math.ceil(0.95 * ms.length) - 1]!;

export function timed(b: Bench, bin: string, w: JsonObject, threads: number): Timed {
  const load = loadavg()[0]!;
  const mark = b.idleMark();
  const r = timeOnce(bin, w, threads);
  const idle = b.idleSince(mark);
  expect(r['ok'], `time on ${threads} threads answers: ${show(r).slice(0, 800)}`).toBe(true);
  expect(r['threads'], `time's reply names the ${threads} threads it stepped on`).toBe(threads);
  const ms = arr(r['ms'], 'time: ms').map((x, i) => num(x, `ms[${i}]`));
  expect(ms.length, 'time: one ms a step').toBe(STEPS);
  return { threads, p95: p95(ms), wall: ms.reduce((s, x) => s + x, 0), load, idle };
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
