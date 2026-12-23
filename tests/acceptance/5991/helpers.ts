import { expect } from 'vitest';
import { SESSION, arr, brief, docId, isObject, none, num, obj, presented, run, scenarioOf, scene, show, useFolders, useShow, type JsonObject, type JsonValue, type Tri, type V3 } from '../2014/helpers.ts';

export { arr, brief, docId, isObject, none, num, obj, presented, run, scenarioOf, scene, show, useFolders, useShow };
export type { JsonObject, JsonValue, Tri, V3 };

export const AC = {
  1: '#5991.b638e3a7', 2: '#5991.e2272a80', 3: '#5991.75ef9e4b', 4: '#5991.f2edfbfa', 5: '#5991.e12714a7', 6: '#5991.31fec365', 7: '#5991.5a3ed526', 8: '#5991.a2dcf189',
} as const;
export const TIMEOUT = 3_600_000;
export const MM = 0.001;

export type Planted =
  | 'road_banks_about_inner_edge' | 'plate_ignores_meets' | 'road_collides_on_plate' | 'road_runs_to_line_end'
  | 'road_walk_links_mid_block' | 'road_marks_all_documented' | 'road_one_key';

export interface Fault { at: string; what: string; by: number }
export const told = (f: Fault): string => `${f.at}: ${f.what} (${f.by.toFixed(4)} m)`;
export const noFaults = (faults: readonly Fault[], what: string): void => none(faults.map(told), what);

export const rows = (doc: string, items: readonly string[], only: readonly string[], more: JsonObject = {}): JsonObject => ({ call: 'geometry', doc, items: [...items], only: [...only], ...more });
export function rowOf(reply: JsonObject, id: string): JsonObject {
  expect(reply['code'], `geometry answers for ${id}: ${brief(reply)}`).toBeUndefined();
  return obj(arr(reply['items'], 'the geometry rows').filter(isObject).find((r) => r['id'] === id), `the geometry row of ${id}`);
}

const ulid = (prefix: string, n: number): string => `${prefix}${String(n).padStart(26 - prefix.length, '0')}`;
export const claimId = (n: number): string => `claim:${ulid('01JB5991C', n)}`;
const reqId = (n: number): string => `req:${ulid('01JB5991Q', n)}`;
export const claimOf = (doc: string, n: number, check: JsonObject): JsonObject => ({ [claimId(n)]: { session: SESSION, deliverables: [doc], requirements: [{ id: reqId(n), check }] } });
export const verdict = (n: number): JsonObject => ({ call: 'verdict', claim: claimId(n) });
export const requirementRow = (reply: JsonObject, n: number): JsonObject =>
  obj(arr(reply['requirements'], `the verdict's requirements: ${brief(reply)}`).filter(isObject).find((r) => r['id'] === reqId(n)), `the verdict's row ${reqId(n)}`);

export interface Mesh { positions: V3[]; tris: Tri[]; parts: Map<string, Tri[]> }
export function meshOf(row: JsonObject): Mesh {
  const positions = arr(row['positions'], 'the row\'s positions') as unknown as V3[];
  const indices = arr(row['indices'], 'the row\'s indices') as unknown as number[];
  const tris = Array.from({ length: indices.length / 3 }, (_, k): Tri => [positions[indices[3 * k]!]!, positions[indices[3 * k + 1]!]!, positions[indices[3 * k + 2]!]!]);
  const parts = new Map(Object.entries(obj(row['parts'], 'the row\'s parts')).map(([name, list]) => [name, (arr(list, name) as unknown as number[]).map((k) => tris[k]!)]));
  expect([...parts.values()].reduce((n, p) => n + p.length, 0), 'each of the road\'s triangles is in one named part').toBe(tris.length);
  return { positions, tris, parts };
}
export const partsNamed = (m: Mesh, name: RegExp): Tri[] => [...m.parts].filter(([part]) => name.test(part)).flatMap(([, tris]) => tris);

type Plan = readonly [number, number];
const plan = (p: V3): Plan => [p[0], p[2]];
const crossed = (a: Plan, b: Plan, c: Plan): number => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
const facesUp = ([a, b, c]: Tri): boolean => {
  const [u, v] = [[b[0] - a[0], b[1] - a[1], b[2] - a[2]], [c[0] - a[0], c[1] - a[1], c[2] - a[2]]] as [V3, V3];
  const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
  return n[1]! > 0.5 * Math.hypot(...n);
};
function heightOn([a, b, c]: Tri, x: number, z: number): { y: number; inside: boolean } {
  const area = crossed(plan(a), plan(b), plan(c));
  const [wa, wb] = [crossed(plan(b), plan(c), [x, z]) / area, crossed(plan(c), plan(a), [x, z]) / area];
  const wc = 1 - wa - wb;
  return { y: wa * a[1] + wb * b[1] + wc * c[1], inside: Math.min(wa, wb, wc) >= -1e-9 };
}
export function nearestOn(a: V3, b: V3, x: number, z: number): { d: number; y: number } {
  const [dx, dz] = [b[0] - a[0], b[2] - a[2]];
  const l = dx * dx + dz * dz;
  const k = l === 0 ? 0 : Math.min(1, Math.max(0, ((x - a[0]) * dx + (z - a[2]) * dz) / l));
  return { d: Math.hypot(a[0] + k * dx - x, a[2] + k * dz - z), y: a[1] + k * (b[1] - a[1]) };
}

const CELL = 4;
export class Surface {
  readonly tris: Tri[];
  private readonly cells = new Map<string, Tri[]>();
  constructor(tris: readonly Tri[]) {
    this.tris = tris.filter(facesUp);
    for (const t of this.tris) {
      const span = (k: 0 | 2): [number, number] => [Math.floor(Math.min(...t.map((p) => p[k])) / CELL), Math.floor(Math.max(...t.map((p) => p[k])) / CELL)];
      const [[x0, x1], [z0, z1]] = [span(0), span(2)];
      for (let i = x0; i <= x1; i++) for (let j = z0; j <= z1; j++) {
        const cell = this.cells.get(`${i},${j}`);
        if (cell) cell.push(t); else this.cells.set(`${i},${j}`, [t]);
      }
    }
  }
  private at(x: number, z: number): readonly Tri[] { return this.cells.get(`${Math.floor(x / CELL)},${Math.floor(z / CELL)}`) ?? []; }
  top(x: number, z: number): number | null {
    const ys = this.at(x, z).map((t) => heightOn(t, x, z)).filter((h) => h.inside).map((h) => h.y);
    return ys.length ? Math.max(...ys) : null;
  }
  extended(x: number, z: number, within = 0.02): number | null {
    const top = this.top(x, z);
    if (top !== null) return top;
    let best: { d: number; y: number } | null = null;
    for (const [ex, ez] of [[-within, -within], [within, -within], [-within, within], [within, within]] as const) for (const t of this.at(x + ex, z + ez)) {
      const d = Math.min(nearestOn(t[0], t[1], x, z).d, nearestOn(t[1], t[2], x, z).d, nearestOn(t[2], t[0], x, z).d);
      if (d <= within && (best === null || d < best.d)) best = { d, y: heightOn(t, x, z).y };
    }
    return best?.y ?? null;
  }
  pavedBothSides(a: V3, b: V3, off: number): boolean {
    const [dx, dz] = [b[0] - a[0], b[2] - a[2]];
    const l = Math.hypot(dx, dz);
    if (l < 1e-6) return false;
    const [mx, mz, nx, nz] = [(a[0] + b[0]) / 2, (a[2] + b[2]) / 2, -dz / l, dx / l];
    return this.top(mx + off * nx, mz + off * nz) !== null && this.top(mx - off * nx, mz - off * nz) !== null;
  }
}

function weld(tris: readonly Tri[], within: number, place: (p: V3) => V3): number[][] {
  const cell = 10 * within;
  const seen = new Map<string, { id: number; p: V3 }[]>();
  let count = 0;
  const idOf = (raw: V3): number => {
    const p = place(raw);
    const near = p.map((v) => [...new Set([Math.floor((v - within) / cell), Math.floor((v + within) / cell)])]) as [number[], number[], number[]];
    for (const i of near[0]) for (const j of near[1]) for (const k of near[2]) {
      const hit = seen.get(`${i},${j},${k}`)?.find((s) => Math.hypot(s.p[0] - p[0], s.p[1] - p[1], s.p[2] - p[2]) <= within);
      if (hit) return hit.id;
    }
    const key = p.map((v) => Math.floor(v / cell)).join(',');
    const list = seen.get(key) ?? [];
    list.push({ id: count, p });
    seen.set(key, list);
    return count++;
  };
  return tris.map((t) => t.map(idOf));
}
function singleEdges(tris: readonly Tri[], within: number, place: (p: V3) => V3): [V3, V3][] {
  const edges = new Map<string, { ends: [V3, V3]; uses: number }>();
  weld(tris, within, place).forEach((ids, t) => {
    if (new Set(ids).size < 3) return;
    for (const [i, j] of [[0, 1], [1, 2], [2, 0]] as const) {
      const key = ids[i]! < ids[j]! ? `${ids[i]},${ids[j]}` : `${ids[j]},${ids[i]}`;
      const known = edges.get(key);
      if (known) known.uses++; else edges.set(key, { ends: [tris[t]![i], tris[t]![j]], uses: 1 });
    }
  });
  return [...edges.values()].filter((e) => e.uses === 1).map((e) => e.ends);
}
export const JOINED = 0.0001;
export function openInside(tris: readonly Tri[], what: string): Fault[] {
  const surface = new Surface(tris);
  return singleEdges(tris, JOINED, (p) => p)
    .filter(([a, b]) => [0.01, 0.1, 0.5].some((off) => surface.pavedBothSides(a, b, off)))
    .map(([a, b]) => ({ at: `${what}, the edge at x ${((a[0] + b[0]) / 2).toFixed(3)}, z ${((a[2] + b[2]) / 2).toFixed(3)}`, what: 'is open, with paving on both its sides', by: Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]) }));
}
export const outlineOf = (surface: Surface): [V3, V3][] =>
  singleEdges(surface.tris, JOINED, (p) => [p[0], 0, p[2]]).filter(([a, b]) => !surface.pavedBothSides(a, b, 0.01));
