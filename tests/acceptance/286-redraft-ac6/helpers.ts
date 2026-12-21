import { spawnSync } from 'node:child_process';
import { expect } from 'vitest';
import { world } from '../2009/helpers.ts';
import { look } from '../419/helpers.ts';
import {
  LICENSE, REPO, arr, cleanEnv, frameAt, framesOf, isObject, obj, shown, tilde, writeAsset, writeJson, type JsonObject, type JsonValue,
} from '../526/gpu/helpers.ts';
import { skinnedAt } from '../526/gpu/walker.ts';
import { claimId, claimOf, docId, putEvidence, raised, reqId, rowOf, run as runShow, scenarioOf, verdict } from '../1938/helpers.ts';
import { CLIP, NODE, OFFSET, LEAN, STILL_ARM, positionAt, steppedArm } from './arm.ts';

export const ID = 'AC6 #286.5706b22b';
export const TIMEOUT = 7_200_000;
export const FPS = 4;
export const FRAMES = 4;
export const NAN_BITS = 0x7fc00000;
export const OFFSET_MAX = 0.1;

export type Bad = 'zero' | 'nan';
export interface Arm { item: string; op: string; bad: Bad; vertices: [number, number]; pos: [number, number, number] }
export const ARMS: Arm[] = [
  { item: 'zero_arm', op: 'writes_zero', bad: 'zero', vertices: [6, 13], pos: [-0.5, 0, 0] },
  { item: 'nan_arm', op: 'writes_nan', bad: 'nan', vertices: [9, 14], pos: [0.5, 0, 0] },
];

const step = (op: string, args: JsonObject = {}): JsonObject => ({ op, args });
const vec3 = (value: readonly number[]): JsonObject => step('const@1', { value: [...value], type: 'vec3' });
const near = (vertices: readonly [number, number]): JsonObject => ({
  here: vec3(positionAt(vertices[0])), there: vec3(positionAt(vertices[1])),
  to_here: step('distance@1', { a: 'p', b: 'here' }), to_there: step('distance@1', { a: 'p', b: 'there' }),
  at_here: step('lt@1', { a: 'to_here', b: 0.01 }), at_there: step('lt@1', { a: 'to_there', b: 0.01 }), chosen: step('or@1', { a: 'at_here', b: 'at_there' }),
});
const BAD: Record<Bad, JsonObject> = {
  zero: { bad: vec3([0, 0, 0]) },
  nan: {
    no_bits: step('const@1', { value: 0, type: 'u32' }), nan_bits: step('const@1', { value: NAN_BITS, type: 'u32' }),
    bits: step('select@1', { f: 'no_bits', t: 'nan_bits', cond: 'chosen' }), lane: step('bitcast@1', { x: 'bits', to: 'f32' }), bad: step('compose@1', { x: 'lane', y: 'lane', z: 'lane' }),
  },
};
const ORIGIN: Record<Bad, string> = { zero: 'composed', nan: 'shipped' };
export function normalSteps(bad: Bad, vertices: readonly [number, number]): JsonObject {
  return { ...near(vertices), ...BAD[bad], lean: vec3(LEAN), leant: step('add@1', { a: 'n', b: 'lean' }), out: step('select@1', { f: 'leant', t: 'bad', cond: 'chosen' }) };
}
export function operatorItem(bad: Bad, params: JsonObject): JsonObject {
  return { kind: 'gpu.material@1', params: { kind: 'material', origin: ORIGIN[bad], about: `Writes a ${bad} vector at two vertices and a leant normal at the rest.`, cost: { ns_per_px: 10 }, inputs: {}, ...params } };
}
export function invalidNormalOperator(arm: Arm): JsonObject {
  return operatorItem(arm.bad, {
    vertex_space: 'bind', offset_max: OFFSET_MAX,
    inputs: { p: { type: 'vec3', from: { bind: 'position' }, range: [-2, 2] }, n: { type: 'vec3', from: { bind: 'normal' }, range: [-1, 1] } },
    steps: { ...normalSteps(arm.bad, arm.vertices), push: vec3(OFFSET) },
    outputs: { vertex_offset: 'push', vertex_normal: 'out' },
  });
}

const matte = (op?: string): JsonObject => ({ kind: 'material@1', params: { base_color: [0.6, 0.6, 0.6, 1], roughness: 0.8, ...(op ? { op } : {}) } });
const SKY: JsonObject = { kind: 'sky@1', params: { top: [0.25, 0.4, 0.8, 1], low: [0.8, 0.8, 0.78, 1], ambient_top: [0.3, 0.3, 0.3], ambient_low: [0.15, 0.15, 0.15] } };
const CAMERA: JsonObject = { kind: 'camera@1', params: { projection: 'perspective', position: [0, 0.8, 4], target: [0, 0.5, 0], fov: 40, near: 0.1, far: 50 } };
const armItem = (sha: string, node: JsonValue, pos: readonly number[], material: string): JsonObject => ({ kind: 'mesh.asset@1', params: { sha256: sha, node }, at: { pos: [...pos] }, material });
export function armDoc(title: string, sha: string, items: Record<string, JsonObject>, extra: JsonObject = {}): JsonObject {
  const layer = 'alpha-main';
  const ordered: JsonObject = {};
  Object.entries({ cam: CAMERA, sky: SKY, plain: matte(), ...items }).forEach(([id, item], k) => { ordered[id] = { id, name: id, order: `a${String(k).padStart(4, '0')}`, layer, ...item }; });
  return {
    format: 1, profile: 'scene', title, description: `${title}: a #286 acceptance fixture.`, size: [240, 180], camera: 'cam', transport: { span: '1s', frame_rate: [60, 1] },
    requires: { modules: { scene3d: '^1', effects: '^1' } }, budget: { class: 'showpiece' }, layers: { [layer]: { writer: 'agent:thread-alpha', title: 'Claude Code: the arms', order: 'a0' } },
    assets: { arm: { sha256: sha, kind: 'mesh', license: LICENSE } }, ...extra, items: ordered,
  };
}
export type OperatorOf = (arm: Arm) => JsonObject;
export function armItems(sha: string, node: JsonValue, operator: OperatorOf | null, pos: (arm: Arm) => readonly number[] = (a) => a.pos): Record<string, JsonObject> {
  return Object.fromEntries(ARMS.flatMap((a): [string, JsonObject][] => [
    ...(operator ? [[a.op, operator(a)], [`${a.item}_mat`, matte(a.op)]] as [string, JsonObject][] : []),
    [a.item, armItem(sha, node, pos(a), operator ? `${a.item}_mat` : 'plain')],
  ]));
}

export type Planted = 'normal_invalid_written';
export function runGpu(bin: string, out: string, calls: JsonObject[], planted?: Planted): JsonObject[] {
  const args = ['run', ...(planted ? ['--planted', planted] : [])];
  const name = `deep-gpu ${args.join(' ')}`;
  const r = spawnSync(bin, args, { cwd: REPO, input: `${JSON.stringify({ out, calls })}\n`, encoding: 'utf8', maxBuffer: 1024 * 1024 * 1024, timeout: 1_800_000, killSignal: 'SIGKILL', env: cleanEnv() });
  expect(r.error, `${name} ran: ${r.error?.message}`).toBeUndefined();
  expect(r.status, `${name} exited 0 (${r.signal ?? 'no signal'}); stdout: ${tilde((r.stdout ?? '').slice(0, 1500))}; stderr: ${tilde((r.stderr ?? '').slice(-3000))}`).toBe(0);
  const answer = obj(JSON.parse(r.stdout.trim()) as JsonValue, `${name}: the answer`);
  expect(answer['ok'], `${name} answered the run: ${tilde(shown(answer))}`).toBe(true);
  return arr(answer['replies'], `${name}: replies`).map((x, i) => obj(x, `${name}: replies[${i}]`));
}
export function bendingCall(out: string, operator: OperatorOf | null, name = 'bending-arms'): JsonObject {
  const asset = writeAsset(out, STILL_ARM.glb);
  const doc = armDoc('Two arms bend at the elbow', asset.sha, armItems(asset.sha, { scene: 0 }, operator), {
    id: name, clips: { [CLIP]: { from_asset: { asset: 'arm', animation: CLIP } } },
    placements: Object.fromEntries(ARMS.map((a) => [`${a.item}-${CLIP}`, { clip: CLIP, slots: { item: a.item }, start: '0s', order: 'a0' }])),
  });
  return {
    call: 'view3d', doc: writeJson(out, name, doc), look: look(), size: [240, 180], fps: FPS, frames: FRAMES, capture: 'every', targets: ['final'],
    preskin: ARMS.map((a) => a.item), evaluate: ARMS.map((a) => `items/${a.item}/skinned`), assets: { [asset.sha]: asset.path },
  };
}
export function drawBendingArms(bin: string, out: string, planted?: Planted): JsonObject[] {
  const what = `the bending arms${planted ? ` under ${planted}` : ''}`;
  const frames = framesOf(runGpu(bin, out, [bendingCall(out, invalidNormalOperator)], planted)[0]!, what);
  return Array.from({ length: FRAMES }, (_, n) => frameAt(frames, n, what));
}

interface Shape { positions: number[][]; normals: number[][] }
function shapeOf(v: JsonValue | undefined, what: string): Shape {
  const primitives = arr(v, what);
  expect(primitives.length, `${what} holds the arm's one primitive`).toBe(1);
  const rows = (key: string): number[][] => arr(obj(primitives[0], what)[key], `${what}: ${key}`).map((r) => arr(r, `${what}: a row of ${key}`).map((x) => (typeof x === 'number' ? x : NaN)));
  return { positions: rows('positions'), normals: rows('normals') };
}
export const drawnShape = (frame: JsonObject, item: string): Shape => shapeOf(obj(frame['preskin'], 'the pre-skin read back')[item], `the pre-skin of ${item}`);
export const checkedShape = (frame: JsonObject, item: string): Shape => shapeOf(obj(frame['values'], 'the evaluated values')[`items/${item}/skinned`], `the evaluated ${item}`);
export const stillShape = (arm: Arm, frame: number): Shape => posed(STILL_ARM, arm, frame);
export const steppedShape = (arm: Arm, frame: number): Shape => posed(steppedArm(arm.vertices), arm, frame);
function posed(character: typeof STILL_ARM, arm: Arm, frame: number): Shape {
  const { positions, normals } = skinnedAt(character, CLIP, frame / FPS);
  return { positions: positions.map((p) => p.map((x, c) => x + arm.pos[c]!)), normals };
}
export function rowGaps(got: number[][], want: number[][], tolerance: number, item: string, what: string): string[] {
  if (got.length !== want.length) return [`${item} holds ${got.length} vertices, not ${want.length}, in ${what}`];
  return want.flatMap((row, v) => {
    const gap = Math.max(...row.map((x, c) => { const d = Math.abs((got[v]![c] ?? NaN) - x); return Number.isNaN(d) ? Infinity : d; }));
    return gap <= tolerance ? [] : [`${item} vertex ${v}: ${what} is ${JSON.stringify(got[v])}, not ${JSON.stringify(row.map((x) => +x.toFixed(6)))}`];
  });
}
export const drawnFailures = (frames: JsonObject[]): string[] => frames.flatMap((frame, n) => ARMS.flatMap((arm) => {
  const got = drawnShape(frame, arm.item); const want = steppedShape(arm, n);
  return [...rowGaps(got.positions, want.positions, 1e-5, arm.item, `the drawn position at frame ${n}`), ...rowGaps(got.normals, want.normals, 1e-4, arm.item, `the drawn normal at frame ${n}`)];
}));
export const checkedFailures = (frames: JsonObject[]): string[] => frames.flatMap((frame, n) => ARMS.flatMap((arm) => {
  const got = checkedShape(frame, arm.item); const want = stillShape(arm, n);
  return [...rowGaps(got.positions, want.positions, 1e-5, arm.item, `the checked position at frame ${n}`), ...rowGaps(got.normals, want.normals, 1e-5, arm.item, `the checked normal at frame ${n}`)];
}));
export const NOTICE = 'operator.normal_invalid';
export const raisedNotices = (frame: JsonObject): JsonValue[] => (Array.isArray(frame['notices']) ? frame['notices'] : []).filter(isObject).filter((n) => n['code'] === NOTICE)
  .map((n) => ({ op: n['op'] ?? null, item: n['item'] ?? null, vertex: n['vertex'] ?? null })).sort((a, b) => String(a.op).localeCompare(String(b.op)));
export const WANTED_NOTICES: JsonValue[] = ARMS.map((a) => ({ op: a.op, item: a.item, vertex: a.vertices[0] })).sort((a, b) => a.op.localeCompare(b.op));

const WALL_GAP = 0.04;
const box = (size: number[], pos: number[]): JsonObject => ({ kind: 'mark.box@1', params: { size }, at: { pos }, material: 'plain' });
export function auditFailures(bin: string, evidence: string, operator: OperatorOf | null): string[] {
  const sha = putEvidence(evidence, STILL_ARM.glb);
  const depth = (arm: Arm): number => ARMS.indexOf(arm) - 1;
  const doc = armDoc('Two arms whose offset pushes them into a wall', sha, {
    ground: box([6, 0.2, 6], [0, -0.1, 0]), wall: box([0.2, 1.5, 4], [0.1 + WALL_GAP + 0.1, 0.75, 0]),
    ...armItems(sha, NODE, operator, (a) => [0, 0, depth(a)]), arm_inside: armItem(sha, NODE, [0.1, 0, 1], 'plain'),
  });
  const check: JsonObject = { kind: 'geometry.audit', scope: 'scene', support: { floating: ['ground'] } };
  const [reply] = runShow(bin, scenarioOf(evidence, { [docId(1)]: doc }, { [claimId(1)]: claimOf(docId(1), reqId(1), check) }, [verdict(claimId(1))]));
  const row = rowOf(reply!, reqId(1), 'the geometry audit');
  const issues = raised(row);
  return [
    ...(issues.some((i) => i.code === 'geometry.overlap' && i.ids.join(',') === 'arm_inside,wall') ? [] : [`the geometry audit reports no overlap of arm_inside and the wall it stands in: ${shown(row.raw)}`]),
    ...issues.filter((i) => ARMS.some((a) => i.ids.includes(a.item))).map((i) => `the geometry audit reports ${i.code} on ${i.ids.join(', ')}, which only its vertex steps move: ${shown(i.raw)}`),
  ];
}
const LAB_FLOOR: JsonObject = {
  capacity: { bodies: 8, shapes: 8, joints: 64, contacts: 1024, particles: 1024 },
  contact_materials: { ground: { friction: 0.8, restitution: 0 }, jelly: { friction: 0.8, restitution: 0, density: 1000 } },
  shapes: { plane: { kind: 'plane', normal: [0, 1, 0] } }, bodies: { ground: { kind: 'static', shapes: [{ shape: 'plane', contact_material: 'ground' }] } }, checkpoint: { every: 60 },
};
const LAB_DOC = docId(2);
export function presentCall(document: JsonObject): JsonObject {
  const { layers: _layers, assets: _assets, items, ...envelope } = document;
  const unlayered = Object.entries(obj(items, 'the items')).map(([id, item]) => { const { layer: _layer, ...rest } = obj(item, id); return [id, rest] as const; });
  return { call: 'deep_show', session: 'sess-alpha', doc: LAB_DOC, document: { ...envelope, items: Object.fromEntries(unlayered) }, include: ['issues'] };
}
export const refusalOf = (reply: JsonObject): string => (reply['outcome'] === 'presented' ? '' : shown({ outcome: reply['outcome'] ?? null, code: reply['code'] ?? null, issues: reply['issues'] ?? [] }));
export function presentAndBake(bin: string, evidence: string, glb: Buffer, operator: OperatorOf | null): { presented: JsonObject; baked: JsonObject } {
  const sha = putEvidence(evidence, glb);
  const soft = Object.fromEntries(ARMS.map((a) => [`${a.item}_jelly`, { shape: 'volume', from: a.item, inflate: 1.2, masses: { default: 1 }, stretch: { hz: 8, damping_ratio: 0.5 }, contact_material: 'jelly' }]));
  const doc = armDoc('Soft volumes built from two arms', sha, armItems(sha, NODE, operator, (a) => [a.pos[0], 0.2, a.pos[2]]), { worlds: { lab: world({ ...LAB_FLOOR, soft }) } });
  const calls = [presentCall(doc), { call: 'physics_bake', doc: LAB_DOC, world: 'lab' }];
  const [presented, baked] = runShow(bin, { ...scenarioOf(evidence, {}, {}, calls), docs: { [LAB_DOC]: { panel: 'main' } } });
  return { presented: presented!, baked: baked! };
}
export function physicsHashes(bin: string, evidence: string, glb: Buffer, operator: OperatorOf | null): JsonValue[] {
  const { presented, baked } = presentAndBake(bin, evidence, glb, operator);
  const what = `the document of soft volumes built from the arms${operator ? ' under their operators' : ''}`;
  expect(refusalOf(presented), `${what} is presented`).toBe('');
  expect(baked['ok'], `${what} bakes its world: ${shown(baked)}`).toBe(true);
  const hashes = arr(baked['step_hashes'], 'the bake\'s step hashes');
  expect(hashes.length, 'the bake hashes the steps of 1 s at 120 Hz').toBeGreaterThanOrEqual(120);
  return hashes;
}
