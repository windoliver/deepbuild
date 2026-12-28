import { join } from 'node:path';
import { expect } from 'vitest';
import {
  REPO, arr, brief, field, isObject, obj, raised, refusalsOf, run, scenarioOf, scene,
  type JsonObject, type JsonValue, type Row,
} from '../405/helpers.ts';
import { solidOf, type Mesh, type Solid } from './geometry.ts';

export const AC = {
  1: 'AC1 #902.bf4327ab',
  2: 'AC2 #902.e3b6c551',
  3: 'AC3 #902.5290b7d4',
  4: 'AC4 #902.0ca755cd',
  5: 'AC5 #902.41ee36ab',
  6: 'AC6 #902.171a27b2',
  7: 'AC7 #902.3674a552',
  8: 'AC8 #902.86ebd2b8',
  9: 'AC9 #902.5d923cfa',
  10: 'AC10 #902.358e9a2c',
} as const;

export const MECH = { id: 'deepbuild/mech', version: '1.0.0', dir: join(REPO, 'packs', 'mech-1.0.0') } as const;
export const MECH_AT = `${MECH.id}@${MECH.version}`;
export const KINDS = ['mech.gear@1', 'mech.rack@1', 'mech.mesh@1', 'mech.cam@1'] as const;
export const RULES = ['mech.same_module', 'mech.center_distance', 'mech.parallel_axes', 'mech.cam_convex', 'mech.follower_contact'] as const;
export const STRAIGHT_TEETH = 'mech_straight_teeth';
export const OTHER_TABLE = 'mech_other_table';
export const KIND_RULES: JsonObject = { kind: 'kind_rules' };
export const HUNDREDTH_MM: JsonObject = { sunk: 0.00001, touch: 0.00001, land: 0.00001 };

export function mechRun(bin: string, evidence: string, docs: readonly string[], claims: JsonObject, calls: JsonObject[], planted?: string): JsonObject[] {
  const scenario = { ...scenarioOf(evidence, docs, claims, [{ call: 'packs' }, ...calls], planted), packs: [{ id: MECH.id, dir: MECH.dir }] };
  const [packs, ...replies] = run(bin, scenario);
  const row = arr(packs!['packs'], 'packs: packs').filter(isObject).find((r) => r['pack'] === MECH.id && String(r['version']) === MECH.version);
  expect(row?.['state'], `${MECH_AT} installs from packs/mech-1.0.0${planted ? ` under planted ${planted}` : ''}: ${brief(row ?? packs!, 2500)}`).toBe('installed');
  return replies;
}

export const providedCall = (doc: string): JsonObject => ({ call: 'provided', doc });
export const evalCall = (doc: string, paths: string[], t = 0): JsonObject => ({ call: 'eval', doc, t, paths });
export const kindsCall = (cursor?: string): JsonObject => ({ call: 'deep_kinds', op: 'list', registry: 'kind@1', ...(cursor ? { cursor } : {}) });

export function builtMesh(reply: JsonObject, instance: string, what: string): Mesh {
  const rows = arr(reply['provided'], `${what}: provided`).filter(isObject)
    .filter((r) => (r['item'] === instance || String(r['item']).startsWith(`${instance}.`)) && String(r['provider']).startsWith('mech.') && isObject(r['out']));
  expect(rows.length, `${what}: one provider of mech@1 built ${instance}'s mesh: ${brief(reply, 1200)}`).toBe(1);
  expect(rows[0]!['trap'] ?? null, `${what}: the provider ran without a trap`).toBeNull();
  const mesh = obj(obj(rows[0]!['out'], `${what}: out`)['mesh'], `${what}: out.mesh`);
  const positions = arr(mesh['positions'], `${what}: positions`).map((p) => arr(p, `${what}: a position`).map(Number));
  return { positions, indices: arr(mesh['indices'], `${what}: indices`).map(Number) };
}
export function providerMs(reply: JsonObject, instance: string): number | null {
  const row = (Array.isArray(reply['provided']) ? reply['provided'] : []).filter(isObject).find((r) => (r['item'] === instance || String(r['item']).startsWith(`${instance}.`)) && isObject(r['out']));
  const ms = row?.['ms'];
  return typeof ms === 'number' && Number.isFinite(ms) && ms > 0 ? ms : null;
}
export function builtSolid(reply: JsonObject, instance: string, widthMm: number, what: string): Solid {
  const solid = solidOf(builtMesh(reply, instance, what), widthMm);
  if (typeof solid === 'string') expect.fail(`${what}: ${solid}`);
  return solid as Solid;
}

export type V3 = [number, number, number];
export const along = (axis: number, turn: number, value: number): V3 => { const v: V3 = [0, 0, 0]; v[(axis + turn) % 3] = value; return v; };
export const plus = (a: V3, b: V3): V3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];

export const mechScene = (title: string, items: Record<string, JsonObject>, extra: JsonObject = {}): JsonObject =>
  scene(title, items, { description: `${title}: a #902 acceptance fixture.`, packs: [MECH_AT], ...extra }, ['scene3d', 'motion', 'input']);
export const gearItem = (teeth: number, module: number, width: number, at: JsonObject = {}): JsonObject =>
  ({ kind: 'mech.gear@1', params: { teeth, module, width }, at: { pos: [0, 0, 0], rot: [0, 0, 0], ...at } });
export const rackItem = (teeth: number, module: number, width: number, height: number, at: JsonObject = {}): JsonObject =>
  ({ kind: 'mech.rack@1', params: { teeth, module, width, height }, at: { pos: [0, 0, 0], rot: [0, 0, 0], ...at } });
export const meshItem = (driver: string, driven: string): JsonObject => ({ kind: 'mech.mesh@1', params: { driver, driven } });
export const camItem = (lift: { x: number[]; y: number[] }, baseRadius: number, width: number, at: JsonObject = {}): JsonObject =>
  ({ kind: 'mech.cam@1', params: { lift: { x: lift.x, y: lift.y, mode: 'monotone' }, base_radius: baseRadius, follower: { flat: { face: 30 } }, width }, at: { pos: [0, 0, 0], rot: [0, 0, 0], ...at } });
export const slider = (label: string, range: [number, number], value = range[0]): JsonObject =>
  ({ kind: 'slider', class: 'document', label, role: 'slider', range, default: value });
export const box = (size: V3, pos: V3, rot: V3 = [0, 0, 0]): JsonObject => ({ kind: 'mark.box@1', params: { size }, at: { pos, rot } });

export interface Probes { items: Record<string, JsonObject>; drivers: Record<string, JsonObject>; paths: string[] }
export function probesOf(values: Record<string, string>): Probes {
  const items: Record<string, JsonObject> = {};
  const drivers: Record<string, JsonObject> = {};
  for (const [name, source] of Object.entries(values)) {
    items[`probe_${name}`] = box([0.001, 0.001, 0.001], [0, 0, 0]);
    drivers[`read_${name}`] = { target: `items/probe_${name}/at/pos/0`, expr: 'v', vars: { v: source } };
  }
  return { items, drivers, paths: Object.keys(values).map((name) => `items/probe_${name}/at/pos`) };
}
export function positionOf(reply: JsonObject, item: string, what: string): V3 {
  expect(reply['outcome'], `${what} is evaluated: ${brief(reply, 800)}`).toBe('evaluated');
  const pos = arr(obj(reply['values'], `${what}: values`)[`items/${item}/at/pos`], `${what}: items/${item}/at/pos`).map(Number);
  expect(pos.length === 3 && pos.every(Number.isFinite), `${what}: ${item}'s position is three numbers, got ${brief(pos)}`).toBe(true);
  return pos as V3;
}
export const probed = (reply: JsonObject, name: string, what: string): number => positionOf(reply, `probe_${name}`, what)[0];

export const auditOver = (control: string, samples: number, floating: string[]): JsonObject =>
  ({ kind: 'geometry.audit', scope: 'scene', tolerance: HUNDREDTH_MM, sweeps: { [control]: samples }, support: { floating } });

const escaped = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
export function names(entry: JsonObject, word: string): boolean {
  const { what: _what, fix: _fix, close: _close, ...rest } = entry;
  return new RegExp(`(^|[^A-Za-z0-9_])${escaped(word)}([^A-Za-z0-9_]|$)`).test(JSON.stringify(rest));
}
export const ruleOf = (entry: JsonObject): string => String(entry['code'] === 'kind_rule' ? field(entry, 'rule') : entry['code']);
export function numbersIn(v: JsonValue | undefined): number[] {
  if (typeof v === 'number') return [v];
  if (Array.isArray(v)) return v.flatMap(numbersIn);
  return isObject(v) ? Object.values(v).flatMap(numbersIn) : [];
}
export function entriesOf(shown: JsonObject, row: Row): JsonObject[] {
  const issues = Array.isArray(shown['issues']) ? shown['issues'].filter(isObject) : [];
  return [...issues, ...row.issues.map((i) => i.raw), ...refusalsOf(row)];
}
export function passes(row: Row, what: string): void {
  expect(row.result, `${what} is PASS: ${brief(row.raw, 2500)}`).toBe('PASS');
  expect(raised(row).map((i) => brief(i.raw, 600)), `${what} raises nothing`).toEqual([]);
}
export function angleOf(entry: JsonObject): number | null {
  const sweep = field(entry, 'sweep');
  const value = isObject(sweep) ? sweep['value'] : field(entry, 'angle');
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}
export function rangeOf(entry: JsonObject): [number, number] | null {
  const range = field(entry, 'range');
  return Array.isArray(range) && range.length === 2 && range.every((x) => typeof x === 'number' && Number.isFinite(x)) ? (range as [number, number]) : null;
}
