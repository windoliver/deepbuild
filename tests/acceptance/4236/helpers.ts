import { physics, statesOf, type JsonObject, type JsonValue } from '../191/helpers.ts';

export { REPO, TIMEOUT, mergeBasePhysics, physics, physicsBin, prebuild, type JsonObject, type JsonValue } from '../191/helpers.ts';

export const AC = {
  1: '#4236.3e1bd823', 2: '#4236.6c556072', 3: '#4236.9e94de37', 4: '#4236.4594be8e', 5: '#4236.6cca1fd9', 6: '#4236.776c991d',
} as const;

export type V3 = [number, number, number];
export const RATE = 120;
export const THREE_SECONDS = 3 * RATE;
export const MM = 0.001;
export const RULE = 'penetration';
export const LINT = 'physics.overlap';
export const UP: V3 = [0, 1, 0];
export const X: V3 = [1, 0, 0];

export const isObject = (v: JsonValue | undefined): v is JsonObject => typeof v === 'object' && v !== null && !Array.isArray(v);
export const show = (v: unknown): string => JSON.stringify(v)?.slice(0, 1500) ?? 'undefined';
const fix4 = (x: number): string => (Number.isFinite(x) ? String(+x.toFixed(4)) : String(x));
const section = (o: JsonObject, key: string): JsonObject => (isObject(o[key]) ? o[key] : {});

const SHAPES: JsonObject = {
  cube: { kind: 'box', half: [0.5, 0.5, 0.5] },
  floor: { kind: 'box', half: [10, 1, 10] },
  lid: { kind: 'box', half: [1, 0.2, 1] },
  region: { kind: 'box', half: [1, 1, 1] },
};

export function world(parts: JsonObject): JsonObject {
  return {
    kind: 'physics.world@1', dimensions: 3, step_rate: RATE, substeps: 4, gravity: [0, -9.81, 0], seed: 4236, mode: 'dynamic',
    capacity: { bodies: 16, shapes: 16, joints: 8, contacts: 256, particles: 0 },
    contact_materials: { m: { friction: 0.5, restitution: 0, density: 1000 }, ice: { friction: 0, restitution: 0, density: 1000 } },
    shapes: SHAPES,
    ...parts,
  };
}

export const use = (shape: string, extra: JsonObject = {}, material = 'm'): JsonObject => ({ shape, contact_material: material, ...extra });
export const floor = (material = 'm'): JsonObject => ({ kind: 'static', shapes: [use('floor', {}, material)], pose: { pos: [0, -1, 0] } });
export const cube = (pos: V3, extra: JsonObject = {}): JsonObject => ({ kind: 'dynamic', shapes: [use('cube')], mass: 1000, pose: { pos }, ...extra });

export const CUBE = 'cube';
export const FLOOR = 'floor';
export const DEPTH = 0.2;

export function cubeInFloor(depth = DEPTH, extra: JsonObject = {}): JsonObject {
  return world({ bodies: { [CUBE]: cube([0, 0.5 - depth, 0], extra), [FLOOR]: floor() } });
}

export const CRATE_A = 'crate_a';
export const CRATE_B = 'crate_b';
export const CRATES_DEPTH = 0.5;

export function twoCubes(floorMaterial = 'm'): JsonObject {
  return world({ bodies: { [CRATE_A]: cube([0, 0.5, 0]), [CRATE_B]: cube([1 - CRATES_DEPTH, 0.5, 0]), [FLOOR]: floor(floorMaterial) } });
}

export const BLOCK = 'block';
export function compoundBlock(): JsonObject {
  const shapes = [use('cube', { offset: { pos: [-0.25, 0, 0] } }), use('cube', { offset: { pos: [0.25, 0, 0] } })];
  return world({ bodies: { [BLOCK]: { kind: 'dynamic', shapes, mass: 1000, pose: { pos: [0, 0.5, 0] } }, [FLOOR]: floor() } });
}
export const BLOCK_A = 'block_a';
export const BLOCK_B = 'block_b';
export function splitBlock(): JsonObject {
  return world({ bodies: { [BLOCK_A]: cube([-0.25, 0.5, 0], { mass: 500 }), [BLOCK_B]: cube([0.25, 0.5, 0], { mass: 500 }), [FLOOR]: floor() } });
}

export const KNUCKLE = 'knuckle';
export function hingedPair(collideConnected: boolean): JsonObject {
  return world({
    bodies: { [CRATE_A]: cube([0, 0.5, 0]), [CRATE_B]: cube([1 - CRATES_DEPTH, 0.5, 0]), [FLOOR]: floor() },
    joints: {
      [KNUCKLE]: {
        kind: 'hinge', a: CRATE_A, b: CRATE_B, frame_a: { anchor: [0.25, 0, 0], axis: [0, 0, 1] }, frame_b: { anchor: [-0.25, 0, 0], axis: [0, 0, 1] },
        collide_connected: collideConnected,
      },
    },
  });
}

export const ZONE = 'zone';
export function cubeInZone(sensor: boolean): JsonObject {
  return world({
    bodies: { [CUBE]: cube([0, 0.5, 0]), [ZONE]: { kind: 'static', shapes: [use('region', sensor ? { sensor: true } : {})], pose: { pos: [0, 1, 0] } }, [FLOOR]: floor() },
  });
}

export function groupedPair(apart: boolean): JsonObject {
  const member = (g: string): JsonObject => ({ member: [g], collides: apart ? [g] : ['red', 'blue'] });
  return world({
    collision_groups: ['red', 'blue'],
    bodies: {
      [CRATE_A]: { ...cube([0, 0.5, 0]), shapes: [use('cube', member('red'))] },
      [CRATE_B]: { ...cube([1 - CRATES_DEPTH, 0.5, 0]), shapes: [use('cube', member('blue'))] },
      [FLOOR]: floor(),
    },
  });
}

export const WAKE_STEP = 60;
export function inactiveCube(): JsonObject {
  return world({ bodies: { [CUBE]: cube([0, 0.5 - DEPTH, 0], { active: false }), [FLOOR]: floor() }, inputs: { wake: { kind: 'activate', targets: [CUBE] } } });
}
export const WAKE: JsonObject = { step: WAKE_STEP, kind: 'activate', target: CUBE };

export const LID = 'lid';
export const HOLD = 'hold';
export function cubeInHeldLid(): JsonObject {
  return world({
    gravity: [0, 0, 0],
    bodies: {
      [CUBE]: cube([0, 0.5, 0]),
      [LID]: { kind: 'dynamic', shapes: [use('lid')], mass: 100, pose: { pos: [0, 0, 0] } },
    },
    joints: { [HOLD]: { kind: 'hinge', a: 'world', b: LID, frame_a: { anchor: [-1, 0, 0], axis: [0, 0, 1] }, frame_b: { anchor: [-1, 0, 0], axis: [0, 0, 1] } } },
  });
}

export const audit = (w: JsonObject, steps: number, track?: JsonObject[]): JsonObject => ({ call: 'audit', world: w, steps, ...(track ? { track } : {}) });

export interface Audit { verdict: string; failures: JsonObject[]; raw: JsonObject }
export function auditOf(w: JsonObject, steps: number, track?: JsonObject[]): Audit {
  const [reply] = physics([audit(w, steps, track)]);
  if (reply?.['ok'] !== true) throw Error(`the audit doesn't run: ${show(reply)}`);
  const failures = Array.isArray(reply['failures']) ? reply['failures'].filter(isObject) : [];
  return { verdict: String(reply['verdict']), failures, raw: reply };
}

export const overlaps = (a: Audit): JsonObject[] => a.failures.filter((f) => f['rule'] === RULE);
export const idsOf = (f: JsonObject): string[] => [
  ...(Array.isArray(f['ids']) ? f['ids'].filter((x): x is string => typeof x === 'string') : []),
  ...(typeof f['id'] === 'string' ? [f['id']] : []),
];
export const names = (f: JsonObject, ids: readonly string[]): boolean => ids.some((id) => idsOf(f).includes(id));
export const brief = (fs: JsonObject[]): JsonObject[] => fs.map((f) => ({ rule: f['rule'] ?? null, id: f['id'] ?? null, ids: f['ids'] ?? null, step: f['step'] ?? null, measured: f['measured'] ?? null, fix: f['fix'] ?? null }));

export function overlapFailures(f: JsonObject | undefined, pair: readonly [string, string], depth: number, step: number | readonly number[], what: string): string[] {
  if (!f) return [`${what}: no ${RULE} failure`];
  const out: string[] = [];
  const steps = typeof step === 'number' ? [step] : step;
  if (!steps.includes(f['step'] as number)) out.push(`${what}: the ${RULE} failure names step ${show(f['step'])}, not step ${steps.join(' or ')}`);
  const ids = Array.isArray(f['ids']) ? f['ids'] : [];
  const missing = pair.filter((id) => !ids.includes(id));
  if (missing.length) out.push(`${what}: its ids ${show(f['ids'])} don't name ${missing.join(' and ')}`);
  const m = f['measured'];
  if (typeof m !== 'number' || !(Math.abs(m - depth) <= MM)) out.push(`${what}: it names a depth of ${show(m)} m, not ${depth} m within 1 mm`);
  return out;
}

export function oneOverlap(a: Audit, pair: readonly [string, string], depth: number, what: string, othersCount: (f: JsonObject) => boolean = () => true): string[] {
  const out: string[] = [];
  if (a.verdict !== 'FAIL') out.push(`${what}: the audit's verdict is ${a.verdict}, not FAIL`);
  const found = overlaps(a);
  if (found.length !== 1) out.push(`${what}: the audit holds ${found.length} ${RULE} failures, not one: ${show(brief(found))}`);
  const first = found.find((f) => f['step'] === 0) ?? found[0];
  const others = a.failures.filter((f) => f !== first && othersCount(f));
  if (others.length) out.push(`${what}: the audit holds failures beside the step-0 ${RULE} one, the written overlap counted again: ${show(brief(others))}`);
  out.push(...overlapFailures(first, pair, depth, 0, what));
  return out;
}

export interface Op { op: string; path: string; value: JsonValue }
export function patchOf(f: JsonObject | undefined): Op[] | string {
  const fix = f?.['fix'];
  if (!Array.isArray(fix) || fix.length === 0) return `its fix is not a patch, a list of ops: ${show(fix)}`;
  const ops = fix.map((o) => (isObject(o) && ['set', 'replace', 'add'].includes(String(o['op'])) && typeof o['path'] === 'string' && 'value' in o ? { op: String(o['op']), path: o['path'], value: o['value']! } : null));
  if (ops.some((o) => o === null)) return `its fix holds an op that isn't {op: "set", path, value}: ${show(fix)}`;
  return ops as Op[];
}

export function applied(w: JsonObject, ops: Op[]): JsonObject {
  const copy = JSON.parse(JSON.stringify(w)) as JsonObject;
  for (const { path, value } of ops) {
    const keys = path.replace(/^\//, '').split('/');
    let at: JsonObject = copy;
    for (const k of keys.slice(0, -1)) {
      if (!isObject(at[k])) at[k] = {};
      at = at[k] as JsonObject;
    }
    at[keys[keys.length - 1]!] = JSON.parse(JSON.stringify(value)) as JsonValue;
  }
  return copy;
}

export function posOf(w: JsonObject, body: string): V3 {
  const p = section(section(section(w, 'bodies'), body), 'pose')['pos'];
  return Array.isArray(p) && p.length === 3 && p.every((x) => typeof x === 'number') ? (p as V3) : [NaN, NaN, NaN];
}

export function movedFailures(before: JsonObject, ops: Op[], body: string, by: V3, what: string): string[] {
  const after = applied(before, ops);
  const out: string[] = [];
  const [a, b] = [posOf(before, body), posOf(after, body)];
  const moved = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
  if (![0, 1, 2].every((i) => Math.abs(moved[i]! - by[i]!) <= MM)) out.push(`${what}: the patch moves ${body}'s pose/pos by ${show(moved.map(fix4))} m, not ${show(by)} m within 1 mm`);
  const rotBefore = section(section(section(before, 'bodies'), body), 'pose')['rot'];
  const rotAfter = section(section(section(after, 'bodies'), body), 'pose')['rot'];
  if (rotBefore !== undefined && show(rotBefore) !== show(rotAfter)) out.push(`${what}: the patch turns ${body}: rot ${show(rotBefore)} became ${show(rotAfter)}`);
  for (const id of Object.keys(section(before, 'bodies')).filter((id) => id !== body)) {
    const [x, y] = [section(section(before, 'bodies'), id), section(section(after, 'bodies'), id)];
    if (show(x) !== show(y)) out.push(`${what}: the patch changes ${id}, the body that stays: ${show(x)} became ${show(y)}`);
  }
  return out;
}

export function bakeOf(w: JsonObject, steps: number, read: string[]): JsonObject {
  const [reply] = physics([{ call: 'bake', world: w, steps, read }]);
  if (reply?.['ok'] !== true) throw Error(`the world isn't baked: ${show(reply)}`);
  return reply;
}

export function pathOf(w: JsonObject, body: string, steps: number): V3[] {
  return statesOf(bakeOf(w, steps, [body]), body, `${body}'s bake`).map((s) => s.pos);
}

export function stillFailures(w: JsonObject, body: string, steps: number, what: string): string[] {
  const from = posOf(w, body);
  const path = pathOf(w, body, steps);
  if (path.length < steps) return [`${what}: the bake holds ${path.length} states of ${body}, not ${steps}`];
  const most = Math.max(...path.map((p) => Math.hypot(p[0] - from[0], p[1] - from[1], p[2] - from[2])));
  return most < MM ? [] : [`${what}: ${body}'s centre moves ${fix4(most * 1000)} mm from where the patch wrote it in ${fix4(steps / RATE)} s, not less than 1 mm`];
}

export function passFailures(a: Audit, what: string): string[] {
  const out: string[] = [];
  if (a.verdict !== 'PASS') out.push(`${what}: the audit's verdict is ${a.verdict}, not PASS: ${show(brief(a.failures))}`);
  const zero = overlaps(a).filter((f) => f['step'] === 0);
  if (zero.length) out.push(`${what}: a ${RULE} failure at step 0: ${show(brief(zero))}`);
  return out;
}

export function controlFailures(a: Audit, pair: readonly [string, string], what: string): string[] {
  const zero = overlaps(a).filter((f) => f['step'] === 0);
  const named = zero.filter((f) => pair.every((id) => idsOf(f).includes(id)));
  return named.length ? [] : [`${what}: its twin that differs only there holds no ${RULE} failure at step 0 naming ${pair.join(' and ')}, so the audit's pass says nothing: ${show(brief(a.failures))}`];
}

export const issuesOf = (reply: JsonObject): JsonObject[] => (Array.isArray(reply['issues']) ? reply['issues'].filter(isObject) : []);
