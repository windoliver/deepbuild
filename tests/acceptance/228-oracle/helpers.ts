import { spawnSync } from 'node:child_process';
import { copyFileSync, mkdtempSync, rmSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, expect, vi } from 'vitest';

vi.setConfig({ testTimeout: 3_600_000, hookTimeout: 3_600_000 });

type JsonValue = null | boolean | number | string | JsonValue[] | { [key: string]: JsonValue };
export type JsonObject = { [key: string]: JsonValue };
export type Pt = [number, number];
export type Box = [number, number, number, number];
const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = join(HERE, '..', '..', '..');
const RENDER = 'deep-canvas-render';
export const TOLERANCE_U = 0.5;
const TOLERANCE_DEG = 0.1;
export const AUTO_RADIUS = 24;
export const DEFAULTS = { side: 'down', gap: 6, sharpness: 2, radius: 0, labelGap: 4 } as const;
const TMP = tmpdir();
const HOME = homedir();
function redact(text: string): string {
  const swaps: [string, string][] = [[resolve(REPO), '<checkout>'], [`/private${TMP}`, '<tmp>'], [TMP, '<tmp>'], [HOME, '~']];
  let out = text;
  for (const [from, to] of swaps) if (from) out = out.split(from).join(to);
  return out;
}
const shown = (v: JsonValue | undefined, limit = 1500): string => redact(JSON.stringify(v)?.slice(0, limit) ?? 'undefined');
export const fmt = (n: number): string => (Math.abs(n - Math.round(n)) < 5e-4 ? String(Math.round(n) + 0) : n.toFixed(3));
function isObject(value: JsonValue | undefined): value is JsonObject {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
function obj(value: JsonValue | undefined, what: string): JsonObject {
  expect(isObject(value), `${what} is an object, got ${shown(value)}`).toBe(true);
  return value as JsonObject;
}
function arr(value: JsonValue | undefined, what: string): JsonValue[] {
  expect(Array.isArray(value), `${what} is an array, got ${shown(value)}`).toBe(true);
  return value as JsonValue[];
}
function num(value: JsonValue | undefined, what: string): number {
  expect(typeof value === 'number' && Number.isFinite(value), `${what} is a finite number, got ${shown(value)}`).toBe(true);
  return value as number;
}
export function none(failures: readonly string[], what: string): void {
  expect(failures, `${what}:\n  ${failures.slice(0, 20).join('\n  ')}`).toEqual([]);
}
export const AC = {
  1: 'AC1 #228.f140ecf5',
  2: 'AC2 #228.e51a1bfb',
  3: 'AC3 #228.9e5d0fbf',
  4: 'AC4 #228.132bc7df',
} as const;
export const UNIT = 60;
export function blocked(reason: string, unblock: string): never {
  expect.fail(`BLOCKED: ${reason}\nUnblock: ${unblock}`);
}
const RUSTUP_BIN = '/opt/homebrew/opt/rustup/bin';
const cargoEnv = (): NodeJS.ProcessEnv => ({
  ...process.env,
  PATH: `${RUSTUP_BIN}:${process.env['PATH'] ?? '/usr/bin:/bin'}`,
  CARGO_INCREMENTAL: process.env['CARGO_INCREMENTAL'] ?? '0',
  CARGO_PROFILE_DEV_DEBUG: process.env['CARGO_PROFILE_DEV_DEBUG'] ?? '0',
});
const targetDir = (): string => (process.env['CARGO_TARGET_DIR'] ? resolve(REPO, process.env['CARGO_TARGET_DIR']) : join(REPO, 'target'));
export function useRender(): { bin: () => string; dir: () => string } {
  let dir = '';
  let error: string | null = null;
  const args = ['build', '--locked', '--bin', RENDER];
  beforeAll(() => {
    dir = mkdtempSync(join(TMP, 'deep-228-oracle-'));
    const run = spawnSync('cargo', args, { cwd: REPO, env: cargoEnv(), encoding: 'utf8', maxBuffer: 256 * 1024 * 1024 });
    if (run.error) error = `cargo could not run: ${redact(run.error.message)}`;
    else if (run.status !== 0) error = `cargo ${args.join(' ')} failed:\n${redact(run.stderr.split('\n').filter((l) => !/Blocking waiting|Compiling|Finished|Downloaded|Downloading|Updating/.test(l)).join('\n').slice(-4000))}`;
    else { copyFileSync(join(targetDir(), 'debug', RENDER), join(dir, RENDER)); error = ''; }
  });
  afterAll(() => { if (dir) rmSync(dir, { recursive: true, force: true }); dir = ''; });
  return {
    bin: () => {
      expect(error, 'the file built the binary before its tests').not.toBeNull();
      expect(error, `the binary builds: cargo ${args.join(' ')}`).toBe('');
      return join(dir, RENDER);
    },
    dir: () => dir,
  };
}
export function lines(bin: string, subcommand: string, inputs: JsonObject[]): JsonObject[] {
  const text = inputs.map((v) => JSON.stringify(v)).join('\n');
  const run = spawnSync(bin, [subcommand], { cwd: REPO, input: `${text}\n`, encoding: 'utf8', maxBuffer: 2 * 1024 * 1024 * 1024, timeout: 1_800_000, killSignal: 'SIGKILL' });
  const name = `${RENDER} ${subcommand}`;
  if (run.error) throw Error(redact(`${name}: ${run.error.message}`));
  expect(run.status, `${name} exits 0: ${redact(run.stderr.slice(-2000))}`).toBe(0);
  const out = run.stdout.split('\n').filter((l) => l !== '');
  expect(out.length, `${name}: one output line per input line`).toBe(inputs.length);
  return out.map((l, i) => obj(JSON.parse(l) as JsonValue, `${name}: answer ${i}`));
}
const LOOK: JsonObject = { light: { ground: [255, 255, 255], ink: [0, 0, 0], accent: [30, 90, 200], muted: [150, 150, 150] } };
export const stroke = (role = 'ink', width = 2): JsonObject => ({ stroke: { role, width } });
const fill = (role = 'accent'): JsonObject => ({ fill: { role } });
export function item(id: string, kind: string, order: string, params: JsonObject, at?: JsonObject): JsonObject {
  return { id, kind, layer: 'main', name: id, order, params, ...(at ? { at } : {}) };
}
export const rect = (id: string, order: string, box: Box, at?: JsonObject): JsonObject => item(id, 'rect@1', order, { box, paint: fill() }, at);
export const line = (id: string, order: string, from: Pt, to: Pt, at?: JsonObject): JsonObject =>
  item(id, 'path@1', order, { d: `M ${from[0]} ${from[1]} L ${to[0]} ${to[1]}`, paint: stroke() }, at);
export const label = (id: string, order: string, text: string): JsonObject =>
  item(id, 'text@1', order, { text, font: 'body', size: 16, paint: { fill: { role: 'ink' } } });
export const around = (id: string, order: string, spec: JsonObject, more: JsonObject = {}): JsonObject =>
  item(id, 'path@1', order, { around: spec, paint: stroke('accent'), ...more });
export const angle = (id: string, order: string, spec: JsonObject, more: JsonObject = {}): JsonObject =>
  item(id, 'path@1', order, { angle: spec, paint: stroke('accent'), ...more });
export function document(id: string, title: string, size: [number, number], items: JsonObject[], extra: JsonObject = {}): JsonObject {
  return {
    format: 1, id, profile: 'figure', title, description: `${title}, for the acceptance tests of issue 228.`, size,
    transport: { span: '2s' },
    layers: { main: { writer: 'agent-a', title: 'Main', order: 'a0' } },
    items: Object.fromEntries(items.map((i) => [String(i['id']), i])), ...extra,
  };
}
interface Issue { code: string; severity: string; ids: string[]; path: string }
interface Checked { ok: boolean; issues: Issue[]; errors: Issue[]; raw: JsonObject }
function checkAll(bin: string, docs: JsonObject[], store: string): Checked[] {
  return lines(bin, 'check', docs.map((doc) => ({ doc, look: LOOK, store }))).map((raw, k) => {
    const what = `check ${String(docs[k]!['id'])}`;
    expect(typeof raw['ok'], `${what} answers ok: ${shown(raw)}`).toBe('boolean');
    const issues = arr(raw['issues'] ?? [], `${what}: issues`).map((v, i) => {
      const o = obj(v, `${what}: issues[${i}]`);
      return { code: String(o['code']), severity: String(o['severity']), ids: Array.isArray(o['ids']) ? o['ids'].map(String) : [], path: String(o['path'] ?? '') };
    });
    return { ok: raw['ok'] === true, issues, errors: issues.filter((i) => i.severity === 'error'), raw };
  });
}
const listed = (issues: Issue[]): string[] => issues.map((e) => `${e.severity} ${e.code} [${e.ids.join(',')}] ${e.path}`);
export function expectClean(bin: string, docs: JsonObject[], store: string): void {
  checkAll(bin, docs, store).forEach((c, k) => {
    expect(listed(c.errors), `${String(docs[k]!['id'])}: the check raises no error`).toEqual([]);
    expect(c.ok, `${String(docs[k]!['id'])}: the check passes`).toBe(true);
  });
}
export interface Subpath { closed: boolean; verbs: string[]; points: Pt[] }
const pt = (v: JsonValue | undefined, what: string): Pt => {
  const p = arr(v, what);
  return [num(p[0], `${what}[0]`), num(p[1], `${what}[1]`)];
};
const boxOf = (v: JsonValue | undefined, what: string): Box => {
  const b = arr(v, what).map((n, k) => num(n, `${what}[${k}]`));
  expect(b.length, `${what} is [x, y, w, h]`).toBe(4);
  return b as Box;
};
function subpathsOf(value: JsonValue | undefined, what: string): Subpath[] {
  return arr(value ?? [], what).map((s, i) => {
    const sp = obj(s, `${what}[${i}]`);
    return {
      closed: sp['closed'] === true,
      verbs: arr(sp['verbs'], `${what}[${i}].verbs`).map(String),
      points: arr(sp['points'], `${what}[${i}].points`).map((p, k) => pt(p, `${what}[${i}].points[${k}]`)),
    };
  });
}
interface Ask { doc: JsonObject; item: string; t?: number }
interface Geo { item: string; t: number; box: Box | null; subpaths: Subpath[]; raw: JsonObject }
export function geometry(bin: string, store: string, asks: Ask[]): Geo[] {
  const outs = lines(bin, 'geometry', asks.map((a) => ({ doc: a.doc, item: a.item, store, t: a.t ?? 0 })));
  return outs.map((raw, k) => {
    const a = asks[k]!;
    const what = `geometry of ${a.item} in ${String(a.doc['id'])}`;
    expect(raw['ok'], `${what} answers: ${shown(raw)}`).toBe(true);
    return { item: a.item, t: a.t ?? 0, box: raw['box'] === undefined ? null : boxOf(raw['box'], `${what}: box`), subpaths: subpathsOf(raw['subpaths'], `${what}: subpaths`), raw };
  });
}
export function outlineOf(g: Geo): Subpath[] {
  const drawn = g.subpaths.filter((s) => s.points.length > 1);
  expect(drawn.length, `${g.item} at ${g.t} flicks draws an outline: ${shown(g.raw, 600)}`).toBeGreaterThan(0);
  return drawn;
}
export function boxed(g: Geo): Box {
  expect(g.box, `${g.item} at ${g.t} flicks has a box: ${shown(g.raw, 600)}`).not.toBeNull();
  return g.box!;
}
type Segment = Pt[];
function segmentsOf(subpaths: Subpath[]): Segment[] {
  const out: Segment[] = [];
  for (const sp of subpaths) {
    let at = 0;
    let cur: Pt = [0, 0];
    let start: Pt = [0, 0];
    for (const verb of sp.verbs) {
      const n = ({ M: 1, L: 1, Q: 2, C: 3, Z: 0 } as Record<string, number>)[verb];
      if (n === undefined) throw Error(`unknown verb ${verb}`);
      const pts = sp.points.slice(at, at + n);
      at += n;
      if (verb === 'M') { cur = pts[0]!; start = cur; continue; }
      if (verb === 'Z') { if (cur[0] !== start[0] || cur[1] !== start[1]) out.push([cur, start]); cur = start; continue; }
      out.push([cur, ...pts]);
      cur = pts[pts.length - 1]!;
    }
  }
  return out;
}
function bezier(p: number[], t: number): number {
  const u = 1 - t;
  if (p.length === 2) return u * p[0]! + t * p[1]!;
  if (p.length === 3) return u * u * p[0]! + 2 * u * t * p[1]! + t * t * p[2]!;
  return u ** 3 * p[0]! + 3 * u * u * t * p[1]! + 3 * u * t * t * p[2]! + t ** 3 * p[3]!;
}
const pointAt = (seg: Segment, t: number): Pt => [bezier(seg.map((p) => p[0]), t), bezier(seg.map((p) => p[1]), t)];
function turningTs(p: number[]): number[] {
  const inside = (ts: number[]): number[] => ts.filter((t) => t > 0 && t < 1);
  if (p.length === 3) {
    const a = p[0]! - 2 * p[1]! + p[2]!;
    return Math.abs(a) < 1e-12 ? [] : inside([(p[0]! - p[1]!) / a]);
  }
  if (p.length === 4) {
    const a = -p[0]! + 3 * p[1]! - 3 * p[2]! + p[3]!;
    const b = 2 * (p[0]! - 2 * p[1]! + p[2]!);
    const c = p[1]! - p[0]!;
    if (Math.abs(a) < 1e-12) return Math.abs(b) < 1e-12 ? [] : inside([-c / b]);
    const d = b * b - 4 * a * c;
    if (d < 0) return [];
    return inside([(-b + Math.sqrt(d)) / (2 * a), (-b - Math.sqrt(d)) / (2 * a)]);
  }
  return [];
}
function extremePoints(subpaths: Subpath[], dir: Pt): Pt[] {
  const out: Pt[] = [];
  for (const seg of segmentsOf(subpaths)) {
    const along = seg.map((p) => p[0] * dir[0] + p[1] * dir[1]);
    for (const t of [0, 1, ...turningTs(along)]) out.push(pointAt(seg, t));
  }
  expect(out.length, 'the outline has segments to measure').toBeGreaterThan(0);
  return out;
}
export function tightBox(subpaths: Subpath[]): Box {
  const xs = extremePoints(subpaths, [1, 0]).map((p) => p[0]);
  const ys = extremePoints(subpaths, [0, 1]).map((p) => p[1]);
  const x0 = Math.min(...xs);
  const y0 = Math.min(...ys);
  return [x0, y0, Math.max(...xs) - x0, Math.max(...ys) - y0];
}
function farthest(subpaths: Subpath[], dir: Pt): { along: number; across: number } {
  const points = extremePoints(subpaths, dir);
  const alongOf = (p: Pt): number => p[0] * dir[0] + p[1] * dir[1];
  const acrossOf = (p: Pt): number => p[0] * Math.abs(dir[1]) + p[1] * Math.abs(dir[0]);
  const along = Math.max(...points.map(alongOf));
  const at = points.filter((p) => along - alongOf(p) <= 1e-3).map(acrossOf);
  return { along, across: (Math.min(...at) + Math.max(...at)) / 2 };
}
function flatten(subpaths: Subpath[], steps = 64): Pt[][] {
  return subpaths.map((sp) => {
    const segs = segmentsOf([sp]);
    if (segs.length === 0) return sp.points.slice(0, 1);
    const out: Pt[] = [segs[0]![0]!];
    for (const seg of segs) {
      const n = seg.length === 2 ? 1 : steps;
      for (let k = 1; k <= n; k++) out.push(pointAt(seg, k / n));
    }
    return out;
  });
}
export const right = (b: Box): number => b[0] + b[2];
export const bottom = (b: Box): number => b[1] + b[3];
export const centre = (b: Box): Pt => [b[0] + b[2] / 2, b[1] + b[3] / 2];
function union(boxes: Box[]): Box {
  const x0 = Math.min(...boxes.map((b) => b[0]));
  const y0 = Math.min(...boxes.map((b) => b[1]));
  return [x0, y0, Math.max(...boxes.map(right)) - x0, Math.max(...boxes.map(bottom)) - y0];
}
export const grown = (b: Box, margin: number): Box => [b[0] - margin, b[1] - margin, b[2] + 2 * margin, b[3] + 2 * margin];
const cornersOf = (b: Box): Pt[] => [[b[0], b[1]], [right(b), b[1]], [right(b), bottom(b)], [b[0], bottom(b)]];
export type Side = 'down' | 'up' | 'left' | 'right';
const SIDE_DIR: Record<Side, Pt> = { down: [0, 1], up: [0, -1], left: [-1, 0], right: [1, 0] };
export interface BraceReading { outline: Subpath[]; label: Box | null }
export interface BraceSpec { side: Side; gap: number; labelGap: number }
function spans(b: Box, dir: Pt): { across: [number, number]; near: number; far: number } {
  const alongs = cornersOf(b).map((p) => p[0] * dir[0] + p[1] * dir[1]);
  const across: [number, number] = dir[0] === 0 ? [b[0], right(b)] : [b[1], bottom(b)];
  return { across, near: Math.min(...alongs), far: Math.max(...alongs) };
}
export function braceFailures(r: BraceReading, target: Box, spec: BraceSpec, what: string): string[] {
  const out: string[] = [];
  const dir = SIDE_DIR[spec.side];
  const axis = dir[0] === 0 ? 'x' : 'y';
  const want = spans(target, dir);
  const got = spans(tightBox(r.outline), dir);
  const off = (a: number, b: number): boolean => Math.abs(a - b) > TOLERANCE_U;
  if (off(got.across[0], want.across[0]) || off(got.across[1], want.across[1]) || off(got.across[1] - got.across[0], want.across[1] - want.across[0])) {
    out.push(`${what}: the brace spans ${axis} ${fmt(got.across[0])} to ${fmt(got.across[1])} (${fmt(got.across[1] - got.across[0])} u), its target's box ${axis} ${fmt(want.across[0])} to ${fmt(want.across[1])} (${fmt(want.across[1] - want.across[0])} u), within ${TOLERANCE_U} u`);
  }
  if (off(got.near - want.far, spec.gap)) out.push(`${what}: the brace starts ${fmt(got.near - want.far)} u ${spec.side} of its target's box, its gap is ${spec.gap} u`);
  const tip = farthest(r.outline, dir);
  const mid = (want.across[0] + want.across[1]) / 2;
  if (off(tip.across, mid)) out.push(`${what}: the brace's tip is at ${axis} ${fmt(tip.across)}, the box's centre at ${axis} ${fmt(mid)}, within ${TOLERANCE_U} u`);
  if (r.label === null) {
    out.push(`${what}: the brace's label has no box`);
    return out;
  }
  const lab = spans(r.label, dir);
  if (off(lab.near - tip.along, spec.labelGap)) out.push(`${what}: the label starts ${fmt(lab.near - tip.along)} u beyond the brace's tip, its label_gap is ${spec.labelGap} u`);
  if (tip.across < lab.across[0] - TOLERANCE_U || tip.across > lab.across[1] + TOLERANCE_U) out.push(`${what}: the label spans ${axis} ${fmt(lab.across[0])} to ${fmt(lab.across[1])}, which leaves out the tip at ${axis} ${fmt(tip.across)}: it is not beyond the tip`);
  return out;
}
function bracePolyline(target: Box, spec: BraceSpec, depth = 10): Subpath[] {
  const dir = SIDE_DIR[spec.side];
  const s = spans(target, dir);
  const mid = (s.across[0] + s.across[1]) / 2;
  const place = (across: number, along: number): Pt => (dir[0] === 0 ? [across, along * dir[1]] : [along * dir[0], across]);
  const near = s.far + spec.gap;
  return [{ closed: false, verbs: ['M', 'L', 'L'], points: [place(s.across[0], near), place(mid, near + depth), place(s.across[1], near)] }];
}
function labelBeyond(target: Box, spec: BraceSpec, depth = 10, size: Pt = [40, 20]): Box {
  const dir = SIDE_DIR[spec.side];
  const s = spans(target, dir);
  const mid = (s.across[0] + s.across[1]) / 2;
  const tip = s.far + spec.gap + depth + spec.labelGap;
  if (dir[0] === 0) return [mid - size[0] / 2, dir[1] > 0 ? tip : -tip - size[1], size[0], size[1]];
  return [dir[0] > 0 ? tip : -tip - size[0], mid - size[1] / 2, size[0], size[1]];
}
interface Crossing { at: Pt; a: Pt; b: Pt }
const unit = (v: Pt): Pt => { const n = Math.hypot(v[0], v[1]); return [v[0] / n, v[1] / n]; };
export function crossingOf(a: [Pt, Pt], b: [Pt, Pt]): Crossing | null {
  const [da, db]: [Pt, Pt] = [[a[1][0] - a[0][0], a[1][1] - a[0][1]], [b[1][0] - b[0][0], b[1][1] - b[0][1]]];
  const den = da[0] * db[1] - da[1] * db[0];
  if (Math.abs(den) < 1e-12) return null;
  const s = ((b[0][0] - a[0][0]) * db[1] - (b[0][1] - a[0][1]) * db[0]) / den;
  return { at: [a[0][0] + s * da[0], a[0][1] + s * da[1]], a: unit(da), b: unit(db) };
}
const DEG = 180 / Math.PI;
const screenAngle = (v: Pt): number => Math.atan2(-v[1], v[0]) * DEG;
const turn = (from: number, to: number): number => { const d = (to - from) % 360; return d > 180 ? d - 360 : d <= -180 ? d + 360 : d; };
export function counterclockwise(a: Pt, b: Pt): number {
  const d = (screenAngle(b) - screenAngle(a)) % 360;
  return d <= 0 ? d + 360 : d;
}
function arcReading(outline: Subpath[], x: Crossing): { sweep: number; radius: number; spread: number; aOff: number; bOff: number } | string {
  if (outline.length !== 1) return `an arc is one sub-path, got ${outline.length}`;
  let points = flatten(outline)[0]!;
  if (points.length < 2) return 'the arc has no length';
  const angleOf = (p: Pt): number => screenAngle([p[0] - x.at[0], p[1] - x.at[1]]);
  const first = Math.abs(turn(screenAngle(x.a), angleOf(points[0]!)));
  const last = Math.abs(turn(screenAngle(x.a), angleOf(points[points.length - 1]!)));
  if (last < first) points = [...points].reverse();
  let sweep = 0;
  for (let i = 1; i < points.length; i++) sweep += turn(angleOf(points[i - 1]!), angleOf(points[i]!));
  const radii = points.map((p) => Math.hypot(p[0] - x.at[0], p[1] - x.at[1]));
  const radius = radii.reduce((s, r) => s + r, 0) / radii.length;
  return {
    sweep, radius, spread: Math.max(...radii.map((r) => Math.abs(r - radius))),
    aOff: Math.abs(turn(screenAngle(x.a), angleOf(points[0]!))), bOff: Math.abs(turn(screenAngle(x.b), angleOf(points[points.length - 1]!))),
  };
}
export function arcFailures(outline: Subpath[], x: Crossing, spec: { other: boolean; radius?: number }, what: string): string[] {
  const r = arcReading(outline, x);
  if (typeof r === 'string') return [`${what}: ${r}`];
  const out: string[] = [];
  const between = counterclockwise(x.a, x.b);
  const want = spec.other ? between - 360 : between;
  if (r.spread > TOLERANCE_U) out.push(`${what}: its points lie ${fmt(r.radius - r.spread)} to ${fmt(r.radius + r.spread)} u from the crossing (${x.at.map(fmt).join(', ')}): not an arc about where a and b cross`);
  if (spec.radius !== undefined && Math.abs(r.radius - spec.radius) > TOLERANCE_U) out.push(`${what}: the arc's radius is ${fmt(r.radius)} u, want ${fmt(spec.radius)} u within ${TOLERANCE_U} u`);
  if (r.aOff > TOLERANCE_DEG) out.push(`${what}: the arc starts ${fmt(r.aOff)}° off a`);
  if (r.bOff > TOLERANCE_DEG) out.push(`${what}: the arc ends ${fmt(r.bOff)}° off b`);
  if (Math.abs(r.sweep - want) > TOLERANCE_DEG) {
    const way = (deg: number): string => `${fmt(Math.abs(deg))}° ${deg >= 0 ? 'counterclockwise' : 'clockwise'}`;
    out.push(`${what}: the arc turns ${way(r.sweep)} on screen from a to b, want ${way(want)} within ${TOLERANCE_DEG}° (a to b is ${fmt(between)}° counterclockwise${spec.other ? ', and other takes the rest of the turn' : ''})`);
  }
  return out;
}
function arcAbout(x: Crossing, radius: number, sweep: number, pieces = 6): Subpath[] {
  const start = screenAngle(x.a) / DEG;
  const step = sweep / DEG / pieces;
  const k = (4 / 3) * Math.tan(step / 4);
  const on = (a: number): Pt => [x.at[0] + radius * Math.cos(a), x.at[1] - radius * Math.sin(a)];
  const tangent = (a: number): Pt => [-radius * Math.sin(a), -radius * Math.cos(a)];
  const points: Pt[] = [on(start)];
  const verbs = ['M'];
  for (let i = 0; i < pieces; i++) {
    const [a0, a1] = [start + i * step, start + (i + 1) * step];
    const [p0, p1, t0, t1] = [on(a0), on(a1), tangent(a0), tangent(a1)];
    points.push([p0[0] + k * t0[0], p0[1] + k * t0[1]], [p1[0] - k * t1[0], p1[1] - k * t1[1]], p1);
    verbs.push('C');
  }
  return [{ closed: false, verbs, points }];
}
export function cornerDistance(outline: Subpath[], x: Crossing): number {
  return Math.max(...outline.flatMap((s) => s.points).map((p) => Math.hypot(p[0] - x.at[0], p[1] - x.at[1])));
}

export function tipFailures(r: BraceReading, spec: BraceSpec, what: string): string[] {
  const out: string[] = [];
  const dir = SIDE_DIR[spec.side];
  const own = spans(tightBox(r.outline), dir);
  const tip = farthest(r.outline, dir);
  const mid = (own.across[0] + own.across[1]) / 2;
  if (Math.abs(tip.across - mid) > TOLERANCE_U) out.push(`${what}: the brace's farthest point ${spec.side} is at ${fmt(tip.across)} across, the middle of its own box at ${fmt(mid)}`);
  if (r.label === null) return [...out, `${what}: the label put at the tip has no box`];
  const lab = spans(r.label, dir);
  if (Math.abs(lab.near - tip.along - spec.labelGap) > TOLERANCE_U) out.push(`${what}: the label, put ${spec.labelGap} u beyond the tip, starts ${fmt(lab.near - tip.along)} u beyond the brace's farthest point ${spec.side}: the tip is not that point`);
  return out;
}
export function grownBoxFailures(outline: Subpath[], targets: Box[], buffer: number, what: string): string[] {
  const out: string[] = [];
  const joint = union(targets);
  const want = grown(joint, buffer);
  const got = tightBox(outline);
  const corners: [string, Pt, Pt][] = [['upper left corner', [got[0], got[1]], [want[0], want[1]]], ['lower right corner', [right(got), bottom(got)], [right(want), bottom(want)]], ['centre', centre(got), centre(joint)]];
  for (const [name, at, wanted] of corners) {
    if (Math.abs(at[0] - wanted[0]) > TOLERANCE_U || Math.abs(at[1] - wanted[1]) > TOLERANCE_U) out.push(`${what}: its ${name} is at (${at.map(fmt).join(', ')}), the joint box grown by ${buffer} u puts it at (${wanted.map(fmt).join(', ')})`);
  }
  if (Math.abs(got[2] - (joint[2] + 2 * buffer)) > TOLERANCE_U || Math.abs(got[3] - (joint[3] + 2 * buffer)) > TOLERANCE_U) out.push(`${what}: it is ${fmt(got[2])} by ${fmt(got[3])} u, its targets' ${fmt(joint[2])} by ${fmt(joint[3])} u plus twice ${buffer} u is ${fmt(joint[2] + 2 * buffer)} by ${fmt(joint[3] + 2 * buffer)} u`);
  return out;
}
export function fittedFailures(got: Box, want: { width?: number; height?: number; centre: Pt }, what: string): string[] {
  const out: string[] = [];
  if (want.width !== undefined && Math.abs(got[2] - want.width) > TOLERANCE_U) out.push(`${what}: its width is ${fmt(got[2])} u, the width it was fitted to is ${fmt(want.width)} u`);
  if (want.height !== undefined && Math.abs(got[3] - want.height) > TOLERANCE_U) out.push(`${what}: its height is ${fmt(got[3])} u, the height it was fitted to is ${fmt(want.height)} u`);
  const at = centre(got);
  if (Math.abs(at[0] - want.centre[0]) > TOLERANCE_U || Math.abs(at[1] - want.centre[1]) > TOLERANCE_U) out.push(`${what}: its centre is at (${at.map(fmt).join(', ')}), want (${want.centre.map(fmt).join(', ')})`);
  return out;
}
export function judgesFailTheirPlants(): void {
  const target: Box = [200, 100, 120, 60];
  const spec: BraceSpec = { side: 'down', gap: 6, labelGap: 4 };
  const good: BraceReading = { outline: bracePolyline(target, spec), label: labelBeyond(target, spec) };
  expect(braceFailures(good, target, spec, 'a brace'), 'the brace judge passes a brace that spans its target').toEqual([]);
  expect(braceFailures(good, [260, 100, 120, 60], spec, 'a brace left behind').length, 'the brace judge fails a brace 60 u off its target').toBeGreaterThan(0);
  expect(tipFailures(good, spec, 'a brace'), 'the tip judge passes a tip at the middle of the brace\'s bottom').toEqual([]);
  const skewed = good.outline.map((s) => ({ ...s, points: s.points.map((p, k): Pt => (k === 1 ? [p[0] + 20, p[1]] : p)) }));
  expect(tipFailures({ ...good, outline: skewed }, spec, 'a skewed brace').join('\n'), 'the tip judge fails a lowest point 20 u off the middle').toContain('farthest point down is at 280');
  expect(tipFailures({ ...good, label: [240, 150, 40, 20] }, spec, 'a label put elsewhere').join('\n'), 'the tip judge fails a label that is not 4 u beyond the lowest point').toContain('the tip is not that point');
  const square: Subpath[] = [{ closed: true, verbs: ['M', 'L', 'L', 'L', 'Z'], points: [[170, 70], [350, 70], [350, 190], [170, 190]] }];
  expect(grownBoxFailures(square, [target], 30, 'a box 30 u out'), 'the box judge passes the target\'s box grown by its buffer').toEqual([]);
  expect(grownBoxFailures(square, [target], 0, 'a box read with no buffer').length, 'the box judge fails a box 30 u larger than asked').toBeGreaterThan(0);
  expect(grownBoxFailures(square, [target, [400, 100, 20, 20]], 30, 'a box around one of two').join('\n'), 'the box judge fails a box that leaves out a target').toContain('lower right corner');
  expect(fittedFailures([10, 10, 120, 24], { width: 120, centre: [70, 22] }, 'a fitted path'), 'the fit judge passes the width it was fitted to about its centre').toEqual([]);
  expect(fittedFailures([10, 10, 200, 40], { width: 120, centre: [110, 30] }, 'a path left as drawn').join('\n'), 'the fit judge fails a width left as drawn').toContain('its width is 200 u');
  expect(fittedFailures([0, 4, 120, 24], { width: 120, centre: [100, 40] }, 'a path scaled about its origin').join('\n'), 'the fit judge fails a centre that moved').toContain('its centre is at (60, 16)');
  const x = crossingOf([[250, 300], [550, 300]], [[400, 450], [400, 150]])!;
  expect(counterclockwise(x.a, x.b), 'a line up the screen is 90° counterclockwise from one to the right').toBeCloseTo(90, 9);
  expect(arcFailures(arcAbout(x, AUTO_RADIUS, 90), x, { other: false, radius: AUTO_RADIUS }, 'a quarter turn'), 'the arc judge passes 90° counterclockwise from a to b').toEqual([]);
  expect(arcFailures(arcAbout(x, AUTO_RADIUS, -270), x, { other: false }, 'the wrong side').join('\n'), 'the arc judge fails the other side of the turn').toContain('270° clockwise');
  expect(arcFailures(arcAbout(x, AUTO_RADIUS, 88), x, { other: false }, 'a short arc').length, 'the arc judge fails an arc 2° short').toBeGreaterThan(0);
}
