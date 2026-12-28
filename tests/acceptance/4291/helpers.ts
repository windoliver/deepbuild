import { physics, type JsonObject, type JsonValue } from '../191/helpers.ts';
import { RAD, about, apply, far, mul, rotOf, toQuat, transpose, type Mat3, type Vec3 } from '../3035/model.ts';

export { REPO, TIMEOUT, mergeBasePhysics, physics, physicsBin, prebuild, type JsonObject, type JsonValue } from '../191/helpers.ts';

export const AC = {
  1: '#4291.be662f95', 2: '#4291.f0d8c013', 3: '#4291.aa5767bc', 4: '#4291.fe5bc367', 5: '#4291.902d657e', 6: '#4291.dc0f4ee8',
} as const;

export const RATE = 120;
export const TWO_SECONDS = 2 * RATE;
export const DEG_TOLERANCE = 0.01;
export const MM_TOLERANCE = 1e-5;
export const ANCHORS_MEET = 1e-3;
export const PIVOT_TOLERANCE = 1e-5;
export const STILL_TURN = 0.01;
export const LIMIT_RULE = 'limit';
export const LINT = 'physics.limit_start';
export const Z: Vec3 = [0, 0, 1];
export const Y: Vec3 = [0, 1, 0];

export const isObject = (v: JsonValue | undefined): v is JsonObject => typeof v === 'object' && v !== null && !Array.isArray(v);
export const show = (v: unknown): string => JSON.stringify(v)?.slice(0, 1200) ?? 'undefined';
const section = (o: JsonObject, key: string): JsonObject => (isObject(o[key]) ? o[key] : {});
const fix4 = (x: number): string => (Number.isFinite(x) ? String(+x.toFixed(4)) : String(x));

export function world(parts: JsonObject): JsonObject {
  return {
    kind: 'physics.world@1', dimensions: 3, step_rate: RATE, substeps: 4, gravity: [0, 0, 0], seed: 4291, mode: 'dynamic',
    capacity: { bodies: 16, shapes: 16, joints: 16, contacts: 64, particles: 0 },
    contact_materials: { m: { friction: 0.5, restitution: 0, density: 1000 } },
    ...parts,
  };
}

const use = (shape: string): JsonObject => ({ shape, contact_material: 'm' });
const quatAboutZ = (deg: number): number[] => toQuat(about(Z, deg)) as number[];

export const BAR = 'bar';
export const PIN = 'pin';
const BAR_SHAPE = { kind: 'box', half: [0.5, 0.05, 0.05] };

export function barAt(deg: number, origin: Vec3 = [0, 0, 0]): JsonObject {
  const [c, s] = [Math.cos(deg * RAD), Math.sin(deg * RAD)];
  return { kind: 'dynamic', shapes: [use('bar')], mass: 1, sleep: false, pose: { pos: [origin[0] + 0.5 * c, origin[1] + 0.5 * s, origin[2]], rot: quatAboutZ(deg) } };
}

export function hingeToWorld(body: string, origin: Vec3, extra: JsonObject): JsonObject {
  return { kind: 'hinge', a: 'world', b: body, frame_a: { anchor: [...origin], axis: [...Z] }, frame_b: { anchor: [-0.5, 0, 0], axis: [...Z] }, ...extra };
}

export function hingedBar(o: { articulated?: boolean; limits?: JsonObject; joint?: string } = {}): JsonObject {
  return world({
    shapes: { bar: BAR_SHAPE },
    bodies: { [BAR]: barAt(0) },
    joints: { [o.joint ?? PIN]: hingeToWorld(BAR, [0, 0, 0], { limits: o.limits ?? { min: 10, max: 60 }, ...(o.articulated ? { articulated: true } : {}) }) },
  });
}

export const UPPER = 'upper';
export const LOWER = 'lower';
export const SHOULDER = 'shoulder';
export const ELBOW = 'elbow';
export const ELBOW_AT = 20;

export function twoLinkChain(): JsonObject {
  const [c, s] = [Math.cos(ELBOW_AT * RAD), Math.sin(ELBOW_AT * RAD)];
  return world({
    shapes: { bar: BAR_SHAPE },
    bodies: {
      [UPPER]: barAt(0),
      [LOWER]: { kind: 'dynamic', shapes: [use('bar')], mass: 1, sleep: false, pose: { pos: [1 + 0.5 * c, 0.5 * s, 0], rot: quatAboutZ(ELBOW_AT) } },
    },
    joints: {
      [SHOULDER]: hingeToWorld(UPPER, [0, 0, 0], { limits: { min: 10, max: 60 }, articulated: true }),
      [ELBOW]: { kind: 'hinge', a: UPPER, b: LOWER, frame_a: { anchor: [0.5, 0, 0], axis: [...Z] }, frame_b: { anchor: [-0.5, 0, 0], axis: [...Z] }, limits: { min: -45, max: 45 }, articulated: true },
    },
  });
}

export const CARRIAGE = 'carriage';
export const SLIDE = 'slide';

export function verticalSlider(): JsonObject {
  return world({
    gravity: [0, -9.81, 0],
    shapes: { carriage: { kind: 'box', half: [0.1, 0.1, 0.1] } },
    bodies: { [CARRIAGE]: { kind: 'dynamic', shapes: [use('carriage')], mass: 5, sleep: false, pose: { pos: [0, 1, 0] } } },
    joints: { [SLIDE]: { kind: 'slider', a: 'world', b: CARRIAGE, frame_a: { anchor: [0, 1, 0], axis: [...Y] }, frame_b: { anchor: [0, 0, 0], axis: [...Y] }, limits: { min: 0.01, max: 0.06 } } },
  });
}

export const PASSING: [string, number, JsonObject | undefined][] = [
  ['at_limit', 10, { min: 10, max: 60 }],
  ['inside', 30, { min: 10, max: 60 }],
  ['unlimited', 0, undefined],
  ['hair_past', 9.995, { min: 10, max: 60 }],
];

export function fourPassingHinges(): JsonObject {
  const bodies: JsonObject = {};
  const joints: JsonObject = {};
  PASSING.forEach(([id, at, limits], i) => {
    const origin: Vec3 = [0, 0, 3 * i];
    bodies[`${id}_bar`] = barAt(at, origin);
    joints[id] = hingeToWorld(`${id}_bar`, origin, limits ? { limits } : {});
  });
  return world({ shapes: { bar: BAR_SHAPE }, bodies, joints });
}

export const WRIST = 'wrist';
export const reversedLimits = (): JsonObject => hingedBar({ joint: WRIST, limits: { min: 60, max: 10 } });

export const PLACED = 'placed';
export const CHANNEL = 'items/placed/at';

export function channelPlacedHinge(): JsonObject {
  return world({
    shapes: { bar: BAR_SHAPE },
    bodies: { [PLACED]: { kind: 'kinematic', shapes: [use('bar')], pose: { pos: [0.5, 0, 0] }, follow: CHANNEL } },
    joints: { [PIN]: hingeToWorld(PLACED, [0, 0, 0], { limits: { min: 10, max: 60 } }) },
  });
}

export const audit = (w: JsonObject, steps: number): JsonObject => ({ call: 'audit', world: w, steps });
export const check = (w: JsonObject): JsonObject => ({ call: 'check', world: w });

export interface Audit { verdict: string; failures: JsonObject[]; raw: JsonObject }

export function auditOf(w: JsonObject, steps: number): Audit {
  const [reply] = physics([audit(w, steps)]);
  if (reply?.['ok'] !== true) throw Error(`the audit doesn't run: ${show(reply)}`);
  const failures = Array.isArray(reply['failures']) ? reply['failures'].filter(isObject) : [];
  return { verdict: String(reply['verdict']), failures, raw: reply };
}

export const limitFailures = (a: Audit): JsonObject[] => a.failures.filter((f) => f['rule'] === LIMIT_RULE);

export interface Expected { joint: string; measured: number; limit: number; tolerance: number; unit: string }

export function failureFailures(f: JsonObject | undefined, e: Expected, what: string): string[] {
  if (!f) return [`${what}: no ${LIMIT_RULE} failure`];
  const out: string[] = [];
  if (f['rule'] !== LIMIT_RULE) out.push(`${what}: its rule is ${show(f['rule'])}, not ${LIMIT_RULE}`);
  if (f['step'] !== 0) out.push(`${what}: it names step ${show(f['step'])}, not step 0`);
  if (f['id'] !== e.joint) out.push(`${what}: its id is ${show(f['id'])}, not the joint ${e.joint}`);
  if (typeof f['what'] !== 'string' || !f['what'].includes(e.joint)) out.push(`${what}: its what doesn't name ${e.joint}: ${show(f['what'])}`);
  const m = f['measured'];
  if (typeof m !== 'number' || !(Math.abs(m - e.measured) <= e.tolerance)) out.push(`${what}: it names a coordinate of ${show(m)} ${e.unit}, not ${e.measured} ${e.unit} within ${e.tolerance}`);
  const l = f['limit'];
  if (typeof l !== 'number' || !(Math.abs(l - e.limit) <= e.tolerance)) out.push(`${what}: it names a limit of ${show(l)} ${e.unit}, not ${e.limit} ${e.unit}`);
  return out;
}

export interface Op { op: string; path: string; value: JsonValue }

export function patchOf(f: JsonObject | undefined): Op[] | string {
  const fix = f?.['fix'];
  if (!Array.isArray(fix) || fix.length === 0) return `its fix is not a patch, an array of ops: ${show(fix)}`;
  const ops = fix.map((o) => (isObject(o) && o['op'] === 'set' && typeof o['path'] === 'string' && 'value' in o ? { op: 'set', path: o['path'], value: o['value']! } : null));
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

const vec = (v: JsonValue | undefined, fallback: Vec3): Vec3 => (Array.isArray(v) && v.length === 3 && v.every((x) => typeof x === 'number') ? (v as Vec3) : fallback);
function matrixOf(v: JsonValue | undefined, what: string): Mat3 {
  const r = rotOf(v as never, what);
  if (typeof r === 'string') throw Error(r);
  return r;
}

export interface Pose { pos: Vec3; rot: Mat3 }

export function poseOf(w: JsonObject, body: string): Pose {
  const pose = section(section(section(w, 'bodies'), body), 'pose');
  return { pos: vec(pose['pos'], [0, 0, 0]), rot: matrixOf(pose['rot'], `${body}'s pose.rot`) };
}

export function turnOf(a: Mat3, b: Mat3): { deg: number; axis: Vec3 } {
  const m = mul(b, transpose(a));
  const c = (m[0][0] + m[1][1] + m[2][2] - 1) / 2;
  const deg = Math.acos(Math.max(-1, Math.min(1, c))) / RAD;
  const raw: Vec3 = [m[2][1] - m[1][2], m[0][2] - m[2][0], m[1][0] - m[0][1]];
  const n = Math.hypot(...raw);
  return { deg, axis: n > 1e-12 ? [raw[0] / n, raw[1] / n, raw[2] / n] : [0, 0, 0] };
}

function anchorPoint(w: JsonObject, joint: string, side: 'a' | 'b'): Vec3 {
  const j = section(section(w, 'joints'), joint);
  const anchor = vec(section(j, `frame_${side}`)['anchor'], [0, 0, 0]);
  const body = String(j[side] ?? '');
  if (body === 'world') return anchor;
  const p = poseOf(w, body);
  const r = apply(p.rot, anchor);
  return [p.pos[0] + r[0], p.pos[1] + r[1], p.pos[2] + r[2]];
}

export const anchorGap = (w: JsonObject, joint: string): number => far(anchorPoint(w, joint, 'a'), anchorPoint(w, joint, 'b'));

export function gapFailures(w: JsonObject, joints: string[]): string[] {
  return joints.flatMap((j) => {
    const g = anchorGap(w, j);
    return g <= ANCHORS_MEET ? [] : [`${j}: after the patch its anchors are ${fix4(g * 1000)} mm apart, more than 1 mm`];
  });
}

export function turnedAboutFailures(before: JsonObject, after: JsonObject, body: string, pivot: Vec3, deg: number, what: string): string[] {
  const [a, b] = [poseOf(before, body), poseOf(after, body)];
  const t = turnOf(a.rot, b.rot);
  const out: string[] = [];
  if (!(Math.abs(t.deg - deg) <= DEG_TOLERANCE)) out.push(`${what}: the patch turns ${body} ${fix4(t.deg)}°, not ${deg}°`);
  if (!(Math.abs(Math.abs(t.axis[2]) - 1) <= 1e-6)) out.push(`${what}: the patch turns ${body} about ${show(t.axis)}, not the hinge's axis ${show(Z)}`);
  const swung = apply(t.axis[2] >= 0 ? about(Z, t.deg) : about(Z, -t.deg), [a.pos[0] - pivot[0], a.pos[1] - pivot[1], a.pos[2] - pivot[2]]);
  const expected: Vec3 = [pivot[0] + swung[0], pivot[1] + swung[1], pivot[2] + swung[2]];
  const off = far(expected, b.pos);
  if (!(off <= PIVOT_TOLERANCE)) out.push(`${what}: ${body}'s centre lands ${fix4(off * 1000)} mm from where a turn about the hinge at ${show(pivot)} puts it`);
  return out;
}

export interface Baked { start: Record<string, number>; rot: Record<string, Mat3[]>; issues: JsonObject[]; raw: JsonObject }

export function bakeOf(w: JsonObject, steps: number, joints: string[]): Baked {
  const copy = JSON.parse(JSON.stringify(w)) as JsonObject;
  copy['outputs'] = Object.fromEntries(joints.map((j, i) => [`q${i}`, { from: j, read: 'joint_coordinate' }]));
  const [reply] = physics([{ call: 'bake', world: copy, steps }]);
  if (reply?.['ok'] !== true) throw Error(`the world isn't baked: ${show(reply)}`);
  const series = section(section(reply, 'outputs'), 'series');
  const start: Record<string, number> = {};
  joints.forEach((j, i) => {
    const q = Array.isArray(series[`q${i}`]) ? (series[`q${i}`] as JsonValue[])[0] : undefined;
    if (typeof q !== 'number') throw Error(`INCONCLUSIVE: the bake holds no joint_coordinate of ${j} at step 0; this is not a pass`);
    start[j] = q;
  });
  const rot: Record<string, Mat3[]> = {};
  for (const [id, states] of Object.entries(section(reply, 'bodies'))) {
    if (Array.isArray(states)) rot[id] = states.filter(isObject).map((s) => matrixOf(s['rot'], `${id}'s state rot`));
  }
  const issues = Array.isArray(reply['issues']) ? reply['issues'].filter(isObject) : [];
  return { start, rot, issues, raw: reply };
}

export function coordinateFailures(b: Baked, joint: string, want: number, tolerance: number, unit: string): string[] {
  const q = b.start[joint];
  return q !== undefined && Math.abs(q - want) <= tolerance ? [] : [`${joint}: its joint_coordinate at step 0 reads ${fix4(q ?? NaN)} ${unit}, not ${want} ${unit} within ${tolerance}`];
}

export function stillFailures(b: Baked, body: string): string[] {
  const rots = b.rot[body] ?? [];
  if (!rots.length) return [`${body}: the bake holds no states for it`];
  const most = Math.max(...rots.map((r) => turnOf(rots[0]!, r).deg));
  return most < STILL_TURN ? [] : [`${body}: it turns ${fix4(most)}° in 2 s, not less than ${STILL_TURN}°`];
}

export const otherFailures = (a: Audit): JsonObject[] => a.failures.filter((f) => f['rule'] !== LIMIT_RULE);

export function oneLimitFailure(a: Audit, e: Expected, what: string): string[] {
  const out: string[] = [];
  if (a.verdict !== 'FAIL') out.push(`${what}: the audit's verdict is ${a.verdict}, not FAIL`);
  const limits = limitFailures(a);
  if (limits.length !== 1) out.push(`${what}: the audit holds ${limits.length} ${LIMIT_RULE} failures, not one: ${show(limits)}`);
  const others = otherFailures(a);
  if (others.length) out.push(`${what}: the audit holds failures beside the ${LIMIT_RULE} one, the solver's turn counted again: ${show(others.map((f) => ({ rule: f['rule'], id: f['id'], step: f['step'], measured: f['measured'] })))}`);
  out.push(...failureFailures(limits[0] ?? a.failures[0], e, what));
  return out;
}
