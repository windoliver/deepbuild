import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect } from 'vitest';
import { REPO, arr, brief, isObject, obj, run, scenarioOf, type JsonObject, type JsonValue } from '../405/helpers.ts';

export {
  FULL, REPO, TIMEOUT, arr, brief, inconclusive, isObject, none, obj, presented, show, useBuilds, useFolders, type JsonObject, type JsonValue,
} from '../405/helpers.ts';
export { ruleOf } from '../902/helpers.ts';
export { apng } from '../227/helpers.ts';
export { entriesOf, errorsOf, namesId } from '../915/helpers.ts';

export const AC = { 1: '#1051.db4f8d81', 2: '#1051.cdf2523c', 3: '#1051.5d64e78e' } as const;
export const FLOW = { id: 'deepbuild/flow', version: '1.0.0', dir: join(REPO, 'packs', 'flow-1.0.0') } as const;
export const FLOW_AT = `${FLOW.id}@${FLOW.version}`;
export const KIND = 'flow.flow3d@1';
export const RIBBON_WIDTH = 'flow.ribbon_width';
export const FORWARD = 'flow.forward';
export const RIBBON = 'ribbon';
export const LOGIC = 'power';
export const ARRAY = `${LOGIC}.watts`;
export const SCALE = 1e-5;
export const FLICKS = 705_600_000;
export const fl = (s: number): number => Math.round(s * FLICKS);
export const SPAN_S = 2;
export const SAMPLES = 20;
export const sampleAt = (k: number): number => fl(0.05 + 0.1 * k);
export const docId = (n: number): string => `01JB1051D${String(n).padStart(17, '0')}`;

export type V3 = [number, number, number];
export const KETTLE_AT: V3 = [-0.6, 0.125, 0];
export const SPOUT: V3 = [0.1, 0.1, 0];
export const JAR_AT: V3 = [0.6, 0.1, 0];
export const MOUTH: V3 = [0, 0.1, 0];
export const KETTLE_TRAVEL_Z = 0.4;
export const DASH = { length: 0.05, speed: 1e-4 } as const;

export function flowManifest(): JsonObject {
  const path = join(FLOW.dir, 'pack.json');
  expect(existsSync(path), 'the first-party flow pack is in the checkout at packs/flow-1.0.0/pack.json').toBe(true);
  return obj(JSON.parse(readFileSync(path, 'utf8')) as JsonValue, 'packs/flow-1.0.0/pack.json');
}
export function flow3dDeclared(): JsonObject {
  const kinds = obj(flowManifest()['kinds'], 'pack.json: kinds');
  expect(Object.keys(kinds), `packs/flow-1.0.0/pack.json declares the kind ${KIND} (README: The kind)`).toContain(KIND);
  return obj(kinds[KIND], `pack.json: kinds.${KIND}`);
}

export function flowRun(bin: string, evidence: string, docs: readonly string[], calls: JsonObject[]): JsonObject[] {
  flow3dDeclared();
  const scenario = { ...scenarioOf(evidence, docs, {}, [{ call: 'packs' }, ...calls]), packs: [{ id: FLOW.id, dir: FLOW.dir }] };
  const [packs, ...replies] = run(bin, scenario);
  const row = arr(packs!['packs'], 'packs: packs').filter(isObject).find((r) => r['pack'] === FLOW.id && String(r['version']) === FLOW.version);
  expect(row?.['state'], `${FLOW_AT} installs from packs/flow-1.0.0: ${brief(row ?? packs!, 2500)}`).toBe('installed');
  return replies;
}

const uleb = (n: number): number[] => { const o: number[] = []; let v = n >>> 0; do { let b = v & 0x7f; v >>>= 7; if (v) b |= 0x80; o.push(b); } while (v); return o; };
const sleb = (n: number): number[] => {
  const o: number[] = [];
  let v = n | 0;
  for (;;) { const b = v & 0x7f; v >>= 7; if ((v === 0 && !(b & 0x40)) || (v === -1 && (b & 0x40))) { o.push(b); return o; } o.push(b | 0x80); }
};
const f64 = (x: number): number[] => { const b = Buffer.alloc(8); b.writeDoubleLE(x); return [0x44, ...b]; };
const name = (s: string): number[] => [...uleb(s.length), ...Buffer.from(s, 'latin1')];
const section = (id: number, body: number[]): number[] => [id, ...uleb(body.length), ...body];
const vec = (items: number[][]): number[] => [...uleb(items.length), ...items.flat()];
const body = (b: number[]): number[] => { const f = [0x00, ...b, 0x0b]; return [...uleb(f.length), ...f]; };
export const WRITES_AT = 4096;
export const WATTS = { base: 1000, perStep: 10 } as const;
export function wattsProgram(): Buffer {
  const step = [0x41, ...sleb(WRITES_AT), 0x20, 0x00, 0xb9, ...f64(WATTS.perStep), 0xa2, ...f64(WATTS.base), 0xa0, 0x39, 0x03, 0x00];
  return Buffer.from([
    0x00, 0x61, 0x73, 0x6d, 0x01, 0x00, 0x00, 0x00,
    ...section(1, vec([[0x60, 0x01, 0x7e, 0x00]])),
    ...section(3, vec([[0x00], [0x00]])),
    ...section(5, vec([[0x01, 0x01, 0x01]])),
    ...section(6, vec([[0x7f, 0x00, 0x41, ...sleb(0), 0x0b], [0x7f, 0x00, 0x41, ...sleb(WRITES_AT), 0x0b]])),
    ...section(7, vec([[...name('memory'), 0x02, 0x00], [...name('reads_at'), 0x03, 0x00], [...name('writes_at'), 0x03, 0x01], [...name('init'), 0x00, 0x00], [...name('step'), 0x00, 0x01]])),
    ...section(10, vec([body([]), body(step)])),
  ]);
}
export function keepProgram(evidence: string): string {
  const bytes = wattsProgram();
  const sha = createHash('sha256').update(bytes).digest('hex');
  mkdirSync(join(evidence, sha.slice(0, 2)), { recursive: true });
  writeFileSync(join(evidence, sha.slice(0, 2), sha.slice(2)), bytes);
  return sha;
}

export interface Ribbon { profile?: 'flat' | 'round'; value?: number; width?: number; dash?: boolean }
export function ribbonItem(r: Ribbon = {}): JsonObject {
  return {
    kind: KIND,
    params: {
      from: 'kettle#spout', to: 'jar#mouth', value: r.value ?? 0, scale: SCALE, profile: r.profile ?? 'flat',
      ...(r.dash === false ? {} : { dash: { ...DASH } }), ...(r.width === undefined ? {} : { width: r.width }),
    },
  };
}
const lit = (color: V3): JsonObject => ({ kind: 'material@1', params: { base_color: [...color, 1], roughness: 0.6 } });
export function kettleScene(title: string, program: string | null, ribbon: JsonObject): JsonObject {
  const items: Record<string, JsonObject> = {
    cam: { kind: 'camera@1', params: { projection: 'perspective', position: [0, 0.9, 2.2], target: [0, 0.15, 0.2], fov: 40, near: 0.05, far: 50 } },
    sky: { kind: 'sky@1', params: { top: [0.55, 0.65, 0.8, 1], low: [0.8, 0.82, 0.85, 1], ambient_top: [0.5, 0.5, 0.5], ambient_low: [0.35, 0.35, 0.35] } },
    sun: { kind: 'light.sun@1', params: { illuminance: 3, color: [1, 1, 1], shadow: false }, at: { rot: [-50, 35, 0] } },
    steel: lit([0.35, 0.45, 0.6]), clay: lit([0.7, 0.5, 0.35]),
    kettle: { kind: 'mark.box@1', params: { size: [0.2, 0.25, 0.2] }, at: { pos: KETTLE_AT }, material: 'steel', anchors: { spout: { pos: SPOUT, rot: [0, 0, 0] } } },
    jar: { kind: 'mark.box@1', params: { size: [0.15, 0.2, 0.15] }, at: { pos: JAR_AT }, material: 'clay', anchors: { mouth: { pos: MOUTH, rot: [0, 0, 0] } } },
    [RIBBON]: ribbon,
    ...(program ? { [LOGIC]: { kind: 'logic@1', params: { program, step_rate: 60, writes: { watts: { type: 'f64' } } } } } : {}),
  };
  return {
    format: 1, profile: 'scene', seed: 1051, title, description: `${title}: a document of the flow3d acceptance suite.`, size: [640, 360], camera: 'cam',
    transport: { span: `${SPAN_S}s`, frame_rate: [30, 1] },
    requires: { modules: { scene3d: '^1', motion: '^1', ...(program ? { logic: '^1' } : {}) } }, packs: [FLOW_AT],
    items: Object.fromEntries(Object.entries(items).map(([id, item], k) => [id, { id, name: id, order: `a${String(k).padStart(3, '0')}`, ...item }])),
    channels: {
      carry: { target: 'items/kettle/at/pos/2', type: 'f32', keys: { k0: { t: '0s', value: 0, interp: 'linear' }, k1: { t: `${SPAN_S}s`, value: KETTLE_TRAVEL_Z, interp: 'linear' } } },
    },
    ...(program ? { drivers: { power: { target: `items/${RIBBON}/params/value`, expr: 'w', vars: { w: ARRAY } } } } : {}),
  };
}

export const RIBBON_PATH = `items/${RIBBON}/ribbon`;
export const KETTLE_POS = 'items/kettle/at/pos';
export const JAR_POS = 'items/jar/at/pos';
export const sampleCall = (doc: string, t: number, reduced = false): JsonObject =>
  ({ call: 'eval', doc, t, paths: [RIBBON_PATH, KETTLE_POS, JAR_POS], arrays: [ARRAY], ...(reduced ? { view: { reduced_motion: true } } : {}) });

export interface Sample { t: number; value: number; width: number; start: V3; end: V3; travel: number; kettle: V3; jar: V3 }
const num = (v: JsonValue | undefined, what: string): number => {
  const x = Array.isArray(v) && v.length === 1 ? v[0] : v;
  expect(typeof x === 'number' && Number.isFinite(x), `${what} is a finite number, got ${brief(v)}`).toBe(true);
  return x as number;
};
const v3 = (v: JsonValue | undefined, what: string): V3 => {
  expect(Array.isArray(v) && v.length === 3 && v.every((x) => typeof x === 'number' && Number.isFinite(x)), `${what} is three finite numbers, got ${brief(v)}`).toBe(true);
  return v as V3;
};
export function sampleOf(reply: JsonObject, t: number, what: string): Sample {
  expect(reply['outcome'], `${what} is evaluated: ${brief(reply, 1500)}`).toBe('evaluated');
  const values = obj(reply['values'], `${what}: values`);
  const ribbon = obj(values[RIBBON_PATH], `${what}: ${RIBBON_PATH}, the ribbon's evaluated data (README: The ribbon's evaluated data)`);
  return {
    t,
    value: num(obj(reply['arrays'], `${what}: arrays`)[ARRAY], `${what}: the logic array ${ARRAY}`),
    width: num(ribbon['width'], `${what}: the ribbon's width`),
    start: v3(ribbon['start'], `${what}: the ribbon's start`),
    end: v3(ribbon['end'], `${what}: the ribbon's end`),
    travel: num(ribbon['dash_travel'], `${what}: the ribbon's dash_travel`),
    kettle: v3(values[KETTLE_POS], `${what}: ${KETTLE_POS}`),
    jar: v3(values[JAR_POS], `${what}: ${JAR_POS}`),
  };
}
export const plus = (a: V3, b: V3): V3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const distance = (a: V3, b: V3): number => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
