import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { importUrdf } from '../../../packages/jobs/import/urdf/urdf.mjs';
import { REPO, TIMEOUT, isObject, physicsBin, show, type JsonObject, type JsonValue } from '../191/helpers.ts';

export { TIMEOUT, prebuild, wasm32, type JsonObject, type JsonValue } from '../191/helpers.ts';
export { onLane } from '../2012/helpers.ts';

export const AC = {
  1: '#4355.0952dd12', 2: '#4355.2f600221', 3: '#4355.359cccf1', 4: '#4355.a40977c7', 5: '#4355.183952d0',
} as const;

export const PLANTED = 'inertia_off_diagonal_dropped';
export const RATE = 120;
export const BODY = 'top';
export const TENSOR = [0.055, 0.055, 0.1, -0.045, 0, 0];
export const DIAGONAL = [0.01, 0.1, 0.1];
export const TURN_ABOUT_Z = [0, 0, 45];
export const TORQUE = [1, 0, 0];
export const ARM = 1;

const DEG = 180 / Math.PI;
export const toDegrees = (v: number[]): number[] => v.map((x) => x * DEG);

export function expectedSpin(): number[] {
  const [xx, yy, zz, xy, xz, yz] = TENSOR as [number, number, number, number, number, number];
  const m = [[xx, xy, xz], [xy, yy, yz], [xz, yz, zz]];
  const det = m[0]![0]! * (m[1]![1]! * m[2]![2]! - m[1]![2]! * m[2]![1]!)
    - m[0]![1]! * (m[1]![0]! * m[2]![2]! - m[1]![2]! * m[2]![0]!)
    + m[0]![2]! * (m[1]![0]! * m[2]![1]! - m[1]![1]! * m[2]![0]!);
  const cof = (r: number, c: number): number => {
    const rows = [0, 1, 2].filter((i) => i !== r);
    const cols = [0, 1, 2].filter((j) => j !== c);
    const minor = m[rows[0]!]![cols[0]!]! * m[rows[1]!]![cols[1]!]! - m[rows[0]!]![cols[1]!]! * m[rows[1]!]![cols[0]!]!;
    return ((r + c) % 2 === 0 ? 1 : -1) * minor;
  };
  const inverse = [0, 1, 2].map((r) => [0, 1, 2].map((c) => cof(c, r) / det));
  return inverse.map((row) => row.reduce((s, x, k) => s + (x * TORQUE[k]!) / RATE, 0));
}

export function body(inertia: number[], rot?: number[]): JsonObject {
  return { kind: 'dynamic', shapes: [{ shape: 'ball', contact_material: 'm' }], pose: { pos: [0, 0, 0], ...(rot ? { rot } : {}) }, mass: 1, inertia, sleep: false };
}

export function world(top: JsonObject): JsonObject {
  return {
    kind: 'physics.world@1', dimensions: 3, step_rate: RATE, substeps: 4, gravity: [0, 0, 0], seed: 4355, mode: 'dynamic',
    capacity: { bodies: 2, shapes: 2, joints: 0, contacts: 8, particles: 0 },
    backend: { name: 'rapier3d', version: '=0.36.1' },
    contact_materials: { m: { friction: 0.5, restitution: 0, density: 1000 } },
    shapes: { ball: { kind: 'sphere', radius: 0.1 } },
    bodies: { [BODY]: top },
    inputs: { twist: { kind: 'poke', targets: [BODY] } },
  };
}

export function couple(): JsonObject[] {
  const half = TORQUE[0]! / RATE / (2 * ARM);
  return [
    { step: 0, kind: 'poke', target: BODY, data: { point: [0, 0, ARM], impulse: [0, -half, 0] } },
    { step: 0, kind: 'poke', target: BODY, data: { point: [0, 0, -ARM], impulse: [0, half, 0] } },
  ];
}

export interface Asked { problem: string; replies: JsonObject[] }

export function ask(calls: JsonObject[], planted?: string): Asked {
  const args = planted ? ['--planted', planted] : [];
  const what = `deep-physics ${args.join(' ')}`.trim();
  const run = spawnSync(physicsBin('shipped'), args, { cwd: REPO, input: `${calls.map((c) => JSON.stringify(c)).join('\n')}\n`, encoding: 'utf8', maxBuffer: 1 << 30, timeout: TIMEOUT - 300_000, killSignal: 'SIGKILL' });
  const code = (run.error as NodeJS.ErrnoException | undefined)?.code;
  if (code === 'ETIMEDOUT') return { problem: `INCONCLUSIVE: ${what} did not finish within its timeout; this is not a pass`, replies: [] };
  if (run.error && code !== 'EPIPE') return { problem: `BLOCKED: ${what} could not run: ${run.error.message}`, replies: [] };
  const stdout = run.stdout ?? '';
  if (run.status !== 0) return { problem: `${what} exits ${run.status}, not 0; stdout: ${stdout.slice(0, 400)}; stderr: ${(run.stderr ?? '').slice(-400)}`, replies: [] };
  const lines = stdout.split('\n').filter((l) => l !== '');
  if (lines.length !== calls.length) return { problem: `${what} answers ${lines.length} lines to ${calls.length} calls`, replies: [] };
  const replies = lines.map((l) => JSON.parse(l) as JsonValue).filter(isObject);
  const bad = replies.findIndex((r) => r['ok'] !== true);
  if (bad >= 0) return { problem: `${what}: reply ${bad} isn't ok: ${show(replies[bad])}`, replies };
  return { problem: '', replies };
}

export function spinAfterOneStep(top: JsonObject, planted?: string): { problem: string; spin: number[] } {
  const { problem, replies } = ask([{ call: 'bake', world: world(top), track: couple(), steps: 1 }], planted);
  if (problem) return { problem, spin: [] };
  const bodies = replies[0]!['bodies'];
  const series = isObject(bodies) && Array.isArray(bodies[BODY]) ? bodies[BODY] : [];
  const after = series[1];
  const angular = isObject(after) && Array.isArray(after['angular']) ? after['angular'].map(Number) : [];
  if (angular.length !== 3) return { problem: `${BODY}: the bake holds no angular velocity after one step: ${show(series)}`, spin: [] };
  return { problem: '', spin: angular };
}

export function spinFailures(gotDeg: number[], wantRad: number[], share: number): string[] {
  const want = toDegrees(wantRad);
  const scale = Math.hypot(...want);
  const names = ['ω_x', 'ω_y', 'ω_z'];
  return want.flatMap((w, i) => {
    const room = share * (w === 0 ? scale : Math.abs(w));
    const g = gotDeg[i]!;
    return Math.abs(g - w) <= room ? [] : [`${BODY}: ${names[i]} after one step is ${g.toFixed(4)} °/s, not ${w.toFixed(4)} °/s within ${share * 100}%`];
  });
}

export function checkIssues(w: JsonObject): { problem: string; issues: JsonObject[] } {
  const { problem, replies } = ask([{ call: 'check', world: w }]);
  const reply = replies[0] ?? {};
  return { problem, issues: Array.isArray(reply['issues']) ? reply['issues'].filter(isObject) : [] };
}

export const errorsOf = (issues: JsonObject[]): JsonObject[] => issues.filter((i) => i['severity'] === 'error');

const FIXTURES = fileURLToPath(new URL('./fixtures/', import.meta.url));
export const fixtureText = (name: string): string => readFileSync(join(FIXTURES, name), 'utf8');
export const sha256 = (bytes: string | Uint8Array): string => createHash('sha256').update(bytes).digest('hex');

export interface Imported { problem: string; world: JsonObject; dropped: JsonObject[] }

export function importedRobot(file: string): Imported {
  const out = importUrdf({ from: 'urdf' }, fixtureText(file));
  if (out.refused !== undefined) return { problem: `the import refuses ${file}: ${out.refused}`, world: {}, dropped: [] };
  const document = JSON.parse(String(out.document)) as JsonObject;
  const report = JSON.parse(String(out.report)) as JsonObject;
  const worlds = isObject(document['worlds']) ? Object.values(document['worlds']).filter(isObject) : [];
  if (worlds.length !== 1) return { problem: `${file} imports to ${worlds.length} worlds, not one`, world: {}, dropped: [] };
  return { problem: '', world: worlds[0]!, dropped: Array.isArray(report['dropped']) ? report['dropped'].filter(isObject) : [] };
}

type M3 = number[][];
const mul = (a: M3, b: M3): M3 => [0, 1, 2].map((i) => [0, 1, 2].map((j) => a[i]![0]! * b[0]![j]! + a[i]![1]! * b[1]![j]! + a[i]![2]! * b[2]![j]!));
const transpose = (a: M3): M3 => [0, 1, 2].map((i) => [0, 1, 2].map((j) => a[j]![i]!));
const Z_UP_TO_Y_UP: M3 = [[1, 0, 0], [0, 0, 1], [0, -1, 0]];

function rpy([r, p, y]: number[]): M3 {
  const rx: M3 = [[1, 0, 0], [0, Math.cos(r!), -Math.sin(r!)], [0, Math.sin(r!), Math.cos(r!)]];
  const ry: M3 = [[Math.cos(p!), 0, Math.sin(p!)], [0, 1, 0], [-Math.sin(p!), 0, Math.cos(p!)]];
  const rz: M3 = [[Math.cos(y!), -Math.sin(y!), 0], [Math.sin(y!), Math.cos(y!), 0], [0, 0, 1]];
  return mul(rz, mul(ry, rx));
}

export interface UrdfInertial { ixx: number; iyy: number; izz: number; ixy: number; ixz: number; iyz: number; rpy: number[] }

export function tensorInOurAxes(i: UrdfInertial): number[] {
  const t: M3 = [[i.ixx, i.ixy, i.ixz], [i.ixy, i.iyy, i.iyz], [i.ixz, i.iyz, i.izz]];
  const q = mul(Z_UP_TO_Y_UP, rpy(i.rpy));
  const m = mul(q, mul(t, transpose(q)));
  return [m[0]![0]!, m[1]![1]!, m[2]![2]!, m[0]![1]!, m[0]![2]!, m[1]![2]!];
}

export function inertiaFailures(w: JsonObject, id: string, want: number[]): string[] {
  const bodies = isObject(w['bodies']) ? w['bodies'] : {};
  const b = bodies[id];
  const got = isObject(b) ? b['inertia'] : undefined;
  if (!Array.isArray(got) || got.length !== 6) return [`${id}: its body's inertia is ${show(got)}, not the six entries ${JSON.stringify(want.map((x) => +x.toFixed(9)))}`];
  const scale = Math.max(...want.map(Math.abs));
  const off = want.findIndex((x, k) => !(Math.abs(Number(got[k]) - x) <= 1e-9 * scale));
  return off < 0 ? [] : [`${id}: its body's inertia is ${show(got)}, not ${JSON.stringify(want.map((x) => +x.toFixed(9)))} (entry ${off})`];
}

export interface Digest { problem: string; stepHashes: string; bakeBytes: string }

export function bakeDigest(w: JsonObject, track: JsonValue, steps: number): Digest {
  const store = mkdtempSync(join(tmpdir(), 'deep-4355-'));
  try {
    const { problem, replies } = ask([{ call: 'bake', world: w, steps, track, store }]);
    if (problem) return { problem, stepHashes: '', bakeBytes: '' };
    const reply = replies[0]!;
    const hashes = Array.isArray(reply['step_hashes']) ? reply['step_hashes'].map(String) : [];
    if (hashes.length !== steps + 1) return { problem: `the bake holds ${hashes.length} step hashes, not ${steps + 1}`, stepHashes: '', bakeBytes: '' };
    return { problem: '', stepHashes: sha256(hashes.join('\n')), bakeBytes: sha256(readFileSync(join(store, `${String(reply['key'])}.json`))) };
  } finally {
    rmSync(store, { recursive: true, force: true });
  }
}

export interface DiagonalWorld { name: string; world: JsonObject; steps: number; track: JsonValue; stepHashes: string; bakeBytes: string }
export const diagonalWorlds = (): DiagonalWorld[] => JSON.parse(fixtureText('diagonal-worlds.json')) as DiagonalWorld[];

export function inertiaLengths(w: JsonObject): number[] {
  const bodies = isObject(w['bodies']) ? Object.values(w['bodies']).filter(isObject) : [];
  return bodies.filter((b) => Array.isArray(b['inertia'])).map((b) => (b['inertia'] as JsonValue[]).length);
}
