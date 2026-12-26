import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { inflateSync } from 'node:zlib';
import { afterAll, afterEach, beforeAll, expect, vi } from 'vitest';

export type JsonValue = string | number | boolean | null | JsonValue[] | { [k: string]: JsonValue };
export type JsonObject = { [k: string]: JsonValue };

vi.setConfig({ testTimeout: 1_800_000, hookTimeout: 3_600_000 });

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = join(HERE, '..', '..', '..');

const shown = (v: unknown): string => (JSON.stringify(v) ?? 'undefined').slice(0, 1500);
const isObject = (v: JsonValue | undefined): v is JsonObject => typeof v === 'object' && v !== null && !Array.isArray(v);
function obj(v: JsonValue | undefined, what: string): JsonObject {
  expect(isObject(v), `${what} is an object, got ${shown(v)}`).toBe(true);
  return v as JsonObject;
}
function arr(v: JsonValue | undefined, what: string): JsonValue[] {
  expect(Array.isArray(v), `${what} is an array, got ${shown(v)}`).toBe(true);
  return v as JsonValue[];
}
const clone = <T extends JsonValue>(v: T): T => JSON.parse(JSON.stringify(v)) as T;
const sha256 = (bytes: Uint8Array | string): string => createHash('sha256').update(bytes).digest('hex');

export function none(failures: readonly string[], what: string): void {
  expect(failures, `${what}:\n  ${failures.join('\n  ')}`).toEqual([]);
}
export function failsNaming(failures: readonly string[], words: string, what: string): void {
  expect(failures.some((f) => f.includes(words)), `${what} fails, saying "${words}"; its failures: ${failures.join(' | ') || 'none'}`).toBe(true);
}

type Build = 'deep-gpu' | 'deep-show';
const targetDir = (): string => { const t = process.env['CARGO_TARGET_DIR']; return t ? resolve(REPO, t) : join(REPO, 'target'); };
export function useBins(builds: readonly Build[]): (b: Build) => string {
  let dir = '';
  const errors = new Map<Build, string>();
  beforeAll(() => {
    if (process.platform !== 'darwin') expect.fail(`INCONCLUSIVE: these pictures are drawn on macOS's Metal device; this is ${process.platform}; this is not a pass`);
    dir = mkdtempSync(join(tmpdir(), 'deep-2439-bin-'));
    for (const b of builds) {
      const env = { ...process.env, CARGO_INCREMENTAL: '0', CARGO_PROFILE_DEV_DEBUG: '0' };
      const r = spawnSync('cargo', ['build', '--locked', '--bin', b], { cwd: REPO, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, env });
      if (r.error) errors.set(b, `BLOCKED: cargo could not run: ${r.error.message}`);
      else if (r.status !== 0) errors.set(b, r.stderr.slice(-4000));
      else copyFileSync(join(targetDir(), 'debug', b), join(dir, b));
    }
  }, 3_600_000);
  afterAll(() => { if (dir) rmSync(dir, { recursive: true, force: true }); });
  return (b) => {
    expect(errors.get(b) ?? '', `${b} builds: cargo build --locked --bin ${b}`).toBe('');
    return join(dir, b);
  };
}
export function useFolders(): () => string {
  const made: string[] = [];
  afterEach(() => { for (const d of made.splice(0)) rmSync(d, { recursive: true, force: true }); });
  return () => { const d = mkdtempSync(join(tmpdir(), 'deep-2439-')); made.push(d); return d; };
}

function run(bin: string, scenario: JsonObject): JsonObject[] {
  const r = spawnSync(bin, ['run'], { cwd: REPO, input: `${JSON.stringify(scenario)}\n`, encoding: 'utf8', maxBuffer: 1024 * 1024 * 1024, timeout: 900_000, killSignal: 'SIGKILL' });
  if (r.error) throw Error(`${bin} run: ${r.error.message}`);
  const said = `stdout: ${r.stdout.slice(0, 1500)}; stderr: ${r.stderr.slice(-2000)}`;
  expect(r.status, `the run exits 0 (${r.signal ?? 'no signal'}); ${said}`).toBe(0);
  const answer = obj(JSON.parse(r.stdout.trim()) as JsonValue, 'the answer');
  expect(answer['ok'], `the scenario is accepted; ${said}`).toBe(true);
  return arr(answer['replies'], 'replies').map((x, i) => obj(x, `replies[${i}]`));
}

export interface Picture { width: number; height: number; rgba: Uint8Array }
function paeth(a: number, b: number, c: number): number {
  const p = a + b - c; const pa = Math.abs(p - a); const pb = Math.abs(p - b); const pc = Math.abs(p - c);
  return pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
}
function decodePng(file: Buffer): Picture {
  let pos = 8; let width = 0; let height = 0; let channels = 4;
  const data: Buffer[] = [];
  while (pos < file.length) {
    const length = file.readUInt32BE(pos);
    const type = file.toString('latin1', pos + 4, pos + 8);
    const body = file.subarray(pos + 8, pos + 8 + length);
    if (type === 'IHDR') {
      width = body.readUInt32BE(0); height = body.readUInt32BE(4);
      if (body[8] !== 8 || (body[9] !== 2 && body[9] !== 6) || body[12] !== 0) throw Error(`the reader takes 8-bit RGB or RGBA PNGs with no interlace, not depth ${body[8]}, color ${body[9]}, interlace ${body[12]}`);
      channels = body[9] === 6 ? 4 : 3;
    } else if (type === 'IDAT') data.push(body);
    pos += 12 + length;
  }
  const stride = width * channels;
  const raw = inflateSync(Buffer.concat(data));
  const rgba = new Uint8Array(width * height * 4).fill(255);
  let previous = new Uint8Array(stride);
  for (let y = 0; y < height; y++) {
    const filter = raw[y * (stride + 1)]!;
    const line = new Uint8Array(raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1)));
    for (let i = 0; i < stride; i++) {
      const a = i >= channels ? line[i - channels]! : 0; const b = previous[i]!; const c = i >= channels ? previous[i - channels]! : 0;
      line[i] = (line[i]! + [0, a, b, (a + b) >> 1, paeth(a, b, c)][filter]!) & 255;
    }
    for (let x = 0; x < width; x++) for (let k = 0; k < channels; k++) rgba[(y * width + x) * 4 + k] = line[x * channels + k]!;
    previous = line;
  }
  return { width, height, rgba };
}
function pictureAt(path: string, what: string): Picture {
  expect(existsSync(path), `${what} was written`).toBe(true);
  const p = decodePng(readFileSync(path));
  expect([p.width, p.height], `${what} is the page's size`).toEqual(SIZE);
  return p;
}

export type Color = [number, number, number];
export const SIZE: [number, number] = [480, 270];
export const FPS = 8;
export const FLICKS = 705_600_000;
export const frameTime = (k: number): number => (k * FLICKS) / FPS;

export interface Ruled { pitch: number; first: number; width: number; role: string; opacity: number }
export interface Paper {
  rules?: Ruled;
  margin?: { x: number; width: number; role: string; opacity: number };
  spine?: { kind: 'spiral'; x: number; pitch: number; hole: number; wire: number };
  grid?: number;
  anchor?: 'page' | 'frame';
}
export const NOTEBOOK: Paper = {
  rules: { pitch: 40, first: 30, width: 4, role: 'rule', opacity: 1 },
  margin: { x: 60, width: 4, role: 'margin', opacity: 0.5 },
  spine: { kind: 'spiral', x: 24, pitch: 60, hole: 12, wire: 4 },
};
export interface Pencil { wobble_px: number; segment_px: number; passes: number; opacity: number }
export interface Boil { hz: number; amount_px: number; cycle: number }

const SHIPPED = JSON.parse(readFileSync(join(REPO, 'crates', 'deep-canvas-marks', 'looks', 'notebook_pencil.json'), 'utf8')) as JsonObject;
export function lookOf(ground: JsonObject, pencil?: Pencil, boil?: Boil): JsonObject {
  const look = clone(SHIPPED);
  look['id'] = 'page-2439';
  look['ground'] = ground;
  look['lines'] = { line: pencil ? { kind: 'pencil', width: 6, ...pencil } : { kind: 'exact', width: 6 }, pen: { kind: 'exact', width: 6 } };
  const time = obj(look['time'], 'the look\'s time');
  delete time['boil'];
  if (boil) time['boil'] = { ...boil, scope: 'lines', while: 'always', seed: 'document' };
  return look;
}
export const paperGround = (paper: Paper): JsonObject => ({ kind: 'paper', params: { role: 'ground', ...paper } as unknown as JsonObject });
export function colorOf(role: string): Color {
  const name = String(obj(SHIPPED['roles'], 'roles')[role]);
  const hex = String(obj(SHIPPED['palette'], 'palette')[name]);
  return [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)) as Color;
}

export type Box = [number, number, number, number];
export const card = (box: Box): JsonObject => ({ kind: 'rect@1', params: { box, paint: { fill: { role: 'accent' } } } });
export const stroke = (d: string, more: JsonObject = {}, ops: JsonObject[] = []): JsonObject =>
  ({ kind: 'path@1', params: { d, ops, paint: { stroke: { role: 'ink', width: 6, ...more } } } });
export const words = (text: string, pos: [number, number], size: number): JsonObject =>
  ({ kind: 'text@1', params: { text, size }, at: { pos: [...pos, 0] } });
export interface Camera { target: [number, number]; width: number }
export function filmOf(items: Record<string, JsonObject>, more: { camera?: Camera; channels?: JsonObject; markers?: JsonObject; span?: string } = {}): JsonObject {
  const all: Record<string, JsonObject> = { ...items };
  if (more.camera) all['cam'] = { kind: 'camera@1', params: { projection: 'orthographic', target: [...more.camera.target, 0], view_width: more.camera.width } };
  const film: JsonObject = {
    format: 1, id: 'film-2439', profile: 'film', title: 'A page of paper', description: 'Paper and pencil strokes for the #2439 acceptance tests.',
    size: SIZE, seed: 2439, transport: { span: more.span ?? '2s', frame_rate: `${FPS}/1` },
    layers: { main: { writer: 'agent-a', title: 'Main', order: 'a1' } },
    items: Object.fromEntries(Object.entries(all).map(([id, item], i) => [id, { id, name: id, order: `b${String(i).padStart(2, '0')}`, layer: 'main', ...item }])),
  };
  if (more.camera) film['camera'] = 'cam';
  if (more.channels) film['channels'] = more.channels;
  if (more.markers) film['markers'] = more.markers;
  return film;
}

const DOC = '01JB2439D00000000000000001';
const CLAIM = 'claim:01JB2439C00000000000000001';
const REQUIREMENT = 'req:01JB2439Q00000000000000001';
const AGENT = 'sess-alpha';
const AGENT_PROCESS: JsonObject = { pid: 4100, start: 1_000 };
const PROCESSES: JsonObject[] = [{ pid: 1, ppid: 0, start: 0 }, { pid: 3001, ppid: 1, start: 110 }, { pid: 4100, ppid: 3001, start: 1_000 }];
const LICENSE: JsonObject = { id: 'Apache-2.0', terms: 'Apache License, version 2.0.', shareable: true, credit: 'Test fixture made by the #2439 acceptance tests.' };
function show(bin: string, evidence: string, film: JsonObject, look: JsonObject, calls: JsonObject[]): JsonObject[] {
  const bytes = JSON.stringify(look);
  const sha = sha256(bytes);
  mkdirSync(join(evidence, sha.slice(0, 2)), { recursive: true });
  writeFileSync(join(evidence, sha.slice(0, 2), sha.slice(2)), bytes);
  const document = clone(film);
  delete document['id']; delete document['layers'];
  for (const item of Object.values(obj(document['items'], 'items'))) delete (item as JsonObject)['layer'];
  const id = String(look['id']);
  document['look'] = { asset: `${id}@1`, theme: 'light' };
  document['assets'] = { [id]: { sha256: sha, license: LICENSE } };
  const replies = run(bin, {
    evidence, sessions: { [AGENT]: { thread: 'thread-alpha', name: 'An agent', process: AGENT_PROCESS } }, processes: PROCESSES,
    panels: { main: { rect: [0, 0, ...SIZE] } }, docs: { [DOC]: { panel: 'main' } },
    claims: { [CLAIM]: { session: AGENT, deliverables: [DOC], requirements: [{ id: REQUIREMENT, check: { kind: 'film.layout' } }] } },
    calls: [{ call: 'deep_show', session: AGENT, doc: DOC, document, include: ['issues'] }, ...calls],
  });
  expect(replies[0]!['outcome'], `the film is presented: ${shown(replies[0])}`).toBe('presented');
  expect(replies.length, 'one reply per call').toBe(calls.length + 1);
  return replies.slice(1);
}
const stored = (evidence: string, sha: JsonValue | undefined, what: string): Picture => {
  expect(sha, `${what} names its picture`).toMatch(/^[0-9a-f]{64}$/);
  return pictureAt(join(evidence, String(sha).slice(0, 2), String(sha).slice(2)), what);
};
export function stills(bin: string, folder: string, film: JsonObject, look: JsonObject, frames: readonly number[], view: JsonObject = {}): Picture[] {
  const replies = show(bin, folder, film, look, frames.map((k) => ({ call: 'eval', doc: DOC, t: frameTime(k), pixels: true, view })));
  return replies.map((r, i) => {
    expect(r['outcome'], `the still of frame ${frames[i]} is evaluated: ${shown(r)}`).toBe('evaluated');
    return stored(folder, obj(arr(r['snapshots'], 'snapshots')[0], 'snapshots[0]')['sha256'], `the still of frame ${frames[i]}`);
  });
}
export const still = (bin: string, folder: string, film: JsonObject, look: JsonObject, frame = 0): Picture => stills(bin, folder, film, look, [frame])[0]!;
export function played(bin: string, folder: string, film: JsonObject, look: JsonObject, count: number): Picture[] {
  const [reply] = show(bin, folder, film, look, [{ call: 'frames', doc: DOC, count, step: `${1 / FPS}s`, pixels: true }]);
  return arr(reply!['frames'], `the played frames: ${shown(reply)}`).map((f, k) => {
    expect(obj(f, 'a frame')['t'], `played frame ${k} is at ${k}/${FPS} s`).toBe(frameTime(k));
    return stored(folder, (f as JsonObject)['pixel_hash'], `played frame ${k}`);
  });
}
export function exported(bin: string, folder: string, film: JsonObject, look: JsonObject): Picture[] {
  const out = join(folder, 'export');
  const [reply] = show(bin, folder, film, look, [{ call: 'export', doc: DOC, out, range: 'whole', video: { codec: 'png_seq' } }]);
  expect(reply!['outcome'], `the film is exported: ${shown(reply)}`).toBe('exported');
  return readdirSync(out).filter((f) => f.endsWith('.png')).sort().map((f) => pictureAt(join(out, f), `exported ${f}`));
}
export function live(bin: string, folder: string, film: JsonObject, look: JsonObject, frames: readonly number[]): Picture[] {
  const [reply] = run(bin, { out: folder, calls: [{ call: 'film2d', doc: film, look, fps: FPS, frames: Math.max(...frames) + 1, capture: [...frames] }] });
  expect(reply!['code'], `the live path draws the film: ${shown(reply)}`).toBeUndefined();
  const rows = arr(reply!['frames'], 'the live path\'s frames').map((f) => obj(f, 'a frame'));
  return frames.map((k) => pictureAt(join(folder, `${String(rows.find((r) => r['frame'] === k)?.['final'])}.png`), `live frame ${k}`));
}
export function layoutRow(bin: string, folder: string, film: JsonObject, look: JsonObject): JsonObject {
  const [verdict] = show(bin, folder, film, look, [{ call: 'verdict', claim: CLAIM }]);
  const row = arr(verdict!['requirements'], `the verdict's requirements: ${shown(verdict)}`).find((r) => isObject(r) && r['id'] === REQUIREMENT);
  return obj(row, 'film.layout\'s row');
}
export function crossingProblems(row: JsonObject, expected: readonly { text: string; stroke: string }[]): string[] {
  const issues = arr(row['issues'] ?? [], 'issues').filter(isObject).filter((i) => i['severity'] === 'error');
  const found = issues.map((i) => `${String(i['code'])} ${String(i['text']).split('#')[0]} by ${String(i['stroke']).split('#')[0]}`).sort();
  const wanted = expected.map((e) => `layout.crossing ${e.text} by ${e.stroke}`).sort();
  const out: string[] = [];
  if (JSON.stringify(found) !== JSON.stringify(wanted)) out.push(`film.layout reports [${found.join(', ')}], not [${wanted.join(', ')}]`);
  const result = expected.length > 0 ? 'FAIL' : 'PASS';
  if (row['result'] !== result) out.push(`film.layout is ${shown(row['result'])}, not ${result}`);
  return out;
}

type Cover = 'in' | 'out' | 'edge';
interface Part { name: string; role: string; opacity: number; cover: (px: Box) => Cover }
const band = (from: number, to: number, a: number, b: number): Cover => (a >= from && b <= to ? 'in' : b <= from || a >= to ? 'out' : 'edge');
function anyBand(first: number, pitch: number, width: number, until: number, a: number, b: number): Cover {
  for (let at = first; at < until; at += pitch) { const c = band(at, Math.min(at + width, until), a, b); if (c !== 'out') return c; }
  return 'out';
}
function disc(cx: number, cy: number, r: number, [x0, y0, x1, y1]: Box): Cover {
  const slack = x1 - x0;
  const far = Math.hypot(Math.max(Math.abs(x0 - cx), Math.abs(x1 - cx)), Math.max(Math.abs(y0 - cy), Math.abs(y1 - cy)));
  const near = Math.hypot(Math.max(x0 - cx, cx - x1, 0), Math.max(y0 - cy, cy - y1, 0));
  return far <= r - slack ? 'in' : near >= r + slack ? 'out' : 'edge';
}
export function gridParts(pitch: number, line: { width: number; role: string; opacity: number }): Part[] {
  const from = (a: number, b: number, until: number): Cover => (a < line.width ? 'edge' : anyBand(pitch, pitch, line.width, until, a, b));
  return [
    { name: 'the grid across', role: line.role, opacity: line.opacity, cover: ([, y0, , y1]) => from(y0, y1, SIZE[1]) },
    { name: 'the grid down', role: line.role, opacity: line.opacity, cover: ([x0, , x1]) => from(x0, x1, SIZE[0]) },
  ];
}
export function partsOf(paper: Paper): Part[] {
  const h = SIZE[1];
  const parts: Part[] = [];
  const { rules, margin, spine, grid } = paper;
  if (rules) parts.push({ name: 'the rules', role: rules.role, opacity: rules.opacity, cover: ([, y0, , y1]) => anyBand(rules.first, rules.pitch, rules.width, h, y0, y1) });
  if (grid) parts.push(...gridParts(grid, rules ?? { width: 1, role: 'rule', opacity: 1 }));
  if (margin) parts.push({ name: 'the margin', role: margin.role, opacity: margin.opacity, cover: ([x0, , x1]) => band(margin.x, margin.x + margin.width, x0, x1) });
  if (spine) {
    for (let cy = spine.pitch / 2; cy < h; cy += spine.pitch) {
      parts.push({ name: 'the spine\'s holes', role: 'ink', opacity: 1, cover: (px) => disc(spine.x, cy, spine.hole / 2, px) });
      parts.push({ name: 'the spine\'s wires', role: 'ink', opacity: 1, cover: ([x0, y0, x1, y1]) => {
        const down = band(cy - spine.wire / 2, cy + spine.wire / 2, y0, y1);
        const across = band(0, spine.x, x0, x1);
        return down === 'out' || across === 'out' ? 'out' : down === 'in' && across === 'in' ? 'in' : 'edge';
      } });
    }
  }
  return parts;
}
const covers = (box: Box, px: Box): Cover => {
  const across = band(box[0], box[0] + box[2], px[0], px[2]); const down = band(box[1], box[1] + box[3], px[1], px[3]);
  return across === 'out' || down === 'out' ? 'out' : across === 'in' && down === 'in' ? 'in' : 'edge';
};
const mix = (under: Color, over: Color, a: number): Color => under.map((c, i) => c + (over[i]! - c) * a) as Color;
const pixel = (p: Picture, x: number, y: number): Color => { const o = (y * p.width + x) * 4; return [p.rgba[o]!, p.rgba[o + 1]!, p.rgba[o + 2]!]; };
const apart = (a: Color, b: Color): number => Math.max(...a.map((c, i) => Math.abs(c - b[i]!)));
const COLOR_SLACK = 8;
const MOVED_SLACK = 8;
const EDGE_SLACK = 40;

export interface Page { parts: Part[]; cards?: readonly Box[]; unread?: readonly Box[]; camera?: Camera }
export function pageProblems(picture: Picture, page: Page): string[] {
  const [w, h] = SIZE;
  const camera = page.camera ?? { target: [w / 2, h / 2], width: w };
  const unit = camera.width / w;
  const ground = colorOf('ground');
  const seen = new Map<string, { read: number; wrong: number; first: string }>();
  const read = (name: string, x: number, y: number, expected: Color): void => {
    const s = seen.get(name) ?? { read: 0, wrong: 0, first: '' };
    s.read++;
    const got = pixel(picture, x, y);
    if (apart(got, expected) > COLOR_SLACK) { if (s.wrong++ === 0) s.first = `at (${x}, ${y}) it is rgb(${got.join(', ')}), not rgb(${expected.map(Math.round).join(', ')})`; }
    seen.set(name, s);
  };
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const u = camera.target[0] + (x - w / 2) * unit; const v = camera.target[1] + (y - h / 2) * unit;
      const world: Box = [u, v, u + unit, v + unit];
      if ((page.unread ?? []).some((b) => covers(b, world) !== 'out')) continue;
      const over = (page.cards ?? []).map((b) => covers(b, world));
      if (over.includes('edge')) continue;
      if (over.includes('in')) { read('the card over the paper', x, y, colorOf('accent')); continue; }
      const left = Math.floor(u / w) * w; const top = Math.floor(v / h) * h;
      const local: Box = [u - left, v - top, u - left + unit, v - top + unit];
      const hit = page.parts.map((p) => ({ p, c: p.cover(local) })).filter((e) => e.c !== 'out');
      if (hit.some((e) => e.c === 'edge')) continue;
      if (hit.length === 0) { read('the bare paper', x, y, ground); continue; }
      if (hit.some((e) => e.p.role !== hit[0]!.p.role || e.p.opacity !== 1) && hit.length > 1) continue;
      read(hit[0]!.p.name, x, y, mix(ground, colorOf(hit[0]!.p.role), hit[0]!.p.opacity));
    }
  }
  const out = [...new Set(page.parts.map((p) => p.name))].filter((n) => !seen.has(n)).map((n) => `${n}: no pixel of this view reads it`);
  for (const [name, s] of seen) if (s.wrong > 0) out.push(`${name}: ${s.wrong} of ${s.read} pixels are wrong; ${s.first}`);
  return out;
}

export function painted(picture: Picture, box: Box, color: Color): Picture {
  const rgba = Uint8Array.from(picture.rgba);
  for (let y = box[1]; y < box[1] + box[3]; y++) for (let x = box[0]; x < box[0] + box[2]; x++) rgba.set(color, (y * picture.width + x) * 4);
  return { ...picture, rgba };
}
export function sameProblems(a: Picture, b: Picture, what: string, box: Box = [0, 0, ...SIZE]): string[] {
  let differ = 0; let worst = 0;
  for (let y = box[1]; y < box[1] + box[3]; y++) for (let x = box[0]; x < box[0] + box[2]; x++) { const d = apart(pixel(a, x, y), pixel(b, x, y)); if (d > 0) differ++; worst = Math.max(worst, d); }
  return differ === 0 ? [] : [`${what}: the pictures differ at ${differ} pixels, by up to ${worst}`];
}

const inkOf = (c: Color): number => {
  const ground = colorOf('ground'); const ink = colorOf('ink');
  let dot = 0; let whole = 0;
  for (let i = 0; i < 3; i++) { const d = ink[i]! - ground[i]!; dot += (c[i]! - ground[i]!) * d; whole += d * d; }
  return dot / whole;
};
export function inkMap(p: Picture, box: Box = [0, 0, ...SIZE]): Float64Array {
  const out = new Float64Array(p.width * p.height);
  for (let y = box[1]; y < box[1] + box[3]; y++) for (let x = box[0]; x < box[0] + box[2]; x++) out[y * p.width + x] = inkOf(pixel(p, x, y));
  return out;
}
export const inkedPixels = (p: Picture, box?: Box): number => inkMap(p, box).filter((c) => c > 0.5).length;
function strays(from: Float64Array, to: Float64Array, reach: number): number {
  const [w, h] = SIZE;
  let n = 0;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (from[y * w + x]! <= 0.5) continue;
      let near = false;
      for (let j = Math.max(0, y - reach); j <= Math.min(h - 1, y + reach) && !near; j++) for (let i = Math.max(0, x - reach); i <= Math.min(w - 1, x + reach) && !near; i++) near = to[j * w + i]! > 0.5;
      if (!near) n++;
    }
  }
  return n;
}
export function handProblems(drawn: Picture, exact: Picture, reach: number, box: Box = [0, 0, ...SIZE]): string[] {
  const a = inkMap(drawn, box); const b = inkMap(exact, box);
  const out: string[] = [];
  if (!b.some((c) => c > 0.5)) out.push('the exact stroke draws no ink');
  const off = strays(a, b, reach + 1);
  if (off > 0) out.push(`the hand strays: ${off} inked pixels are over ${reach} px from the exact stroke`);
  const bare = strays(b, a, reach + 1);
  if (bare > 0) out.push(`the hand leaves gaps: ${bare} pixels of the exact stroke have no ink within ${reach} px`);
  const moved = a.filter((c, i) => c > 0.75 && b[i]! < 0.25).length;
  if (moved < 20) out.push(`the hand never moves: ${moved} inked pixels are off the exact stroke`);
  return out;
}
export function movedProblems(earlier: Picture, later: Picture, box: Box): string[] {
  const a = inkMap(earlier, box); const b = inkMap(later, box);
  const out: string[] = [];
  if (!a.some((c) => c > 0.75)) out.push('the earlier drawing has no ink there');
  const moved = a.filter((c, i) => (c > 0.75 && b[i]! < 0.25) || (c < 0.25 && b[i]! > 0.75)).length;
  if (moved > MOVED_SLACK) out.push(`the part already drawn moved: ${moved} pixels gained or lost their ink`);
  return out;
}
export function cycleProblems(drawings: readonly Picture[], cycle: number, box: Box): string[] {
  const out: string[] = [];
  for (let a = 0; a < drawings.length; a++) {
    for (let b = a + 1; b < drawings.length; b++) {
      const same = sameProblems(drawings[a]!, drawings[b]!, '', box).length === 0;
      if ((b - a) % cycle === 0 && !same) out.push(`drawing ${b} does not repeat drawing ${a}`);
      if ((b - a) % cycle !== 0 && same) out.push(`drawing ${b} is drawing ${a} again`);
    }
  }
  return out;
}
export function edgeProblems(a: Picture, b: Picture): string[] {
  const slack = 24;
  const lost = (from: Picture, to: Picture): number => {
    const [w, h] = SIZE;
    let n = 0;
    for (let y = 1; y < h - 1; y++) {
      for (let x = 1; x < w - 1; x++) {
        const c = pixel(from, x, y);
        if (apart(c, pixel(to, x, y)) <= slack) continue;
        const near = [-1, 0, 1].flatMap((j) => [-1, 0, 1].map((i) => pixel(to, x + i, y + j)));
        if ([0, 1, 2].some((k) => c[k]! < Math.min(...near.map((q) => q[k]!)) - slack || c[k]! > Math.max(...near.map((q) => q[k]!)) + slack)) n++;
      }
    }
    return n;
  };
  const n = lost(a, b) + lost(b, a);
  return n <= EDGE_SLACK ? [] : [`the pictures differ past anti-aliasing at ${n} pixels`];
}
