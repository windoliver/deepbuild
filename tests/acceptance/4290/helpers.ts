import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { importUrdf } from '../../../packages/jobs/import/urdf/urdf.mjs';
import { physics } from '../191/helpers.ts';
import { apply, far, mul, rotOf, sub, transpose, unit, type Json, type JsonObject, type Mat3, type Vec3 } from '../3035/model.ts';
import { plantedConverter, type Converted, type PlantedName } from './fixtures/planted/converters.mjs';

export { prebuild, TIMEOUT } from '../191/helpers.ts';
export type { PlantedName } from './fixtures/planted/converters.mjs';

export const AC = {
  1: 'AC1 #4290.615a1e9e', 2: 'AC2 #4290.52538d3c', 3: 'AC3 #4290.4fa4a817', 4: 'AC4 #4290.386d8387', 5: 'AC5 #4290.fe53ad36',
} as const;

export const PARAMS = { from: 'urdf' };
export const DEG_TOLERANCE = 0.01;
export const GAP_TOLERANCE = 1e-3;
export const SLIDE_TOLERANCE = 1e-6;
export const STILL_MOVE = 1e-3;
export const STILL_TURN = 0.1;
export const BAKE_SECONDS = 2;

const FIXTURES = fileURLToPath(new URL('./fixtures/', import.meta.url));
const SUITE_3035 = fileURLToPath(new URL('../3035/fixtures/', import.meta.url));
export const fixtureBytes = (name: string): Buffer => readFileSync(join(FIXTURES, name));
export const fixture3035Bytes = (name: string): Buffer => readFileSync(join(SUITE_3035, name));
export const sha256 = (bytes: Uint8Array): string => createHash('sha256').update(bytes).digest('hex');

type Convert = (params: Record<string, unknown>, file: string | Uint8Array) => Converted;
export const RIGHT: Convert = importUrdf;
export const planted = (name: PlantedName): Convert => plantedConverter(name);

const isObject = (v: Json | undefined): v is JsonObject => typeof v === 'object' && v !== null && !Array.isArray(v);
const section = (o: JsonObject, key: string): JsonObject => (isObject(o[key]) ? o[key] : {});
const fix = (x: number, digits = 4): string => (Number.isFinite(x) ? String(+x.toFixed(digits)) : String(x));

export interface Conversion { documentBytes: Buffer; document: JsonObject; report: JsonObject; world: JsonObject }

export function convertWith(convert: Convert, bytes: Uint8Array): Conversion | string {
  const out = convert(PARAMS, bytes);
  if (out.refused !== undefined) return `refused: ${out.refused}`;
  const document = JSON.parse(String(out.document)) as JsonObject;
  const report = JSON.parse(String(out.report)) as JsonObject;
  const worlds = Object.values(section(document, 'worlds')).filter(isObject);
  if (worlds.length !== 1) return `the document holds ${worlds.length} worlds, not one`;
  return { documentBytes: out.document, document, report, world: worlds[0]! };
}

export function mustConvert(convert: Convert, bytes: Uint8Array): Conversion {
  const c = convertWith(convert, bytes);
  if (typeof c === 'string') throw Error(`the conversion isn't done: ${c}`);
  return c;
}

const jointsOf = (w: JsonObject): JsonObject => section(w, 'joints');
const jointOf = (w: JsonObject, id: string): JsonObject => section(jointsOf(w), id);
export const movable = (w: JsonObject): string[] => Object.keys(jointsOf(w)).sort().filter((id) => ['hinge', 'slider'].includes(String(jointOf(w, id)['kind'])));
const bodyOf = (end: Json | undefined): string => String(end ?? '').split('#')[0]!;
const vec = (v: Json | undefined, fallback: Vec3): Vec3 => (Array.isArray(v) && v.length === 3 && v.every((x) => typeof x === 'number') ? (v as Vec3) : fallback);

function matrixOf(v: Json | undefined, what: string): Mat3 {
  const r = rotOf(v, what);
  if (typeof r === 'string') throw Error(r);
  return r;
}
const turnBetween = (a: Mat3, b: Mat3): number => {
  const m = mul(transpose(a), b);
  const c = (m[0][0] + m[1][1] + m[2][2] - 1) / 2;
  return (Math.acos(Math.max(-1, Math.min(1, c))) * 180) / Math.PI;
};

function anchorOf(world: JsonObject, joint: string, side: 'a' | 'b'): { point: Vec3; rot: Mat3 } {
  const j = jointOf(world, joint);
  const anchor = vec(section(j, `frame_${side}`)['anchor'], [0, 0, 0]);
  const id = bodyOf(j[side]);
  if (id === 'world') return { point: anchor, rot: matrixOf(undefined, 'world') };
  const pose = section(section(section(world, 'bodies'), id), 'pose');
  const rot = matrixOf(pose['rot'], `${id}'s pose.rot`);
  const pos = vec(pose['pos'], [0, 0, 0]);
  return { point: [pos[0] + apply(rot, anchor)[0], pos[1] + apply(rot, anchor)[1], pos[2] + apply(rot, anchor)[2]], rot };
}

export function writtenGap(world: JsonObject, joint: string): number {
  const a = anchorOf(world, joint, 'a');
  const b = anchorOf(world, joint, 'b');
  const d = sub(b.point, a.point);
  if (jointOf(world, joint)['kind'] !== 'slider') return Math.hypot(...d);
  const axis = unit(apply(a.rot, vec(section(jointOf(world, joint), 'frame_a')['axis'], [1, 0, 0])));
  const along = d[0] * axis[0] + d[1] * axis[1] + d[2] * axis[2];
  return Math.hypot(d[0] - axis[0] * along, d[1] - axis[1] * along, d[2] - axis[2] * along);
}

export function gapFailures(world: JsonObject): string[] {
  return Object.keys(jointsOf(world)).sort().flatMap((joint) => {
    const g = writtenGap(world, joint);
    return g <= GAP_TOLERANCE ? [] : [`${joint}: its two anchors are written ${fix(g * 1000, 3)} mm apart, more than 1 mm`];
  });
}

export function checkGapFailures(world: JsonObject): string[] {
  const [reply] = physics([{ call: 'check', world }]);
  const issues = Array.isArray(reply?.['issues']) ? reply['issues'].filter(isObject) : [];
  return issues.filter((i) => i['code'] === 'physics.articulation_gap')
    .map((i) => `${(Array.isArray(i['ids']) ? i['ids'] : []).join(', ')}: the check raises physics.articulation_gap: ${String(i['what'] ?? '')}`);
}

export interface Baked { start: Record<string, number>; pos: Record<string, Vec3[]>; rot: Record<string, Mat3[]> }

export function stillBake(world: JsonObject): Baked {
  const copy = JSON.parse(JSON.stringify(world)) as JsonObject;
  const rate = typeof copy['step_rate'] === 'number' ? copy['step_rate'] : 120;
  const joints = movable(copy);
  copy['gravity'] = [0, 0, 0];
  copy['outputs'] = Object.fromEntries(joints.map((joint, i) => [`q${i}`, { from: joint, read: 'joint_coordinate' }]));
  const [reply] = physics([{ call: 'bake', world: copy, steps: Math.round(BAKE_SECONDS * rate) }]);
  if (reply?.['ok'] !== true) throw Error(`the world isn't baked: ${JSON.stringify(reply).slice(0, 900)}`);
  const series = section(section(reply, 'outputs'), 'series');
  const start: Record<string, number> = {};
  joints.forEach((joint, i) => {
    const q = Array.isArray(series[`q${i}`]) ? (series[`q${i}`] as Json[])[0] : undefined;
    if (typeof q !== 'number') throw Error(`INCONCLUSIVE: the bake holds no joint_coordinate of ${joint} at step 0; this is not a pass`);
    start[joint] = q;
  });
  const baked: Baked = { start, pos: {}, rot: {} };
  for (const [id, states] of Object.entries(section(reply, 'bodies'))) {
    if (!Array.isArray(states)) continue;
    baked.pos[id] = states.filter(isObject).map((s) => vec(s['pos'], [NaN, NaN, NaN]));
    baked.rot[id] = states.filter(isObject).map((s) => matrixOf(s['rot'], `${id}'s state rot`));
  }
  return baked;
}

export function placedRows(report: JsonObject): { joint: string; at: number }[] | string {
  const placed = report['placed'];
  if (!Array.isArray(placed)) return `the report holds no placed list: its keys are ${Object.keys(report).join(', ') || 'none'}`;
  const rows = placed.map((r) => (isObject(r) && typeof r['joint'] === 'string' && typeof r['at'] === 'number' ? { joint: r['joint'], at: r['at'] } : null));
  if (rows.some((r) => r === null)) return `placed holds a row that isn't {joint, at}: ${JSON.stringify(placed).slice(0, 300)}`;
  return rows as { joint: string; at: number }[];
}

export function placedJointFailures(c: Conversion, baked: Baked, joint: string, at: number, tolerance: number, unitName: string): string[] {
  const out: string[] = [];
  const q = baked.start[joint];
  if (q === undefined || !(Math.abs(q - at) <= tolerance)) out.push(`${joint}: its joint_coordinate at step 0 reads ${fix(q ?? NaN, 6)} ${unitName}, not ${at} ${unitName} within ${tolerance} ${unitName}`);
  const rows = placedRows(c.report);
  if (typeof rows === 'string') out.push(`${joint}: ${rows}`);
  else if (rows.length !== 1 || rows[0]!.joint !== joint || !(Math.abs(rows[0]!.at - at) <= tolerance)) out.push(`${joint}: the report's placed is ${JSON.stringify(rows)}, not one row naming ${joint} at ${at} ${unitName} within ${tolerance}`);
  return out;
}

export function startInLimitFailures(world: JsonObject, baked: Baked): string[] {
  return movable(world).flatMap((joint) => {
    const limits = section(jointOf(world, joint), 'limits');
    const [min, max] = [limits['min'], limits['max']];
    const q = baked.start[joint];
    if (typeof min !== 'number' || typeof max !== 'number' || q === undefined) return [];
    const tolerance = jointOf(world, joint)['kind'] === 'slider' ? SLIDE_TOLERANCE : DEG_TOLERANCE;
    return q >= min - tolerance && q <= max + tolerance ? [] : [`${joint}: its angle at step 0 reads ${fix(q, 4)}, outside its limits ${fix(min, 4)} to ${fix(max, 4)}`];
  });
}

export function itemFailures(document: JsonObject, world: JsonObject): string[] {
  const out: string[] = [];
  for (const [id, body] of Object.entries(section(world, 'bodies'))) {
    if (!isObject(body)) continue;
    const item = section(section(document, 'items'), id);
    if (!Object.keys(item).length) { out.push(`${id}: the document holds no item for the link`); continue; }
    const at = section(item, 'at');
    const pose = section(body, 'pose');
    const away = far(vec(at['pos'], [0, 0, 0]), vec(pose['pos'], [0, 0, 0]));
    const turned = turnBetween(matrixOf(at['rot'], `${id}'s item at.rot`), matrixOf(pose['rot'], `${id}'s pose.rot`));
    if (!(away <= GAP_TOLERANCE) || !(turned <= DEG_TOLERANCE)) out.push(`${id}: its item is drawn ${fix(away * 1000, 3)} mm and ${fix(turned, 4)}° from its body`);
  }
  return out;
}

export function stillFailures(baked: Baked): string[] {
  const out: string[] = [];
  for (const id of Object.keys(baked.pos).sort()) {
    const pos = baked.pos[id]!;
    const rot = baked.rot[id]!;
    const moved = Math.max(...pos.map((p) => far(p, pos[0]!)));
    const turned = Math.max(...rot.map((r) => turnBetween(rot[0]!, r)));
    if (!(moved <= STILL_MOVE)) out.push(`${id}: it moves ${fix(moved * 1000, 3)} mm in ${BAKE_SECONDS} s`);
    if (!(turned <= STILL_TURN)) out.push(`${id}: it turns ${fix(turned, 4)}° in ${BAKE_SECONDS} s`);
  }
  return out;
}

export const failuresName = (failures: readonly string[], name: string): boolean => failures.some((f) => f.startsWith(`${name}: `));
