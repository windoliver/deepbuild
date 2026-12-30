import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, afterEach, beforeAll, beforeEach, expect } from 'vitest';

type JsonValue = null | boolean | number | string | JsonValue[] | { [key: string]: JsonValue };
type JsonObject = { [key: string]: JsonValue };
type V3 = [number, number, number];
type V2 = [number, number];

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = resolve(HERE, '..', '..', '..');
export const AC = {
  1: 'AC1 #4004.b4b23c9d',
  2: 'AC2 #4004.8080d929',
  3: 'AC3 #4004.50ff1685',
  4: 'AC4 #4004.13b6ccf7',
} as const;
export const TIMEOUT = 7_200_000;
export const MAX_ITERATIONS = 8;
export const OFF_CLOSED_FORM = 'off the closed form';
const WAIT_MINUTES = '60';
const IOR = 1.5;
const BOUND = 1e-4;

const tilde = (text: string): string => text.split(homedir()).join('~').split(tmpdir()).join('<tmp>');
const sha256 = (bytes: Buffer): string => createHash('sha256').update(bytes).digest('hex');
const isObject = (v: JsonValue | undefined): v is JsonObject => typeof v === 'object' && v !== null && !Array.isArray(v);
function obj(v: JsonValue | undefined, what: string): JsonObject {
  expect(isObject(v), `${what} is an object: ${tilde(JSON.stringify(v) ?? 'undefined').slice(0, 1500)}`).toBe(true);
  return v as JsonObject;
}
export function none(failures: readonly string[], what: string): void {
  expect(failures, `${what}:\n  ${failures.slice(0, 40).join('\n  ')}`).toEqual([]);
}
export function failsNaming(failures: readonly string[], name: string, what: string): void {
  expect(failures.length, `${what} fails the check, but the check found nothing wrong`).toBeGreaterThan(0);
  expect(failures.some((f) => f.includes(name)), `${what}: a failure names "${name}"; the failures were:\n  ${failures.slice(0, 40).join('\n  ')}`).toBe(true);
}

const RUSTUP_BIN = '/opt/homebrew/opt/rustup/bin';
function cleanEnv(extra: NodeJS.ProcessEnv = {}): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = {};
  for (const [k, v] of Object.entries(process.env)) if (!k.startsWith('GIT_')) env[k] = v;
  return {
    ...env, CARGO_INCREMENTAL: process.env['CARGO_INCREMENTAL'] ?? '0', CARGO_PROFILE_DEV_DEBUG: process.env['CARGO_PROFILE_DEV_DEBUG'] ?? '0',
    DEEP_LEASE_WAIT: process.env['DEEP_LEASE_WAIT'] ?? WAIT_MINUTES, ...(existsSync(RUSTUP_BIN) ? { PATH: `${RUSTUP_BIN}:${process.env['PATH'] ?? ''}` } : {}), ...extra,
  };
}
const quiet = (text: string): string => text.split('\n').filter((l) => !/Blocking waiting|Compiling|Downloaded|Downloading/.test(l)).join('\n');
const TARGET = resolve(REPO, process.env['CARGO_TARGET_DIR'] ?? 'target');
function leasedBuild(): string {
  const args = ['cargo', 'build', '--locked', '-p', 'deep-gpu-layer', '--bin', 'deep-gpu', '--features', 'test-seam'];
  const r = spawnSync(join(REPO, 'scripts', 'lease'), args, { cwd: REPO, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024, env: cleanEnv({ CARGO_TARGET_DIR: TARGET }) });
  const said = tilde(quiet(`${r.error?.message ?? ''}\n${r.stdout ?? ''}\n${r.stderr ?? ''}`)).slice(-4000);
  if (r.status === 0) return '';
  if (/no grant/i.test(said)) return `INCONCLUSIVE: the build never started: no build grant within ${WAIT_MINUTES} minutes: ${said}; this is not a pass`;
  return `scripts/lease ${args.join(' ')} failed: ${said}`;
}
export function useGpu(): () => string {
  let dir = ''; let error = '';
  beforeAll(() => {
    dir = mkdtempSync(join(tmpdir(), 'deep-4004-bin-'));
    error = leasedBuild();
    if (error === '') copyFileSync(join(TARGET, 'debug', 'deep-gpu'), join(dir, 'deep-gpu'));
  }, TIMEOUT);
  afterAll(() => { if (dir) rmSync(dir, { recursive: true, force: true }); dir = ''; });
  return () => {
    if (error.startsWith('INCONCLUSIVE:')) expect.fail(error);
    expect(error, 'deep-gpu builds with the test seam').toBe('');
    return join(dir, 'deep-gpu');
  };
}
export function useDir(): () => string {
  let dir = '';
  beforeEach(() => { dir = mkdtempSync(join(tmpdir(), 'deep-4004-')); });
  afterEach(() => { if (dir) rmSync(dir, { recursive: true, force: true }); dir = ''; });
  return () => dir;
}
export function sub(dir: string, name: string): string {
  const path = join(dir, name);
  mkdirSync(path, { recursive: true });
  return path;
}

const add = (a: V3, b: V3): V3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const minus = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const times = (a: V3, s: number): V3 => [a[0] * s, a[1] * s, a[2] * s];
const dot = (a: V3, b: V3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const length = (a: V3): number => Math.hypot(...a);
const unit = (a: V3): V3 => times(a, 1 / length(a));
const f32 = (a: V3): V3 => [Math.fround(a[0]), Math.fround(a[1]), Math.fround(a[2])];

export interface Mesh { positions: V3[]; normals: V3[]; triangles: V3[] }
export interface Job { receiver: V3; light: V3; lightNormal: V3 }
interface Disk { centre: V3; radius: number }
export interface Shape { name: string; mesh: Mesh; receivers: Disk; light: Disk }

const THICKNESS = 0.05;
const HALF_WIDTH = 0.1;
const RADIUS = 0.05;
function slabMesh(): Mesh {
  const face = (z: number): V3[] => [[-HALF_WIDTH, -HALF_WIDTH, z], [HALF_WIDTH, -HALF_WIDTH, z], [HALF_WIDTH, HALF_WIDTH, z], [-HALF_WIDTH, HALF_WIDTH, z]];
  const facing = (z: number): V3[] => Array.from({ length: 4 }, (): V3 => [0, 0, z]);
  return { positions: [...face(0), ...face(THICKNESS)], normals: [...facing(-1), ...facing(1)], triangles: [[0, 2, 1], [0, 3, 2], [4, 5, 6], [4, 6, 7]] };
}
function sphereMesh(): Mesh {
  const g = (1 + Math.sqrt(5)) / 2;
  const corners: V3[] = [[-1, g, 0], [1, g, 0], [-1, -g, 0], [1, -g, 0], [0, -1, g], [0, 1, g], [0, -1, -g], [0, 1, -g], [g, 0, -1], [g, 0, 1], [-g, 0, -1], [-g, 0, 1]];
  const normals = corners.map(unit);
  let triangles: V3[] = [[0, 11, 5], [0, 5, 1], [0, 1, 7], [0, 7, 10], [0, 10, 11], [1, 5, 9], [5, 11, 4], [11, 10, 2], [10, 7, 6], [7, 1, 8], [3, 9, 4], [3, 4, 2], [3, 2, 6], [3, 6, 8], [3, 8, 9], [4, 9, 5], [2, 4, 11], [6, 2, 10], [8, 6, 7], [9, 8, 1]];
  for (let level = 0; level < 5; level++) {
    const middles = new Map<string, number>();
    const middle = (a: number, b: number): number => {
      const key = a < b ? `${a},${b}` : `${b},${a}`;
      const known = middles.get(key);
      if (known !== undefined) return known;
      normals.push(unit(add(normals[a]!, normals[b]!)));
      middles.set(key, normals.length - 1);
      return normals.length - 1;
    };
    triangles = triangles.flatMap(([a, b, c]): V3[] => { const ab = middle(a, b); const bc = middle(b, c); const ca = middle(c, a); return [[a, ab, ca], [b, bc, ab], [c, ca, bc], [ab, bc, ca]]; });
  }
  return { positions: normals.map((n) => times(n, RADIUS)), normals, triangles };
}
export const SLAB: Shape = { name: 'the slab', mesh: slabMesh(), receivers: { centre: [-0.15, 0, -0.5], radius: 0.05 }, light: { centre: [0.3, 0, 1.05], radius: 0.02 } };
export const SPHERE: Shape = { name: 'the sphere', mesh: sphereMesh(), receivers: { centre: [0.05, 0, -0.2], radius: 0.01 }, light: { centre: [0, 0, 0.5], radius: 0.005 } };

function uniform(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4_294_967_296;
  };
}
function onDisk(d: Disk, random: () => number): V3 {
  const angle = 2 * Math.PI * random(); const r = d.radius * Math.sqrt(random());
  return f32([d.centre[0] + r * Math.cos(angle), d.centre[1] + r * Math.sin(angle), d.centre[2]]);
}
export function receivers(shape: Shape, count: number): Job[] {
  const random = uniform(4004);
  return Array.from({ length: count }, () => ({ receiver: onDisk(shape.receivers, random), light: onDisk(shape.light, random), lightNormal: [0, 0, -1] }));
}
export function grazingJobs(which: 'light' | 'receiver', count: number): Job[] {
  const [receiver, light]: [Disk, Disk] = which === 'light'
    ? [SLAB.receivers, { centre: [0.3, 0, THICKNESS], radius: 0.02 }]
    : [{ centre: [-0.3, 0, 0], radius: 0.05 }, SLAB.light];
  const random = uniform(40_043);
  return Array.from({ length: count }, () => ({ receiver: onDisk(receiver, random), light: onDisk(light, random), lightNormal: [0, 0, -1] }));
}

export interface Walk { converged: boolean; iterations: number; weight: number; vertices: [V3, V3] }
export interface Solved { sha: string; bytes: Buffer; walks: Walk[]; notFinite: number }
export type Planted = 'manifold_ignores_ior_ratio';
const FIELDS = 9;
function writeBytes(dir: string, name: string, numbers: Float32Array | Uint32Array): string {
  const path = join(dir, name);
  writeFileSync(path, Buffer.from(numbers.buffer, numbers.byteOffset, numbers.byteLength));
  return path;
}
export function solve(bin: string, out: string, o: { mesh: Mesh; jobs: Job[]; threads: number; planted?: Planted | undefined }): Solved {
  const call: JsonObject = {
    call: 'final_manifold', ior: IOR, chain: ['refract', 'refract'], caustics: { enabled: true, max_iterations: MAX_ITERATIONS, max_chain: 2 },
    mesh: {
      positions: writeBytes(out, 'positions.f32', Float32Array.from(o.mesh.positions.flat())),
      normals: writeBytes(out, 'normals.f32', Float32Array.from(o.mesh.normals.flat())),
      indices: writeBytes(out, 'indices.u32', Uint32Array.from(o.mesh.triangles.flat())),
    },
    jobs: writeBytes(out, 'jobs.f32', Float32Array.from(o.jobs.flatMap((j) => [...j.receiver, ...j.light, ...j.lightNormal]))),
    seed: 4004, frame: 0, threads: o.threads,
  };
  const args = ['run', ...(o.planted ? ['--planted', o.planted] : [])]; const name = `deep-gpu ${args.join(' ')}`;
  const r = spawnSync(bin, args, { cwd: REPO, input: `${JSON.stringify({ out, calls: [call] })}\n`, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024, timeout: 1_800_000, killSignal: 'SIGKILL', env: cleanEnv() });
  expect(r.error, `${name} ran: ${r.error?.message}`).toBeUndefined();
  const stdout = r.stdout ?? '';
  expect(r.status, `${name} exited 0 (${r.signal ?? 'no signal'}); stdout: ${tilde(stdout.slice(0, 1500))}; stderr: ${tilde((r.stderr ?? '').slice(-3000))}`).toBe(0);
  const answer = obj(JSON.parse(stdout.trim()) as JsonValue, `${name}: the answer`);
  expect(answer['ok'], `${name} answered the run: ${tilde(stdout.slice(0, 1500))}`).toBe(true);
  const reply = obj((answer['replies'] as JsonValue[] | undefined)?.[0], `${name}: the final_manifold reply`);
  expect(reply['code'], `${name}: final_manifold answered, not refused or failed: ${tilde(JSON.stringify(reply)).slice(0, 1500)}`).toBeUndefined();
  expect(reply['threads'], `${name}: the walks were solved on ${o.threads} threads`).toBe(o.threads);
  expect(reply['solved'], `${name}: solved is a SHA-256`).toMatch(/^[0-9a-f]{64}$/);
  const sha = reply['solved'] as string; const bytes = readFileSync(join(out, `${sha}.f32`));
  expect(sha256(bytes), `${name}: the solved file hashes to its name`).toBe(sha);
  expect(bytes.length, `${name}: the solved file holds ${FIELDS} f32 a job`).toBe(o.jobs.length * FIELDS * 4);
  let notFinite = 0;
  const walks = o.jobs.map((_, i): Walk => {
    const at = (k: number): number => { const v = bytes.readFloatLE((i * FIELDS + k) * 4); if (!Number.isFinite(v)) notFinite += 1; return v; };
    const [converged, iterations, weight] = [at(0), at(1), at(2)];
    expect([0, 1], `${name}: job ${i}'s converged field is 0 or 1`).toContain(converged);
    return { converged: converged === 1, iterations, weight, vertices: [[at(3), at(4), at(5)], [at(6), at(7), at(8)]] };
  });
  return { sha, bytes, walks, notFinite };
}

function bisect(f: (x: number) => number, from: number, to: number): number {
  let [lo, hi] = [from, to]; const rising = f(hi) > f(lo);
  for (let i = 0; i < 100; i++) { const mid = (lo + hi) / 2; if ((f(mid) < 0) === rising) lo = mid; else hi = mid; }
  return (lo + hi) / 2;
}
function slabSolution(j: Job): { vertices: [V3, V3]; weight: number } {
  const across: V3 = [j.light[0] - j.receiver[0], j.light[1] - j.receiver[1], 0]; const distance = length(across); const along = times(across, 1 / distance);
  const below = -j.receiver[2]; const above = j.light[2] - THICKNESS;
  const inside = (s: number): number => s / Math.sqrt(IOR * IOR - s * s);
  const inAir = (s: number): number => s / Math.sqrt(1 - s * s);
  const reach = (s: number): number => (below + above) * inAir(s) + THICKNESS * inside(s);
  const s = bisect((x) => reach(x) - distance, 0, 1 - 1e-12);
  const first = add([j.receiver[0], j.receiver[1], 0], times(along, below * inAir(s)));
  const second = add([first[0], first[1], THICKNESS], times(along, THICKNESS * inside(s)));
  const cosAir = Math.sqrt(1 - s * s); const cosGlass = Math.sqrt(1 - (s / IOR) ** 2);
  const reachPerAngle = (below + above) / cosAir ** 2 + (THICKNESS * cosAir) / (IOR * cosGlass ** 3);
  return { vertices: [first, second], weight: s / (distance * reachPerAngle) };
}
interface Exit { side: number; ahead: number; entry: V2; exit: V2 }
function sphereSolutions(j: Job): [V3, V3][] {
  const e = unit(j.receiver); const f = cross(unit(cross(j.receiver, j.light)), e);
  const from = length(j.receiver); const light: V2 = [dot(j.light, e), dot(j.light, f)];
  const trace = (angle: number): Exit => {
    const p: V2 = [Math.cos(angle), Math.sin(angle)];
    const toward: V2 = [RADIUS * p[0] - from, RADIUS * p[1]]; const l = Math.hypot(...toward); const d: V2 = [toward[0] / l, toward[1] / l];
    const cosIn = -(d[0] * p[0] + d[1] * p[1]); const cosGlass = Math.sqrt(1 - (1 - cosIn * cosIn) / (IOR * IOR)); const bend = cosIn / IOR - cosGlass;
    const q: V2 = [d[0] / IOR + bend * p[0], d[1] / IOR + bend * p[1]];
    const w: V2 = [p[0] + 2 * cosGlass * q[0], p[1] + 2 * cosGlass * q[1]];
    const out: V2 = [IOR * q[0] + (cosIn - IOR * cosGlass) * w[0], IOR * q[1] + (cosIn - IOR * cosGlass) * w[1]];
    const left: V2 = [light[0] - RADIUS * w[0], light[1] - RADIUS * w[1]];
    return { side: out[0] * left[1] - out[1] * left[0], ahead: out[0] * left[0] + out[1] * left[1], entry: p, exit: w };
  };
  const horizon = Math.acos(RADIUS / from); const steps = 4001;
  const angles = Array.from({ length: steps }, (_, i) => horizon * ((2 * (i + 0.5)) / steps - 1));
  const inWorld = (p: V2): V3 => times(add(times(e, p[0]), times(f, p[1])), RADIUS);
  return angles.slice(1).flatMap((angle, i): [V3, V3][] => {
    const before = angles[i]!;
    if (trace(before).side * trace(angle).side > 0) return [];
    const root = trace(bisect((a) => trace(a).side, before, angle));
    return root.ahead > 0 ? [[inWorld(root.entry), inWorld(root.exit)]] : [];
  });
}

const PAIRS = 16;
const WALKS = 64;
function againstClosedForm(bin: string, dir: string, shape: Shape, solution: (j: Job) => [V3, V3], least: number, planted?: Planted): string[] {
  const pairs = receivers(shape, PAIRS);
  const jobs = pairs.flatMap((pair) => Array.from({ length: WALKS }, () => pair));
  const { walks, notFinite } = solve(bin, dir, { mesh: shape.mesh, jobs, threads: 1, planted });
  return [
    ...(notFinite === 0 ? [] : [`${notFinite} values are NaN or infinite`]),
    ...walks.flatMap((w, i) => (w.iterations <= MAX_ITERATIONS ? [] : [`walk ${i} took ${w.iterations} iterations`])),
    ...pairs.flatMap((pair, p) => {
      const exact = solution(pair); const found = walks.slice(p * WALKS, (p + 1) * WALKS).filter((w) => w.converged);
      return [
        ...(found.length >= least ? [] : [`receiver ${p}: ${found.length} of ${WALKS} seeded walks converged, under ${least}`]),
        ...found.flatMap((w) => w.vertices.flatMap((v, k) => {
          const off = length(minus(v, exact[k]!));
          return off <= BOUND ? [] : [`receiver ${p}: vertex ${k + 1} is ${off.toExponential(2)} m ${OFF_CLOSED_FORM}`];
        })),
      ];
    }),
  ];
}
export function slabAgainstClosedForm(bin: string, dir: string, planted?: Planted): string[] {
  return againstClosedForm(bin, dir, SLAB, (j) => slabSolution(j).vertices, WALKS / 2, planted);
}
export function sphereAgainstClosedForm(bin: string, dir: string): string[] {
  return againstClosedForm(bin, dir, SPHERE, (j) => {
    const all = sphereSolutions(j);
    expect(all.length, 'the sphere has one Snell path from this receiver to this light point').toBe(1);
    return all[0]!;
  }, 1);
}
export function slabWeightFailures(jobs: Job[], walks: Walk[]): string[] {
  return walks.flatMap((w, i) => {
    if (!w.converged) return [];
    const exact = slabSolution(jobs[i]!).weight; const off = Math.abs(w.weight / exact - 1);
    return off <= 1e-3 ? [] : [`receiver ${i}: weight ${w.weight} is ${off.toExponential(2)} off ${exact} sr/m²`];
  });
}
