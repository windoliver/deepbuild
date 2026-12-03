import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { importUrdf } from '../../../packages/jobs/import/urdf/urdf.mjs';
import { REPO, TIMEOUT, isObject, physicsBin, show, type JsonObject, type JsonValue } from '../191/helpers.ts';
import { about, apply, fromQuat, mul, toQuat, transpose, type Mat3, type Quat, type Vec3 } from '../3035/model.ts';

export { TIMEOUT, fixturesOf, kitCall, kitReport, physics, prebuild, wasm32, type JsonObject, type JsonValue } from '../191/helpers.ts';
export { about, mul, type Mat3, type Vec3 } from '../3035/model.ts';

export const AC = {
  1: '#4352.0e8581b9', 2: '#4352.33235061', 3: '#4352.7d03334b', 4: '#4352.354ab926', 5: '#4352.b8710ab9', 6: '#4352.41db39c3',
} as const;

export const PLANTED = 'joint_ignores_frame_b_axis';
export const X: Vec3 = [1, 0, 0];
export const Y: Vec3 = [0, 1, 0];
export const Z: Vec3 = [0, 0, 1];
export const ONE_SECOND = 120;
export const BODY_B = 'body_b';
export const JOINT = 'pin';

const FIXTURES = fileURLToPath(new URL('./fixtures/', import.meta.url));
export const fixtureText = (name: string): string => readFileSync(join(FIXTURES, name), 'utf8');
export const sha256 = (bytes: string | Uint8Array): string => createHash('sha256').update(bytes).digest('hex');
const fix = (x: number, digits = 6): string => (Number.isFinite(x) ? String(+x.toFixed(digits)) : String(x));
const DEG = 180 / Math.PI;

export const quatOf = (m: Mat3): Quat => toQuat(m);
export const B_REST: Mat3 = about(X, -90);
export const B_TURNED_30: Mat3 = mul(about(Y, 30), B_REST);
export const B_COMPOUND: Mat3 = mul(about(X, -90), about(Y, 60));

export interface Asked { problem: string; replies: JsonObject[] }

export function ask(calls: JsonObject[], planted?: string): Asked {
  const args = planted ? ['--planted', planted] : [];
  const what = `deep-physics ${args.join(' ')}`.trim();
  const run = spawnSync(physicsBin('shipped'), args, { cwd: REPO, input: `${calls.map((c) => JSON.stringify(c)).join('\n')}\n`, encoding: 'utf8', maxBuffer: 1 << 30, timeout: TIMEOUT - 300_000, killSignal: 'SIGKILL' });
  const code = (run.error as NodeJS.ErrnoException | undefined)?.code;
  if (code === 'ETIMEDOUT') return { problem: `INCONCLUSIVE: ${what} did not finish within its timeout; this is not a pass`, replies: [] };
  if (run.error && code !== 'EPIPE') return { problem: `BLOCKED: ${what} could not run: ${run.error.message}`, replies: [] };
  const stdout = run.stdout ?? '';
  if (run.status !== 0) return { problem: `${what} exits ${run.status}, not 0; stdout: ${stdout.slice(0, 400)}`, replies: [] };
  const lines = stdout.split('\n').filter((l) => l !== '');
  if (lines.length !== calls.length) return { problem: `${what} answers ${lines.length} lines to ${calls.length} calls`, replies: [] };
  const replies = lines.map((l) => JSON.parse(l) as JsonValue).filter(isObject);
  const bad = replies.findIndex((r) => r['ok'] !== true);
  if (bad >= 0) return { problem: `${what}: reply ${bad} isn't ok: ${show(replies[bad])}`, replies };
  return { problem: '', replies };
}

export interface PairOptions { kind: 'hinge' | 'slider'; bRot: Mat3; joint?: JsonObject; axisA?: Vec3; axisB?: Vec3 }

export function pairWorld(o: PairOptions): JsonObject {
  return {
    kind: 'physics.world@1', dimensions: 3, step_rate: 120, substeps: 4, gravity: [0, 0, 0], mode: 'dynamic',
    capacity: { bodies: 4, shapes: 4, joints: 2, contacts: 16, particles: 0 },
    contact_materials: { m: { friction: 0.5, restitution: 0, density: 1000 } },
    shapes: { cube: { kind: 'box', half: [0.1, 0.1, 0.1] } },
    bodies: {
      body_a: { kind: 'static', shapes: [{ shape: 'cube', contact_material: 'm' }], pose: { pos: [0, 0, 0], rot: [0, 0, 0, 1] } },
      body_b: { kind: 'dynamic', shapes: [{ shape: 'cube', contact_material: 'm' }], pose: { pos: [0, 1, 0], rot: quatOf(o.bRot) }, sleep: false },
    },
    joints: {
      pin: {
        kind: o.kind, a: 'body_a', b: 'body_b',
        frame_a: { anchor: [0, 1, 0], axis: o.axisA ?? Y }, frame_b: { anchor: [0, 0, 0], axis: o.axisB ?? Z },
        ...(o.joint ?? {}),
      },
    },
    outputs: { q: { from: JOINT, read: 'joint_coordinate' } },
  };
}

export const hingeMotor = (degPerS: number): JsonObject => ({ motor: { mode: 'velocity', target: degPerS, max_torque: 1000, hz: 50 } });
export const sliderMotor = (mPerS: number): JsonObject => ({ motor: { mode: 'velocity', target: mPerS, max_force: 1000, hz: 20 } });

export interface Baked { problem: string; q: number[]; pos: Record<string, Vec3[]>; rot: Record<string, Mat3[]> }

export function bakeWorld(world: JsonObject, steps: number, planted?: string): Baked {
  const { problem, replies } = ask([{ call: 'bake', world, steps }], planted);
  const out: Baked = { problem, q: [], pos: {}, rot: {} };
  if (problem) return out;
  const reply = replies[0]!;
  const series = isObject(reply['outputs']) && isObject(reply['outputs']['series']) ? reply['outputs']['series'] : {};
  out.q = Array.isArray(series['q']) ? (series['q'] as JsonValue[]).map(Number) : [];
  const bodies = isObject(reply['bodies']) ? reply['bodies'] : {};
  for (const [id, states] of Object.entries(bodies)) {
    if (!Array.isArray(states)) continue;
    const s = states.filter(isObject);
    out.pos[id] = s.map((x) => x['pos'] as Vec3);
    out.rot[id] = s.map((x) => fromQuat(x['rot'] as Quat));
  }
  if (out.q.length === 0) out.problem = `INCONCLUSIVE: the bake holds no joint_coordinate series q; this is not a pass`;
  return out;
}

export const turnBetween = (a: Mat3, b: Mat3): number => {
  const m = mul(transpose(a), b);
  const c = (m[0][0] + m[1][1] + m[2][2] - 1) / 2;
  return Math.acos(Math.max(-1, Math.min(1, c))) * DEG;
};
export const angleBetween = (u: Vec3, v: Vec3): number => {
  const c = (u[0] * v[0] + u[1] * v[1] + u[2] * v[2]) / (Math.hypot(...u) * Math.hypot(...v));
  return Math.acos(Math.max(-1, Math.min(1, c))) * DEG;
};

export function largestTurn(rots: Mat3[], from: Mat3): { deg: number; step: number } {
  return rots.reduce((best, r, step) => { const deg = turnBetween(from, r); return deg > best.deg ? { deg, step } : best; }, { deg: 0, step: 0 });
}

export function holdFailures(b: Baked, id: string, authored: Mat3, tolerance: number): string[] {
  const rots = b.rot[id] ?? [];
  if (rots.length <= ONE_SECOND) return [`${id}: the bake holds ${rots.length} states, not ${ONE_SECOND + 1}`];
  const worst = largestTurn(rots, authored);
  return worst.deg <= tolerance ? [] : [`${id}: at step ${worst.step} it is turned ${fix(worst.deg, 4)}° from its authored rotation, more than ${tolerance}°`];
}

export function stillFailures(b: Baked, id: string, turn: number, move: number): string[] {
  const rots = b.rot[id] ?? [];
  const pos = b.pos[id] ?? [];
  if (rots.length <= ONE_SECOND) return [`${id}: the bake holds ${rots.length} states, not ${ONE_SECOND + 1}`];
  const worst = largestTurn(rots, rots[0]!);
  const moved = Math.max(...pos.map((p) => Math.hypot(p[0] - pos[0]![0], p[1] - pos[0]![1], p[2] - pos[0]![2])));
  return [
    ...(worst.deg <= turn ? [] : [`${id}: it turns ${fix(worst.deg, 4)}° by step ${worst.step}, more than ${turn}°`]),
    ...(moved <= move ? [] : [`${id}: it moves ${fix(moved * 1000, 3)} mm, more than ${move * 1000} mm`]),
  ];
}

export function coordinateFailures(b: Baked, joint: string, want: number, tolerance: number): string[] {
  const off = b.q.map((q, i) => ({ q, i })).filter(({ q }) => !(Math.abs(q - want) <= tolerance));
  return off.length === 0 ? [] : [`${joint}: its joint_coordinate reads ${fix(off[0]!.q, 4)}° at sample ${off[0]!.i}, not ${want}° within ${tolerance}°`];
}

export function limitFailures(b: Baked, joint: string, min: number, max: number): string[] {
  const out = b.q.map((q, i) => ({ q, i })).filter(({ q }) => !(q >= min && q <= max));
  return out.length === 0 ? [] : [`${joint}: its joint_coordinate reads ${fix(out[0]!.q, 4)}° at sample ${out[0]!.i}, outside its limits [${min}°, ${max}°]`];
}

export const twistAbout = (from: Mat3, to: Mat3, axis: Vec3): number => {
  const r = toQuat(mul(to, transpose(from)));
  const along = r[0] * axis[0] + r[1] * axis[1] + r[2] * axis[2];
  return 2 * Math.atan2(along, r[3]) * DEG;
};

export function axisAlignFailures(b: Baked, id: string, local: Vec3, world: Vec3, tolerance: number): string[] {
  const rots = b.rot[id] ?? [];
  const worst = rots.reduce((best, r, step) => { const deg = angleBetween(apply(r, local), world); return deg > best.deg ? { deg, step } : best; }, { deg: 0, step: 0 });
  return worst.deg <= tolerance ? [] : [`${id}: at step ${worst.step} its local ${JSON.stringify(local)} is ${fix(worst.deg, 4)}° from world ${JSON.stringify(world)}, more than ${tolerance}°`];
}

export function translateFailures(b: Baked, id: string, along: Vec3, offAxis: number): string[] {
  const pos = b.pos[id] ?? [];
  if (pos.length <= ONE_SECOND) return [`${id}: the bake holds ${pos.length} states, not ${ONE_SECOND + 1}`];
  const d: Vec3 = [pos[ONE_SECOND]![0] - pos[0]![0], pos[ONE_SECOND]![1] - pos[0]![1], pos[ONE_SECOND]![2] - pos[0]![2]];
  const t = d[0] * along[0] + d[1] * along[1] + d[2] * along[2];
  const off = Math.hypot(d[0] - t * along[0], d[1] - t * along[1], d[2] - t * along[2]);
  return [
    ...(t > 0 ? [] : [`${id}: it travels ${fix(t, 6)} m along world ${JSON.stringify(along)} in 1 s, not forward`]),
    ...(off <= offAxis ? [] : [`${id}: it strays ${fix(off * 1000, 3)} mm off world ${JSON.stringify(along)} in 1 s, more than ${offAxis * 1000} mm`]),
  ];
}

export interface Imported { problem: string; world: JsonObject }

export function importedWorld(file: string): Imported {
  const out = importUrdf({ from: 'urdf' }, fixtureText(file));
  if (out.refused !== undefined) return { problem: `the import refuses ${file}: ${out.refused}`, world: {} };
  const document = JSON.parse(String(out.document)) as JsonObject;
  const worlds = isObject(document['worlds']) ? Object.values(document['worlds']).filter(isObject) : [];
  if (worlds.length !== 1) return { problem: `${file} imports to ${worlds.length} worlds, not one`, world: {} };
  return { problem: '', world: worlds[0]! };
}

export function checkIssues(world: JsonObject): Asked & { issues: JsonObject[] } {
  const asked = ask([{ call: 'check', world }]);
  const reply = asked.replies[0] ?? {};
  return { ...asked, issues: Array.isArray(reply['issues']) ? reply['issues'].filter(isObject) : [] };
}

export interface EqualAxesWorld { name: string; world: JsonObject; steps: number; track: JsonValue }
export const equalAxesWorlds = (): EqualAxesWorld[] => JSON.parse(fixtureText('equal-axes-worlds.json')) as EqualAxesWorld[];

export function unequalAxes(world: JsonObject): string[] {
  const joints = isObject(world['joints']) ? world['joints'] : {};
  return Object.entries(joints).flatMap(([id, j]) => {
    if (!isObject(j) || !['hinge', 'slider'].includes(String(j['kind']))) return [];
    const a = isObject(j['frame_a']) ? j['frame_a']['axis'] : undefined;
    const b = isObject(j['frame_b']) ? j['frame_b']['axis'] : undefined;
    return JSON.stringify(a) === JSON.stringify(b) ? [] : [id];
  });
}

export interface Digest { problem: string; stepHashes: string; bakeBytes: string }

export function bakeDigest(w: EqualAxesWorld): Digest {
  const store = mkdtempSync(join(tmpdir(), 'deep-4352-'));
  try {
    const { problem, replies } = ask([{ call: 'bake', world: w.world, steps: w.steps, track: w.track, store }]);
    if (problem) return { problem, stepHashes: '', bakeBytes: '' };
    const reply = replies[0]!;
    const hashes = Array.isArray(reply['step_hashes']) ? reply['step_hashes'].map(String) : [];
    if (hashes.length !== w.steps + 1) return { problem: `INCONCLUSIVE: ${w.name} bakes ${hashes.length} step hashes, not ${w.steps + 1}`, stepHashes: '', bakeBytes: '' };
    return { problem: '', stepHashes: sha256(hashes.join('\n')), bakeBytes: sha256(readFileSync(join(store, `${String(reply['key'])}.json`))) };
  } finally {
    rmSync(store, { recursive: true, force: true });
  }
}
