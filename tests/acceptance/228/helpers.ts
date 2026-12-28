import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { copyFileSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { homedir, loadavg, tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { inflateSync } from 'node:zlib';
import { afterAll, beforeAll, expect, vi } from 'vitest';

vi.setConfig({ testTimeout: 3_600_000, hookTimeout: 3_600_000 });

export type JsonValue = null | boolean | number | string | JsonValue[] | { [key: string]: JsonValue };
export type JsonObject = { [key: string]: JsonValue };
export type Pt = [number, number];
export type Box = [number, number, number, number];

const HERE = dirname(fileURLToPath(import.meta.url));
export const REPO = join(HERE, '..', '..', '..');
const FIXTURES = join(HERE, 'fixtures');
const RENDER = 'deep-canvas-render';

export const ID = {
  1: '#228.f140ecf5',
  2: '#228.e51a1bfb',
  3: '#228.9e5d0fbf',
  4: '#228.132bc7df',
  5: '#228.b54d92c7',
  6: '#228.9ee1282e',
} as const;
export const AC = {
  1: `AC1 ${ID[1]}`,
  2: `AC2 ${ID[2]}`,
  3: `AC3 ${ID[3]}`,
  4: `AC4 ${ID[4]}`,
  5: `AC5 ${ID[5]}`,
  6: `AC6 ${ID[6]}`,
} as const;

export const TOLERANCE_U = 0.5;
const TOLERANCE_DEG = 0.1;
export const SAME_U = 0.01;
export const MAX_TARGETS = 16;
export const AUTO_RADIUS = 24;
export const DEFAULTS = { side: 'down', gap: 6, sharpness: 2, radius: 0, labelGap: 4 } as const;
export const SHAPES = ['brace', 'box', 'underline', 'cross', 'bracket'] as const;

export const FLICKS = 705_600_000;
export const fl = (seconds: number): number => Math.round(seconds * FLICKS);

const TMP = tmpdir();
const HOME = homedir();
function redact(text: string): string {
  const swaps: [string, string][] = [[resolve(REPO), '<checkout>'], [`/private${TMP}`, '<tmp>'], [TMP, '<tmp>'], [HOME, '~']];
  let out = text;
  for (const [from, to] of swaps) if (from) out = out.split(from).join(to);
  return out;
}
export const shown = (v: JsonValue | undefined, limit = 1500): string => redact(JSON.stringify(v)?.slice(0, limit) ?? 'undefined');
export const fmt = (n: number): string => (Math.abs(n - Math.round(n)) < 5e-4 ? String(Math.round(n) + 0) : n.toFixed(3));

export function isObject(value: JsonValue | undefined): value is JsonObject {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
export function obj(value: JsonValue | undefined, what: string): JsonObject {
  expect(isObject(value), `${what} is an object, got ${shown(value)}`).toBe(true);
  return value as JsonObject;
}
export function arr(value: JsonValue | undefined, what: string): JsonValue[] {
  expect(Array.isArray(value), `${what} is an array, got ${shown(value)}`).toBe(true);
  return value as JsonValue[];
}
function num(value: JsonValue | undefined, what: string): number {
  expect(typeof value === 'number' && Number.isFinite(value), `${what} is a finite number, got ${shown(value)}`).toBe(true);
  return value as number;
}
export const sha256 = (bytes: Uint8Array | string): string => createHash('sha256').update(bytes).digest('hex');
export function none(failures: readonly string[], what: string): void {
  expect(failures, `${what}:\n  ${failures.slice(0, 20).join('\n  ')}`).toEqual([]);
}
export function inconclusive(reason: string): never {
  expect.fail(`INCONCLUSIVE: ${reason}; this is not a pass`);
}

const RUSTUP_BIN = '/opt/homebrew/opt/rustup/bin';
const cargoEnv = (): NodeJS.ProcessEnv => ({
  ...process.env,
  PATH: `${RUSTUP_BIN}:${process.env['PATH'] ?? '/usr/bin:/bin'}`,
  CARGO_INCREMENTAL: process.env['CARGO_INCREMENTAL'] ?? '0',
  CARGO_PROFILE_DEV_DEBUG: process.env['CARGO_PROFILE_DEV_DEBUG'] ?? '0',
});
const targetDir = (): string => (process.env['CARGO_TARGET_DIR'] ? resolve(REPO, process.env['CARGO_TARGET_DIR']) : join(REPO, 'target'));
const cargoArgs = (release: boolean): string[] => ['build', '--locked', ...(release ? ['--release'] : []), '--bin', RENDER];

function build(dir: string, release: boolean): { path: string; error: string } {
  const args = cargoArgs(release);
  const run = spawnSync('cargo', args, { cwd: REPO, env: cargoEnv(), encoding: 'utf8', maxBuffer: 256 * 1024 * 1024 });
  if (run.error) return { path: '', error: `cargo could not run: ${redact(run.error.message)}` };
  if (run.status !== 0) {
    const tail = run.stderr.split('\n').filter((l) => !/Blocking waiting|Compiling|Finished|Downloaded|Downloading|Updating/.test(l)).join('\n').slice(-4000);
    return { path: '', error: `cargo ${args.join(' ')} failed:\n${redact(tail)}` };
  }
  const path = join(dir, release ? `${RENDER}-release` : RENDER);
  copyFileSync(join(targetDir(), release ? 'release' : 'debug', RENDER), path);
  return { path, error: '' };
}

interface Bins { debug: () => string; release: () => string; dir: () => string }
export function useRender(): Bins {
  let dir = '';
  let debug: { path: string; error: string } | null = null;
  let release: { path: string; error: string } | null = null;
  beforeAll(() => {
    dir = mkdtempSync(join(TMP, 'deep-228-'));
    debug = build(dir, false);
  });
  afterAll(() => { if (dir) rmSync(dir, { recursive: true, force: true }); dir = ''; });
  const use = (made: { path: string; error: string } | null, isRelease: boolean): string => {
    expect(made, 'the file built the binary before its tests').not.toBeNull();
    expect(made!.error, `the binary builds: cargo ${cargoArgs(isRelease).join(' ')}`).toBe('');
    return made!.path;
  };
  return {
    debug: () => use(debug, false),
    release: () => { release ??= build(dir, true); return use(release, true); },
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

export function putStore(store: string, bytes: Buffer): string {
  const sha = sha256(bytes);
  writeFileSync(join(store, sha), bytes);
  return sha;
}
export const fixtureBytes = (name: string): Buffer => readFileSync(join(FIXTURES, name));

export const LOOK: JsonObject = { light: { ground: [255, 255, 255], ink: [0, 0, 0], accent: [30, 90, 200], muted: [150, 150, 150] } };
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
export const ramp = (target: string, keys: [number, number][]): JsonObject =>
  ({ target, type: 'f32', keys: Object.fromEntries(keys.map(([s, value], k) => [`k${k}`, { t: `${s}s`, value, interp: 'linear' }])) });
export function rampAt(keys: [number, number][], seconds: number): number {
  if (seconds <= keys[0]![0]) return keys[0]![1];
  for (let i = 1; i < keys.length; i++) {
    const [s0, v0] = keys[i - 1]!;
    const [s1, v1] = keys[i]!;
    if (seconds < s1) return v0 + ((v1 - v0) * (seconds - s0)) / (s1 - s0);
  }
  return keys[keys.length - 1]![1];
}

export function document(id: string, title: string, size: [number, number], items: JsonObject[], extra: JsonObject = {}): JsonObject {
  return {
    format: 1, id, profile: 'figure', title, description: `${title}, for the acceptance tests of issue 228.`, size,
    transport: { span: '2s' },
    layers: { main: { writer: 'agent-a', title: 'Main', order: 'a0' } },
    items: Object.fromEntries(items.map((i) => [String(i['id']), i])), ...extra,
  };
}

const FORMULA_VIEW: [number, number] = [240, 60];
const FORMULA_SIZE: [number, number] = [480, 120];
export const TERM = 't-a_5e2';
const TERM_IN_SVG: Box = [10, 8, 36, 42];
export const FORMULA_KEYS: [number, number][] = [[0, 200], [1, 300]];
const FORMULA_Y = 0;
export function termBox(formulaX: number, formulaY = FORMULA_Y): Box {
  const sx = FORMULA_SIZE[0] / FORMULA_VIEW[0];
  const sy = FORMULA_SIZE[1] / FORMULA_VIEW[1];
  return [formulaX + sx * TERM_IN_SVG[0], formulaY + sy * TERM_IN_SVG[1], sx * TERM_IN_SVG[2], sy * TERM_IN_SVG[3]];
}
export const formula = (src: string, order = 'a1', at?: JsonObject): JsonObject =>
  item('formula', 'vector@1', order, { src, size: FORMULA_SIZE, colors: { '#000000': 'ink' }, alt: 'a^2 + b^2 = c^2' }, at);
const FORMULA_MOVES: JsonObject = { 'formula-x': ramp('items/formula/at/pos/0', FORMULA_KEYS) };

export function bracedTerm(src: string, spec: JsonObject = { side: 'down', gap: 6 }, id = 'brace-under-term'): JsonObject {
  return document(id, 'A brace under one term of a formula that moves', [960, 540], [
    formula(src),
    label('leg', 'a2', 'leg a'),
    around('brace', 'a3', { target: `formula#${TERM}`, shape: 'brace', label: 'leg', ...spec }),
  ], { channels: FORMULA_MOVES });
}

interface Issue { code: string; severity: string; ids: string[]; path: string }
interface Checked { ok: boolean; issues: Issue[]; errors: Issue[]; raw: JsonObject }
export function checkAll(bin: string, docs: JsonObject[], store: string): Checked[] {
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
export const listed = (issues: Issue[]): string[] => issues.map((e) => `${e.severity} ${e.code} [${e.ids.join(',')}] ${e.path}`);
export function expectClean(bin: string, docs: JsonObject[], store: string): void {
  checkAll(bin, docs, store).forEach((c, k) => {
    expect(listed(c.errors), `${String(docs[k]!['id'])}: the check raises no error`).toEqual([]);
    expect(c.ok, `${String(docs[k]!['id'])}: the check passes`).toBe(true);
  });
}
export function expectRefusedNaming(c: Checked, ids: string[], what: string): Issue {
  expect(c.ok, `${what}: the check refuses it`).toBe(false);
  const naming = c.errors.find((e) => ids.every((id) => e.ids.includes(id)));
  expect(naming, `${what}: an error names ${ids.join(' and ')} in its ids, got ${JSON.stringify(listed(c.errors))}`).toBeDefined();
  return naming!;
}

export function refusalJudgeFailsItsPlants(): void {
  const refused = (ids: string[], path: string): Checked => {
    const issue = { code: 'planted', severity: 'error', ids, path };
    return { ok: false, issues: [issue], errors: [issue], raw: {} };
  };
  expect(expectRefusedNaming(refused(['mark', 'line-a', 'line-b'], 'items/mark/params/angle'), ['line-a', 'line-b'], 'a refusal naming both').path, 'the refusal judge passes an error that names both paths').toBe('items/mark/params/angle');
  expect(() => expectRefusedNaming(refused(['mark'], 'items/mark/params/d'), ['line-a', 'line-b'], 'a refusal naming the mark alone'), 'the refusal judge fails an error that names neither path').toThrow(/names line-a and line-b/);
  expect(() => expectRefusedNaming(refused(['line-a'], 'items/mark/params/angle'), ['line-a', 'line-b'], 'a refusal naming one path'), 'the refusal judge fails an error that names one path').toThrow(/names line-a and line-b/);
  expect(() => expectRefusedNaming({ ok: true, issues: [], errors: [], raw: {} }, ['mark'], 'a document the check passes'), 'the refusal judge fails a document the check passes').toThrow(/the check refuses it/);
}

export interface Subpath { closed: boolean; verbs: string[]; points: Pt[] }
interface Part { id: string; box: Box }
interface Geo { item: string; t: number; box: Box | null; subpaths: Subpath[]; parts: Part[]; raw: JsonObject }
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
export function geometry(bin: string, store: string, asks: Ask[]): Geo[] {
  const outs = lines(bin, 'geometry', asks.map((a) => ({ doc: a.doc, item: a.item, store, t: a.t ?? 0 })));
  return outs.map((raw, k) => {
    const a = asks[k]!;
    const what = `geometry of ${a.item} in ${String(a.doc['id'])} at ${a.t ?? 0} flicks`;
    expect(raw['ok'], `${what} answers: ${shown(raw)}`).toBe(true);
    const parts = Array.isArray(raw['parts'])
      ? raw['parts'].map((v, i) => { const o = obj(v, `${what}: parts[${i}]`); return { id: String(o['id']), box: boxOf(o['box'], `${what}: parts[${i}].box`) }; })
      : [];
    return { item: a.item, t: a.t ?? 0, box: raw['box'] === undefined ? null : boxOf(raw['box'], `${what}: box`), subpaths: subpathsOf(raw['subpaths'], `${what}: subpaths`), parts, raw };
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
export function partBox(g: Geo, part: string): Box {
  const found = g.parts.find((p) => p.id === part);
  expect(found, `${g.item} lists its part ${part}: ${JSON.stringify(g.parts.map((p) => p.id))}`).toBeDefined();
  return found!.box;
}
export function expectBox(got: Box, want: Box, tolerance: number, what: string): void {
  const off = got.some((v, k) => Math.abs(v - want[k]!) > tolerance);
  expect(off, `${what} is [${got.map(fmt).join(', ')}], the fixture puts it at [${want.map(fmt).join(', ')}]`).toBe(false);
}

interface PathFrame { t: number; rebuilt: boolean; buildMs: number; outline: Subpath[]; raw: JsonObject }
export function play(bin: string, store: string, doc: JsonObject, id: string, times: number[]): PathFrame[] {
  const [raw] = lines(bin, 'path', [{ doc, item: id, store, times, timing: true }]);
  const what = `path of ${id} in ${String(doc['id'])}`;
  expect(raw!['ok'], `${what} answers: ${shown(raw)}`).toBe(true);
  const frames = arr(raw!['frames'], `${what}: frames`);
  expect(frames.length, `${what}: one frame per time`).toBe(times.length);
  return frames.map((f, k) => {
    const o = obj(f, `${what}: frame ${k}`);
    expect(typeof o['rebuilt'], `${what}: frame ${k} says whether it rebuilt: ${shown(o, 400)}`).toBe('boolean');
    return { t: num(o['t'], `${what}: frame ${k}: t`), rebuilt: o['rebuilt'] === true, buildMs: num(o['build_ms'], `${what}: frame ${k}: build_ms`), outline: subpathsOf(o['subpaths'], `${what}: frame ${k}: subpaths`), raw: o };
  });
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
export function farthest(subpaths: Subpath[], dir: Pt): { along: number; across: number } {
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
function distanceToOutline(p: Pt, subpaths: Subpath[]): number {
  let best = Infinity;
  for (const poly of flatten(subpaths)) {
    for (let i = 0; i + 1 < poly.length; i++) {
      const [a, b] = [poly[i]!, poly[i + 1]!];
      const [ex, ey] = [b[0] - a[0], b[1] - a[1]];
      const len = ex * ex + ey * ey;
      const u = len === 0 ? 0 : Math.max(0, Math.min(1, ((p[0] - a[0]) * ex + (p[1] - a[1]) * ey) / len));
      best = Math.min(best, Math.hypot(p[0] - a[0] - u * ex, p[1] - a[1] - u * ey));
    }
  }
  return best;
}
function inside(p: Pt, subpaths: Subpath[]): boolean {
  let crossings = 0;
  for (const poly of flatten(subpaths)) {
    for (let i = 0; i < poly.length; i++) {
      const [a, b] = [poly[i]!, poly[(i + 1) % poly.length]!];
      if ((a[1] > p[1]) !== (b[1] > p[1]) && p[0] < a[0] + ((p[1] - a[1]) * (b[0] - a[0])) / (b[1] - a[1])) crossings++;
    }
  }
  return crossings % 2 === 1;
}
export const right = (b: Box): number => b[0] + b[2];
const bottom = (b: Box): number => b[1] + b[3];
export const centre = (b: Box): Pt => [b[0] + b[2] / 2, b[1] + b[3] / 2];
export function union(boxes: Box[]): Box {
  const x0 = Math.min(...boxes.map((b) => b[0]));
  const y0 = Math.min(...boxes.map((b) => b[1]));
  return [x0, y0, Math.max(...boxes.map(right)) - x0, Math.max(...boxes.map(bottom)) - y0];
}
const grown = (b: Box, margin: number): Box => [b[0] - margin, b[1] - margin, b[2] + 2 * margin, b[3] + 2 * margin];
export const moved = (b: Box, dx: number, dy = 0): Box => [b[0] + dx, b[1] + dy, b[2], b[3]];
const cornersOf = (b: Box): Pt[] => [[b[0], b[1]], [right(b), b[1]], [right(b), bottom(b)], [b[0], bottom(b)]];
export function sameOutline(a: Subpath[], b: Subpath[], tolerance = SAME_U): boolean {
  const [pa, pb] = [a.flatMap((s) => s.points), b.flatMap((s) => s.points)];
  return pa.length === pb.length && a.map((s) => s.verbs.join('')).join('|') === b.map((s) => s.verbs.join('')).join('|')
    && pa.every((p, k) => Math.abs(p[0] - pb[k]![0]) <= tolerance && Math.abs(p[1] - pb[k]![1]) <= tolerance);
}

type Side = 'down' | 'up' | 'left' | 'right';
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
export function braceJudgeFailsItsPlants(): void {
  const target: Box = [220, 16, 72, 84];
  const spec: BraceSpec = { side: 'down', gap: 6, labelGap: 4 };
  const good: BraceReading = { outline: bracePolyline(target, spec), label: labelBeyond(target, spec) };
  expect(braceFailures(good, target, spec, 'a brace as the criterion words it'), 'the brace judge passes a brace that spans, points at the centre and carries its label').toEqual([]);
  expect(braceFailures(good, moved(target, 50), spec, 'a brace left behind').join('\n'), 'the brace judge fails a brace that stayed while its target moved 50 u').toContain('spans x 220');
  expect(braceFailures({ ...good, outline: bracePolyline(target, { ...spec, gap: 0 }) }, target, spec, 'a brace with no gap').join('\n'), 'the brace judge fails a brace drawn on the box').toContain('its gap is 6 u');
  const lopsided = good.outline.map((s) => ({ ...s, points: s.points.map((p, k): Pt => (k === 1 ? [p[0] + 3, p[1]] : p)) }));
  expect(braceFailures({ ...good, outline: lopsided }, target, spec, 'a lopsided brace').join('\n'), 'the brace judge fails a tip 3 u off the centre').toContain('tip is at x 259');
  expect(braceFailures({ ...good, label: moved(good.label!, 0, 2) }, target, spec, 'a label too far').join('\n'), 'the brace judge fails a label 6 u beyond the tip').toContain('label_gap is 4 u');
  expect(braceFailures({ ...good, label: moved(good.label!, 80) }, target, spec, 'a label aside').join('\n'), 'the brace judge fails a label beside the tip').toContain('not beyond the tip');
  expect(braceFailures({ ...good, label: null }, target, spec, 'a brace with no label').join('\n'), 'the brace judge fails a missing label').toContain('no box');
  const up: BraceSpec = { side: 'up', gap: 6, labelGap: 4 };
  expect(braceFailures({ outline: bracePolyline(target, up), label: labelBeyond(target, up) }, target, up, 'a brace over'), 'the brace judge reads a brace over its target').toEqual([]);
  expect(braceFailures(good, target, up, 'a brace under read as over').length, 'the brace judge fails a brace on the wrong side').toBeGreaterThan(0);
}

function roundedBox(b: Box, radius: number): Subpath[] {
  const [x0, y0, x1, y1] = [b[0], b[1], right(b), bottom(b)];
  if (radius === 0) return [{ closed: true, verbs: ['M', 'L', 'L', 'L', 'Z'], points: [[x0, y0], [x1, y0], [x1, y1], [x0, y1]] }];
  const k = radius * 0.5522847498;
  const r = radius;
  return [{
    closed: true,
    verbs: ['M', 'L', 'C', 'L', 'C', 'L', 'C', 'L', 'C', 'Z'],
    points: [
      [x0 + r, y0], [x1 - r, y0], [x1 - r + k, y0], [x1, y0 + r - k], [x1, y0 + r],
      [x1, y1 - r], [x1, y1 - r + k], [x1 - r + k, y1], [x1 - r, y1],
      [x0 + r, y1], [x0 + r - k, y1], [x0, y1 - r + k], [x0, y1 - r],
      [x0, y0 + r], [x0, y0 + r - k], [x0 + r - k, y0], [x0 + r, y0],
    ],
  }];
}
const SIDES = ['west', 'north', 'east', 'south'] as const;
const CORNERS = ['north-west', 'north-east', 'south-east', 'south-west'] as const;
export function boxFailures(outline: Subpath[], targets: Box[], spec: { gap: number; radius: number }, what: string): string[] {
  const out: string[] = [];
  const all = union(targets);
  const want = grown(all, spec.gap);
  const got = tightBox(outline);
  const sides = (b: Box): number[] => [b[0], b[1], right(b), bottom(b)];
  sides(got).forEach((v, k) => {
    if (Math.abs(v - sides(want)[k]!) > TOLERANCE_U) out.push(`${what}: the box's ${SIDES[k]} side is at ${fmt(v)}, ${spec.gap} u outside its targets' ${SIDES[k]} side is ${fmt(sides(want)[k]!)}, within ${TOLERANCE_U} u (the targets' union is [${all.map(fmt).join(', ')}])`);
  });
  targets.forEach((t, k) => {
    const left = cornersOf(t).filter((p) => !inside(p, outline));
    if (left.length) out.push(`${what}: target ${k}'s corner (${left[0]!.map(fmt).join(', ')}) lies outside the drawn box: it does not enclose every target`);
  });
  const cut = spec.radius * (Math.SQRT2 - 1);
  cornersOf(want).forEach((p, k) => {
    const d = distanceToOutline(p, outline);
    if (Math.abs(d - cut) > TOLERANCE_U) out.push(`${what}: the box's ${CORNERS[k]} corner passes ${fmt(d)} u from the corner point, radius ${spec.radius} passes ${fmt(cut)} u from it`);
  });
  return out;
}
export function boxJudgeFailsItsPlants(): void {
  const targets: Box[] = [[100, 100, 80, 40], [220, 160, 60, 90]];
  const spec = { gap: 8, radius: 6 };
  expect(boxFailures(roundedBox(grown(union(targets), 8), 6), targets, spec, 'a box as the criterion words it'), 'the box judge passes a box 8 u outside both targets with radius 6').toEqual([]);
  expect(boxFailures(roundedBox(grown(targets[0]!, 8), 6), targets, spec, 'a box around the first target only').join('\n'), 'the box judge fails a box that leaves out one target').toContain('east side is at 188');
  expect(boxFailures(roundedBox(grown(union(targets), 6), 6), targets, spec, 'a box at the default gap').join('\n'), 'the box judge fails a 6 u margin').toContain('west side is at 94');
  expect(boxFailures(roundedBox(grown(union(targets), 8), 0), targets, spec, 'a square box').join('\n'), 'the box judge fails sharp corners').toContain('radius 6');
  expect(boxFailures(roundedBox([92, 92, 20, 20], 6), [[100, 100, 4, 4], [300, 300, 4, 4]], spec, 'a small box').join('\n'), 'the box judge fails a target left outside').toContain('lies outside the drawn box');
}

export function crossFailures(outline: Subpath[], target: Box, what: string): string[] {
  const out: string[] = [];
  const [x0, y0, w, h] = target;
  const vertices = outline.flatMap((s) => s.points);
  const on = (p: Pt): boolean => distanceToOutline(p, outline) <= TOLERANCE_U;
  cornersOf(target).forEach((c, k) => {
    if (!vertices.some((v) => Math.hypot(v[0] - c[0], v[1] - c[1]) <= TOLERANCE_U)) out.push(`${what}: no stroke of the cross ends on the ${CORNERS[k]} corner (${c.map(fmt).join(', ')})`);
  });
  const quarters: Pt[] = [[x0 + w / 4, y0 + h / 4], [x0 + (3 * w) / 4, y0 + (3 * h) / 4], [x0 + (3 * w) / 4, y0 + h / 4], [x0 + w / 4, y0 + (3 * h) / 4]];
  quarters.forEach((q) => { if (!on(q)) out.push(`${what}: the cross misses (${q.map(fmt).join(', ')}), a point on a diagonal of its target's box`); });
  const mids: Pt[] = [[x0 + w / 2, y0], [x0 + w, y0 + h / 2], [x0 + w / 2, y0 + h], [x0, y0 + h / 2]];
  mids.forEach((m) => { if (on(m)) out.push(`${what}: the outline runs along a side of the box, through (${m.map(fmt).join(', ')}): a cross runs corner to corner only`); });
  return out;
}
export function crossJudgeFailsItsPlants(): void {
  const target: Box = [100, 100, 80, 40];
  const stroke2 = (a: Pt, b: Pt): Subpath => ({ closed: false, verbs: ['M', 'L'], points: [a, b] });
  const cross = [stroke2([100, 100], [180, 140]), stroke2([100, 140], [180, 100])];
  expect(crossFailures(cross, target, 'a cross'), 'the cross judge passes two strokes joining opposite corners').toEqual([]);
  expect(crossFailures([cross[0]!], target, 'one stroke').join('\n'), 'the cross judge fails a single diagonal').toContain('no stroke of the cross ends on the north-east corner');
  expect(crossFailures(roundedBox(target, 0), target, 'a box').join('\n'), 'the cross judge fails a box').toContain('a cross runs corner to corner only');
  expect(crossFailures([stroke2([94, 94], [186, 146]), stroke2([94, 146], [186, 94])], target, 'a cross grown by 6 u').length, 'the cross judge fails a cross that overshoots the corners by 6 u').toBeGreaterThan(0);
}

export function fitFailures(drawn: Box, box: Box, want: { width?: number; height?: number }, what: string): string[] {
  const out: string[] = [];
  const sizes: [string, number, number, number | undefined][] = [['width', drawn[2], box[2], want.width], ['height', drawn[3], box[3], want.height]];
  for (const [name, outline, own, wanted] of sizes) {
    if (wanted === undefined) continue;
    if (Math.abs(outline - wanted) > TOLERANCE_U) out.push(`${what}: its drawn ${name} is ${fmt(outline)} u, want ${fmt(wanted)} u within ${TOLERANCE_U}`);
    if (Math.abs(own - wanted) > TOLERANCE_U) out.push(`${what}: its box's ${name} is ${fmt(own)} u, want ${fmt(wanted)} u within ${TOLERANCE_U}`);
  }
  return out;
}
export function fitJudgeFailsItsPlants(): void {
  const padded: Box = [0, 8.8, 88, 17.6];
  expect(fitFailures(padded, padded, { width: 72 + 2 * 8 }, 'a fitted brace'), 'the fit judge passes the term\'s width plus twice the pad').toEqual([]);
  const bare: Box = [0, 7.2, 72, 14.4];
  expect(fitFailures(bare, bare, { width: 88 }, 'a fit that forgets the pad').join('\n'), 'the fit judge fails the term\'s bare width').toContain('drawn width is 72 u, want 88 u');
  expect(fitFailures(padded, [0, 20, 200, 40], { width: 88 }, 'a box left unscaled').join('\n'), 'the fit judge fails a box that kept its own width').toContain('box\'s width is 200 u');
  expect(fitFailures([0, 20, 200, 40], [0, 20, 200, 40], { width: 88 }, 'no fit').length, 'the fit judge fails a brace left at its own size, by its outline and by its box').toBe(2);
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
function counterclockwise(a: Pt, b: Pt): number {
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
export function elbowFailures(outline: Subpath[], x: Crossing, radius: number, what: string): string[] {
  const out: string[] = [];
  if (outline.some((s) => s.verbs.some((v) => v === 'Q' || v === 'C'))) out.push(`${what}: an elbow is two straight segments, this outline curves`);
  const want: [string, Pt][] = [
    ['its end on a', [x.at[0] + radius * x.a[0], x.at[1] + radius * x.a[1]]],
    ['its corner', [x.at[0] + radius * (x.a[0] + x.b[0]), x.at[1] + radius * (x.a[1] + x.b[1])]],
    ['its end on b', [x.at[0] + radius * x.b[0], x.at[1] + radius * x.b[1]]],
  ];
  const vertices = outline.flatMap((s) => s.points);
  const near = (p: Pt, q: Pt): boolean => Math.hypot(p[0] - q[0], p[1] - q[1]) <= TOLERANCE_U;
  for (const [name, p] of want) if (!vertices.some((v) => near(v, p))) out.push(`${what}: ${name} should be at (${p.map(fmt).join(', ')}), its vertices are ${JSON.stringify(vertices.map((v) => v.map((n) => Number(n.toFixed(2)))))}`);
  const stray = vertices.find((v) => !want.some(([, p]) => near(v, p)));
  if (stray) out.push(`${what}: its vertex (${stray.map(fmt).join(', ')}) is none of the elbow's two ends and its corner`);
  return out;
}
export function cornerDistance(outline: Subpath[], x: Crossing): number {
  return Math.max(...outline.flatMap((s) => s.points).map((p) => Math.hypot(p[0] - x.at[0], p[1] - x.at[1])));
}
export function angleJudgesFailTheirPlants(): void {
  const lineA: [Pt, Pt] = [[250, 300], [550, 300]];
  const sixty = crossingOf(lineA, [[325, 300 + 75 * Math.sqrt(3)], [475, 300 - 75 * Math.sqrt(3)]])!;
  expect(sixty.at[0], 'the fixture\'s lines cross at x 400').toBeCloseTo(400, 9);
  expect(counterclockwise(sixty.a, sixty.b), 'the fixture\'s b is 60° counterclockwise on screen from a').toBeCloseTo(60, 9);
  expect(arcFailures(arcAbout(sixty, 24, 60), sixty, { other: false, radius: 24 }, 'a 60° arc'), 'the arc judge passes 60° counterclockwise from a to b').toEqual([]);
  expect(arcFailures(arcAbout(sixty, 24, -300), sixty, { other: true }, 'the rest of the turn'), 'the arc judge passes the 300° rest of the turn').toEqual([]);
  expect(arcFailures(arcAbout(sixty, 24, -300), sixty, { other: false }, 'the wrong side').join('\n'), 'the arc judge fails an arc that takes the wrong side of the turn').toContain('300° clockwise');
  expect(arcFailures(arcAbout(sixty, 24, 60), sixty, { other: true }, 'other ignored').join('\n'), 'the arc judge fails other drawn as the default').toContain('want 300° clockwise');
  expect(arcFailures(arcAbout(sixty, 24, 60.3), sixty, { other: false }, 'a wide arc').length, 'the arc judge fails an arc 0.3° too wide').toBeGreaterThan(0);
  expect(arcFailures(arcAbout({ ...sixty, at: [403, 300] }, 24, 60), sixty, { other: false }, 'an arc off the crossing').join('\n'), 'the arc judge fails an arc about another point').toContain('not an arc about where a and b cross');
  expect(arcFailures(arcAbout(sixty, 16, 60), sixty, { other: false, radius: 24 }, 'a small arc').join('\n'), 'the arc judge fails a radius of 16 u for 24').toContain('radius is 16');
  const square = crossingOf(lineA, [[400, 450], [400, 150]])!;
  expect(counterclockwise(square.a, square.b), 'the fixture\'s upright b is 90° counterclockwise on screen from a').toBeCloseTo(90, 9);
  const elbow = (r: number, corner: Pt): Subpath[] => [{ closed: false, verbs: ['M', 'L', 'L'], points: [[400 + r, 300], corner, [400, 300 - r]] }];
  expect(elbowFailures(elbow(30, [430, 270]), square, 30, 'an elbow'), 'the elbow judge passes two segments meeting square').toEqual([]);
  expect(cornerDistance(elbow(30, [430, 270]), square), 'its corner is radius × √2 from the crossing').toBeCloseTo(30 * Math.SQRT2, 9);
  expect(elbowFailures(elbow(30, [421.2, 278.8]), square, 30, 'a chamfer').join('\n'), 'the elbow judge fails a corner radius from the crossing').toContain('its corner should be at (430, 270)');
  expect(elbowFailures(arcAbout(square, 30, 90), square, 30, 'an arc').join('\n'), 'the elbow judge fails an arc').toContain('this outline curves');
}

export function rebuildFailures(frames: PathFrame[], targetMoved: boolean[], id: string): string[] {
  const out: string[] = [];
  frames.forEach((f, k) => {
    const changed = k === 0 || !sameOutline(f.outline, frames[k - 1]!.outline);
    if (targetMoved[k]) {
      if (!f.rebuilt) out.push(`${id}: frame ${k}, where a target moved, did not rebuild`);
      if (!changed) out.push(`${id}: frame ${k}, where a target moved, draws the outline of the frame before`);
    } else {
      if (f.rebuilt || f.buildMs !== 0) out.push(`${id}: frame ${k}, where no target moved, rebuilt (rebuilt ${String(f.rebuilt)}, build_ms ${f.buildMs}): a still frame gained work`);
      if (changed) out.push(`${id}: frame ${k}, where no target moved, draws another outline than the frame before`);
    }
  });
  return out;
}
export function rebuildJudgeFailsItsPlants(): void {
  const at = (x: number): Subpath[] => bracePolyline([x, 100, 80, 40], { side: 'down', gap: 6, labelGap: 4 });
  const frame = (x: number, rebuilt: boolean, buildMs: number): PathFrame => ({ t: 0, rebuilt, buildMs, outline: at(x), raw: {} });
  const plan = [true, true, false, false];
  expect(rebuildFailures([frame(0, true, 0.2), frame(10, true, 0.2), frame(10, false, 0), frame(10, false, 0)], plan, 'brace'), 'the rebuild judge passes a brace built only when its target moved').toEqual([]);
  const every = rebuildFailures([frame(0, true, 0.2), frame(10, true, 0.2), frame(10, true, 0.2), frame(10, true, 0.2)], plan, 'brace');
  expect(every.length, 'the rebuild judge fails a brace that rebuilds every frame, once per still frame').toBe(2);
  expect(every[0], 'and its failure names the item and the still frame').toMatch(/^brace: frame 2, where no target moved, rebuilt/);
  expect(rebuildFailures([frame(0, true, 0.2), frame(10, true, 0.2), frame(10, false, 0.05), frame(10, false, 0)], plan, 'brace').join('\n'), 'the rebuild judge fails build time spent in a still frame').toContain('build_ms 0.05');
  expect(rebuildFailures([frame(0, true, 0.2), frame(0, false, 0), frame(0, false, 0), frame(0, false, 0)], plan, 'brace').join('\n'), 'the rebuild judge fails a brace fitted once').toContain('frame 1, where a target moved, did not rebuild');
}

export const load = (): number => loadavg()[0]!;
interface Bench { fingerprint: () => JsonObject; judgeLimit: (o: unknown) => JsonObject; validateBudgets: (current: unknown, base: unknown) => void }
const bench = async (): Promise<Bench> => (await import(join(REPO, 'scripts', 'benchmark.mjs'))) as Bench;
export async function judgeLimit(limit: number, runs: number[], loads: { start: number; end: number }[]): Promise<JsonObject> {
  const b = await bench();
  return b.judgeLimit({ limit, runs, fingerprint: b.fingerprint(), loads });
}
export async function timingProblem(): Promise<string> {
  const now = load();
  const v = await judgeLimit(1, [0, 0, 0, 0, 0], Array.from({ length: 5 }, () => ({ start: now, end: now })));
  return v['status'] === 'PASS' ? '' : String(v['reason'] ?? v['status']);
}
export async function validateBudgets(current: JsonObject, base: JsonObject): Promise<void> {
  (await bench()).validateBudgets(current, base);
}
export function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid]! : (sorted[mid - 1]! + sorted[mid]!) / 2;
}

interface Image { width: number; height: number; rgba: Uint8Array }
export function decodePng(file: Buffer): Image {
  let width = 0;
  let height = 0;
  let depth = 0;
  let color = 0;
  let interlace = 0;
  const data: Buffer[] = [];
  for (let at = 8; at < file.length;) {
    const length = file.readUInt32BE(at);
    const type = file.toString('latin1', at + 4, at + 8);
    const body = file.subarray(at + 8, at + 8 + length);
    if (type === 'IHDR') { width = body.readUInt32BE(0); height = body.readUInt32BE(4); depth = body[8]!; color = body[9]!; interlace = body[12]!; }
    else if (type === 'IDAT') data.push(body);
    else if (type === 'IEND') break;
    at += 12 + length;
  }
  const channels = color === 2 ? 3 : color === 6 ? 4 : 0;
  if (!channels || depth !== 8 || interlace !== 0) throw Error(`the PNG is depth ${depth}, color type ${color}, interlace ${interlace}: not read`);
  const stride = width * channels;
  const raw = inflateSync(Buffer.concat(data));
  const rgba = new Uint8Array(width * height * 4);
  let previous = new Uint8Array(stride);
  for (let y = 0; y < height; y++) {
    const filter = raw[y * (stride + 1)]!;
    const row = new Uint8Array(raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1)));
    for (let i = 0; i < stride; i++) {
      const a = i >= channels ? row[i - channels]! : 0;
      const b = previous[i]!;
      const c = i >= channels ? previous[i - channels]! : 0;
      const p = a + b - c;
      const paeth = Math.abs(p - a) <= Math.abs(p - b) && Math.abs(p - a) <= Math.abs(p - c) ? a : Math.abs(p - b) <= Math.abs(p - c) ? b : c;
      const v = [row[i]!, row[i]! + a, row[i]! + b, row[i]! + ((a + b) >> 1), row[i]! + paeth][filter];
      if (v === undefined) throw Error(`PNG filter ${filter}`);
      row[i] = v & 255;
    }
    for (let x = 0; x < width; x++) {
      const o = (y * width + x) * 4;
      rgba[o] = row[x * channels]!;
      rgba[o + 1] = row[x * channels + 1]!;
      rgba[o + 2] = row[x * channels + 2]!;
      rgba[o + 3] = channels === 4 ? row[x * channels + 3]! : 255;
    }
    previous = row;
  }
  return { width, height, rgba };
}
export function inked(image: Image): number {
  let n = 0;
  for (let o = 0; o < image.rgba.length; o += 4) if (image.rgba[o] !== image.rgba[0] || image.rgba[o + 1] !== image.rgba[1] || image.rgba[o + 2] !== image.rgba[2]) n++;
  return n;
}
export function apng(frames: Buffer[], delayMs: number): Buffer {
  const table = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
  const crc = (b: Buffer): number => { let c = 0xffffffff; for (const v of b) c = table[(c ^ v) & 255]! ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
  const u32 = (v: number): Buffer => { const b = Buffer.alloc(4); b.writeUInt32BE(v); return b; };
  const chunk = (type: string, body: Buffer): Buffer => { const t = Buffer.concat([Buffer.from(type, 'latin1'), body]); return Buffer.concat([u32(body.length), t, u32(crc(t))]); };
  const chunks = (png: Buffer): { type: string; body: Buffer }[] => {
    const out: { type: string; body: Buffer }[] = [];
    for (let at = 8; at < png.length;) { const n = png.readUInt32BE(at); out.push({ type: png.toString('latin1', at + 4, at + 8), body: png.subarray(at + 8, at + 8 + n) }); at += 12 + n; }
    return out;
  };
  const header = chunks(frames[0]!).find((c) => c.type === 'IHDR')!.body;
  const parts: Buffer[] = [frames[0]!.subarray(0, 8), chunk('IHDR', header), chunk('acTL', Buffer.concat([u32(frames.length), u32(0)]))];
  let seq = 0;
  frames.forEach((png, f) => {
    const delay = Buffer.alloc(4);
    delay.writeUInt16BE(delayMs, 0);
    delay.writeUInt16BE(1000, 2);
    parts.push(chunk('fcTL', Buffer.concat([u32(seq++), header.subarray(0, 8), u32(0), u32(0), delay, Buffer.from([0, 0])])));
    for (const c of chunks(png)) {
      if (c.type !== 'IDAT') continue;
      parts.push(f === 0 ? chunk('IDAT', c.body) : chunk('fdAT', Buffer.concat([u32(seq++), c.body])));
    }
  });
  parts.push(chunk('IEND', Buffer.alloc(0)));
  return Buffer.concat(parts);
}
