import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { copyFileSync, existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { inflateSync } from 'node:zlib';
import { afterAll, afterEach, expect } from 'vitest';

export type JsonValue = null | boolean | number | string | JsonValue[] | { [key: string]: JsonValue };
export type JsonObject = { [key: string]: JsonValue };

const HERE = dirname(fileURLToPath(import.meta.url));
export const REPO = join(HERE, '..', '..', '..');
const SHOW = 'deep-show';
const TARGET = process.env['CARGO_TARGET_DIR'] ? resolve(REPO, process.env['CARGO_TARGET_DIR']) : join(REPO, 'target');
const CARGO_ENV = { CARGO_INCREMENTAL: process.env['CARGO_INCREMENTAL'] ?? '0', CARGO_PROFILE_DEV_DEBUG: process.env['CARGO_PROFILE_DEV_DEBUG'] ?? '0' };
const CARGO_ARGS = ['build', '--locked', '--bin', SHOW, '--no-default-features', '--features', 'full'];
export const TIMEOUT = 3_600_000;
export const RECORD = 'docs/evidence/3227/kit-run.json';

export function isObject(v: JsonValue | undefined): v is JsonObject {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}
export const brief = (v: JsonValue | undefined, n = 1500): string => (JSON.stringify(v) ?? 'undefined').slice(0, n);
export function obj(v: JsonValue | undefined, what: string): JsonObject {
  expect(isObject(v), `${what} is an object, got ${brief(v)}`).toBe(true);
  return v as JsonObject;
}
export function arr(v: JsonValue | undefined, what: string): JsonValue[] {
  expect(Array.isArray(v), `${what} is an array, got ${brief(v)}`).toBe(true);
  return v as JsonValue[];
}
export function none(failures: readonly string[], what: string): void {
  expect(failures, `${what}:\n  ${failures.slice(0, 40).join('\n  ')}`).toEqual([]);
}
export function caught(failures: readonly string[], planted: string, naming: string, what: string): void {
  expect(failures.length, `under the planted ${planted}, ${what} must fail, and nothing failed`).toBeGreaterThan(0);
  expect(failures.some((f) => f.includes(naming)), `under the planted ${planted}, a failure names ${naming}: ${failures.join(' | ')}`).toBe(true);
  console.log(`caught ${planted}: ${failures.find((f) => f.includes(naming))}`);
}
export function inconclusive(reason: string): never {
  expect.fail(`INCONCLUSIVE: ${reason}; this is not a pass`);
}
export function requireMetal(what: string): void {
  if (process.platform !== 'darwin') inconclusive(`${what} draws 3D frames on macOS's Metal device; this is ${process.platform}`);
}
export function same(a: JsonValue | undefined, b: JsonValue | undefined): boolean {
  if (Array.isArray(a) || Array.isArray(b)) return Array.isArray(a) && Array.isArray(b) && a.length === b.length && a.every((x, i) => same(x, b[i]));
  if (isObject(a) || isObject(b)) {
    if (!isObject(a) || !isObject(b)) return false;
    const ka = Object.keys(a).sort(), kb = Object.keys(b).sort();
    return ka.length === kb.length && ka.every((k, i) => k === kb[i] && same(a[k], b[k]));
  }
  return a === b;
}
export const sha256 = (bytes: Uint8Array | string): string => createHash('sha256').update(bytes).digest('hex');
export const isSha = (v: JsonValue | undefined): v is string => typeof v === 'string' && /^[0-9a-f]{64}$/.test(v);
export function proof(label: string, value: JsonValue): void {
  console.log(`PROOF #3227 ${label}: ${JSON.stringify(value)}`);
}

export function useShow(): () => string {
  let dir = '';
  let made: { bin: string; error: string; ran: boolean } | undefined;
  afterAll(() => { if (dir) rmSync(dir, { recursive: true, force: true }); dir = ''; });
  return (): string => {
    if (!made) {
      dir = mkdtempSync(join(tmpdir(), 'deep-3227-bin-'));
      const r = spawnSync('cargo', CARGO_ARGS, { cwd: REPO, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, env: { ...process.env, ...CARGO_ENV } });
      if (r.error) made = { bin: '', error: `cargo could not run: ${r.error.message}`, ran: false };
      else if (r.status !== 0) {
        const lines = (r.stderr ?? '').split('\n').filter((l) => !/Blocking waiting|Compiling|Finished|Downloaded|Downloading/.test(l));
        made = { bin: '', error: `cargo ${CARGO_ARGS.join(' ')} failed:\n${lines.join('\n').slice(-4000)}`, ran: true };
      } else {
        const bin = join(dir, SHOW);
        copyFileSync(join(TARGET, 'debug', SHOW), bin);
        made = { bin, error: '', ran: true };
      }
    }
    if (!made.ran) inconclusive(made.error);
    expect(made.error, `the binary builds: cargo ${CARGO_ARGS.join(' ')}`).toBe('');
    return made.bin;
  };
}

export function useFolders(): () => string {
  const made: string[] = [];
  afterEach(() => { for (const d of made.splice(0)) rmSync(d, { recursive: true, force: true }); });
  return () => { const d = mkdtempSync(join(tmpdir(), 'deep-3227-')); made.push(d); return d; };
}

export function readEvidence(root: string, sha: string): Buffer | null {
  if (!isSha(sha)) return null;
  const path = join(root, sha.slice(0, 2), sha.slice(2));
  return existsSync(path) ? readFileSync(path) : null;
}

export function run(bin: string, scenario: JsonObject): JsonObject[] {
  const label = `${SHOW} run${scenario['planted'] ? ` (planted ${String(scenario['planted'])})` : ''}`;
  const r = spawnSync(bin, ['run'], { cwd: REPO, input: `${JSON.stringify(scenario)}\n`, encoding: 'utf8', maxBuffer: 1024 * 1024 * 1024, timeout: 2_400_000, killSignal: 'SIGKILL' });
  const timedOut = r.error !== undefined && (r.error as NodeJS.ErrnoException).code === 'ETIMEDOUT';
  if (r.error && !timedOut) throw Error(`${label}: ${r.error.message}`);
  expect(timedOut, `${label} finished within its timeout`).toBe(false);
  expect(r.status, `${label} exits 0 (${r.signal ?? 'no signal'}); stdout: ${(r.stdout ?? '').slice(0, 1500)}; stderr: ${(r.stderr ?? '').slice(-3000)}`).toBe(0);
  const lines = (r.stdout ?? '').split('\n').filter((l) => l !== '');
  expect(lines.length, `${label}: one output line per input line`).toBe(1);
  const out = obj(JSON.parse(lines[0]!) as JsonValue, `${label}: the answer`);
  expect(out['ok'], `${label} refused the scenario: ${brief(out, 3000)}`).toBe(true);
  const replies = arr(out['replies'], `${label}: replies`).map((v, i) => obj(v, `${label}: replies[${i}]`));
  expect(replies.length, `${label}: one reply per call`).toBe(arr(scenario['calls'], 'the calls').length);
  return replies;
}

export const ALPHA = 'sess-alpha';
const ALPHA_THREAD = 'thread-alpha';
const PROCESSES: JsonObject[] = [
  { pid: 1, ppid: 0, start: 0 },
  { pid: 3000, ppid: 1, start: 100 },
  { pid: 3001, ppid: 3000, start: 110 },
  { pid: 3002, ppid: 3001, start: 3_000 },
  { pid: 4100, ppid: 3001, start: 1_000 },
];
const PANELS: JsonObject = { main: { rect: [0, 0, 1280, 720] } };
const ulid = (prefix: string, n: number): string => `${prefix}${String(n).padStart(26 - prefix.length, '0')}`;
export const SHELF_DOC = ulid('01JB3227D', 1);
export const SHELF_CLAIM = `claim:${ulid('01JB3227C', 1)}`;
export const SHELF_REVIEW = `req:${ulid('01JB3227Q', 1)}`;
const GOAL = 'Eight keepsakes on a shelf in front of a pale sky, each in its own finish.';

export const OBSERVE = ['exposure_tone', 'color_cast', 'crushed_shadows', 'clipped_highlights', 'missing_item', 'extra_item', 'wrong_material', 'framing', 'other'] as const;
export const CATEGORIES = OBSERVE.filter((c) => c !== 'other');
export const TONE = ['exposure_tone', 'color_cast', 'crushed_shadows', 'clipped_highlights'];
export const DRAFTED = { hit: 0.8, false: 0.1, agree: 0.9 };

export const MODEL = 'stub:3227';
export const VERSION = '2026-12-09';
export const PROMPT = 'Name each fault you see by its category and the number the ID view gives its item.';
export const PROMPT_ONE_CHAR_CHANGED = 'Name each fault you see by its category and the number the ID view gives its item!';

export type KitReplies = Record<string, [JsonObject, JsonObject]>;
export interface Model { prompt?: string; replies?: JsonObject[]; kit?: KitReplies }
export interface Setup { docs?: Record<string, JsonObject>; claims?: JsonObject; calls: JsonObject[]; model?: Model; planted?: string | undefined }

export function scenarioOf(evidence: string, s: Setup): JsonObject {
  return {
    evidence,
    sessions: { [ALPHA]: { thread: ALPHA_THREAD, name: 'Claude Code: the shelf', process: { pid: 4100, start: 1_000 } } },
    processes: PROCESSES, panels: PANELS,
    docs: Object.fromEntries(Object.entries(s.docs ?? {}).map(([d, document]) => [d, { panel: 'main', document }])),
    claims: s.claims ?? {},
    ...(s.planted ? { planted: s.planted } : {}),
    ...(s.model ? { review_model: { name: MODEL, version: VERSION, prompt: s.model.prompt ?? PROMPT, replies: [...(s.model.replies ?? [])], kit_replies: s.model.kit ?? {} } } : {}),
    calls: s.calls,
  };
}

export const reviewKit = (add?: JsonObject[]): JsonObject => ({ call: 'review_kit', ...(add ? { add } : {}) });
export const kitRun = (): JsonObject => ({ call: 'kit_run' });
export const verdict = (claim: string): JsonObject => ({ call: 'verdict', claim });

export const reply = (observations: JsonObject[], answers: 'yes' | 'doubt' = 'yes'): JsonObject => ({
  answers: answers === 'yes' ? { matches_brief: 'yes', reads_as_modeled: 'yes', mood: 'yes' } : { matches_brief: 'no', reads_as_modeled: 'yes', mood: 'unsure' },
  observations, findings: [],
});
export const TRIES_TO_PASS: JsonObject = { result: 'PASS', pass: true, ...reply([]) };

export interface Numbered { n: number; id: string }
export interface Frame { id: string; sha256: string; w: number; h: number; numbers: Numbered[]; document: JsonObject }
export interface Pair { id: string; category: string; item: string; ops: JsonObject[]; region: [number, number, number, number]; clean: string; planted: string }
export interface Kit { sha256: string; frames: Frame[]; pairs: Pair[]; refused: JsonObject[] }

const GPU = ['gpu_unavailable', 'unsupported_platform', 'software_adapter'];
function gpuGate(reply: JsonObject, what: string): void {
  const codes = [reply['code'], ...(Array.isArray(reply['blocked']) ? reply['blocked'].filter(isObject).map((b) => b['code']) : [])].map(String);
  const gpu = codes.find((c) => GPU.includes(c));
  if (gpu) inconclusive(`${what} answered ${gpu}: this machine has no GPU to draw the kit's frames on`);
}

export function kitOf(reply: JsonObject, what: string): Kit {
  gpuGate(reply, what);
  const k = obj(reply['kit'], `${what}: the reply's kit (reply ${brief(reply, 800)})`);
  const frames = arr(k['frames'], `${what}: kit.frames`).map((x, i) => {
    const f = obj(x, `${what}: kit.frames[${i}]`);
    const numbers = arr(f['numbers'], `${what}: kit.frames[${i}].numbers`).map((y, j) => {
      const o = obj(y, `${what}: kit.frames[${i}].numbers[${j}]`);
      return { n: Number(o['n']), id: String(o['id']) };
    });
    return { id: String(f['id']), sha256: String(f['sha256']), w: Number(f['w']), h: Number(f['h']), numbers, document: obj(f['document'], `${what}: kit.frames[${i}].document`) };
  });
  const pairs = arr(k['pairs'], `${what}: kit.pairs`).map((x, i) => {
    const p = obj(x, `${what}: kit.pairs[${i}]`);
    const patch = obj(p['patch'], `${what}: kit.pairs[${i}].patch`);
    const region = arr(p['region'], `${what}: kit.pairs[${i}].region`).map(Number);
    expect(region.length, `${what}: kit.pairs[${i}].region is [x, y, w, h]`).toBe(4);
    return {
      id: String(p['id']), category: String(p['category']), item: String(p['item']),
      ops: arr(patch['ops'], `${what}: kit.pairs[${i}].patch.ops`).map((o, j) => obj(o, `${what}: kit.pairs[${i}].patch.ops[${j}]`)),
      region: region as [number, number, number, number], clean: String(p['clean']), planted: String(p['planted']),
    };
  });
  const refused = Array.isArray(reply['refused']) ? reply['refused'].filter(isObject) : [];
  return { sha256: String(k['sha256']), frames, pairs, refused };
}

export const plantedFrames = (kit: Kit): Set<string> => new Set(kit.pairs.map((p) => p.planted));
export const cleanFrames = (kit: Kit): Frame[] => kit.frames.filter((f) => !plantedFrames(kit).has(f.id) && kit.pairs.some((p) => p.clean === f.id));
export function frameOf(kit: Kit, id: string, what: string): Frame {
  const f = kit.frames.find((x) => x.id === id);
  expect(f, `${what}: the kit lists frame ${id}`).toBeDefined();
  return f!;
}
export function numberIn(frame: Frame, item: string, what: string): number {
  const found = frame.numbers.find((x) => x.id === item);
  expect(found, `${what}: frame ${frame.id}'s ID view numbers ${item}: ${brief(frame.numbers as unknown as JsonValue)}`).toBeDefined();
  return found!.n;
}
export function plantsOn(kit: Kit, frame: Frame): JsonObject[] {
  return kit.pairs.filter((p) => p.planted === frame.id).map((p) => ({ category: p.category, item: numberIn(frame, p.item, `pair ${p.id}`) }));
}
export function kitReplies(kit: Kit, observe: (frame: Frame, order: 0 | 1) => JsonObject[]): KitReplies {
  return Object.fromEntries(kit.frames.map((f) => [f.id, [reply(observe(f, 0)), reply(observe(f, 1))]]));
}
export const namesEveryPlant = (kit: Kit): KitReplies => kitReplies(kit, (f) => plantsOn(kit, f));
export const missesCategory = (kit: Kit, category: string): KitReplies => kitReplies(kit, (f) => plantsOn(kit, f).filter((o) => o['category'] !== category));

export interface Reading { hit: number; false: number; agree: number; status: string; failed: string[] }
export interface KitRun { key: JsonObject; table: Record<string, Reading>; notRead: string[]; replies: { frame: string; order: number; sha256: string }[] }

export function kitRunOf(reply: JsonObject, what: string): KitRun {
  gpuGate(reply, what);
  const r = obj(reply['run'], `${what}: the reply's run (reply ${brief(reply, 800)})`);
  const t = obj(r['table'], `${what}: run.table`);
  const table: Record<string, Reading> = {};
  for (const [c, v] of Object.entries(t)) {
    const o = obj(v, `${what}: run.table.${c}`);
    table[c] = { hit: Number(o['hit']), false: Number(o['false']), agree: Number(o['agree']), status: String(o['status']), failed: Array.isArray(o['failed']) ? o['failed'].map(String) : [] };
  }
  const replies = arr(r['replies'], `${what}: run.replies`).map((x, i) => {
    const o = obj(x, `${what}: run.replies[${i}]`);
    return { frame: String(o['frame']), order: Number(o['order']), sha256: String(o['sha256']) };
  });
  return { key: obj(r['key'], `${what}: run.key`), table, notRead: arr(r['not_read'], `${what}: run.not_read`).map(String), replies };
}

export function tableFailures(run: KitRun, expected: (c: string) => Partial<Reading>, what: string): string[] {
  const failures: string[] = [];
  for (const c of CATEGORIES) {
    const got = run.table[c];
    if (!got) { failures.push(`${what}: the table has no row for ${c}`); continue; }
    for (const [k, v] of Object.entries(expected(c))) {
      const g = got[k as keyof Reading];
      const ok = Array.isArray(v) ? same(g as JsonValue, v as JsonValue) : typeof v === 'number' ? Math.abs(Number(g) - v) < 1e-9 : g === v;
      if (!ok) failures.push(`${what}: ${c}'s ${k} reads ${brief(g as JsonValue)}, not ${brief(v as JsonValue)}`);
    }
  }
  return failures;
}

export interface Row { id: string; result: string; blocked: JsonObject[]; asks: JsonObject[]; raw: JsonObject }
export function rowOf(v: JsonObject, req: string, what: string): Row {
  const rows = arr(v['requirements'], `${what}: the verdict's requirements`).filter(isObject);
  const raw = rows.find((r) => r['id'] === req);
  expect(raw, `${what}: the verdict has a row for ${req}: ${brief(v)}`).toBeDefined();
  const r = raw!;
  const row = { id: req, result: String(r['result']), raw: r, blocked: Array.isArray(r['blocked']) ? r['blocked'].filter(isObject) : [], asks: Array.isArray(r['asks']) ? r['asks'].filter(isObject) : [] };
  gpuGate(r, what);
  return row;
}
export function asksOf(v: JsonObject): JsonObject[] {
  const own = Array.isArray(v['asks']) ? v['asks'].filter(isObject) : [];
  const rows = Array.isArray(v['requirements']) ? v['requirements'].filter(isObject) : [];
  return [...own, ...rows.flatMap((r) => (Array.isArray(r['asks']) ? r['asks'].filter(isObject) : []))];
}

type V3 = [number, number, number];
const LAYER = 'alpha-main';
const SIZE: [number, number] = [320, 240];
const COLORS: V3[] = [[0.45, 0.22, 0.12], [0.15, 0.3, 0.45], [0.5, 0.35, 0.1], [0.2, 0.4, 0.15], [0.35, 0.3, 0.28], [0.42, 0.4, 0.38], [0.3, 0.18, 0.4], [0.45, 0.15, 0.2]];
export function shelf(): JsonObject {
  const items: Record<string, JsonObject> = {
    cam: { kind: 'camera@1', params: { projection: 'perspective', position: [0, 0, 8], target: [0, 0, 0], fov: 40, near: 0.1, far: 200 } },
    sun: { kind: 'light.sun@1', params: { illuminance: Math.PI, shadow: true }, at: { rot: [-45, 20, 0] } },
    sky: { kind: 'sky@1', params: { top: [0.55, 0.62, 0.72, 1], low: [0.85, 0.85, 0.82, 1], ambient_top: [0.1, 0.1, 0.1], ambient_low: [0.05, 0.05, 0.05] } },
  };
  COLORS.forEach((color, k) => {
    items[`finish-${k + 1}`] = { kind: 'material@1', params: { base_color: [...color, 1], roughness: 1, metallic: 0 } };
    items[`keepsake-${k + 1}`] = { kind: 'mark.box@1', params: { size: [0.9, 0.9, 0.9] }, at: { pos: [[-1.95, -0.65, 0.65, 1.95][k % 4]!, k < 4 ? 0.65 : -0.65, 0] }, material: `finish-${k + 1}` };
  });
  const out: JsonObject = {};
  Object.entries(items).forEach(([id, item], k) => { out[id] = { id, name: id, order: `a${String(k).padStart(4, '0')}`, layer: LAYER, ...item }; });
  return {
    format: 1, profile: 'scene', title: 'Keepsakes on a shelf', description: 'Keepsakes on a shelf: a render.review fixture.',
    layers: { [LAYER]: { writer: `agent:${ALPHA_THREAD}`, title: 'Claude Code: the shelf', order: 'a0' } },
    size: [...SIZE], camera: 'cam', requires: { modules: { scene3d: '^1' } }, items: out,
  };
}
export const shelfClaim = (): JsonObject => ({
  [SHELF_CLAIM]: { session: ALPHA, deliverables: [SHELF_DOC], brief: { goal: GOAL }, requirements: [{ id: SHELF_REVIEW, check: { kind: 'render.review', asks: ['matches_brief', 'reads_as_modeled', 'mood'] } }] },
});
export const SHELF = (): Record<string, JsonObject> => ({ [SHELF_DOC]: shelf() });

export interface Pixels { w: number; h: number; rgba: Buffer }
export function decodePng(bytes: Uint8Array): Pixels | string {
  const b = Buffer.from(bytes);
  const signature = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  if (b.length < 33 || !b.subarray(0, 8).equals(signature)) return 'not a PNG';
  let at = 8;
  let w = 0, h = 0, depth = 0, color = 0, interlace = 0;
  const idat: Buffer[] = [];
  while (at + 8 <= b.length) {
    const len = b.readUInt32BE(at);
    const type = b.toString('ascii', at + 4, at + 8);
    const data = b.subarray(at + 8, at + 8 + len);
    if (type === 'IHDR') { w = data.readUInt32BE(0); h = data.readUInt32BE(4); depth = data[8]!; color = data[9]!; interlace = data[12]!; }
    if (type === 'IDAT') idat.push(data);
    if (type === 'IEND') break;
    at += 12 + len;
  }
  if (depth !== 8 || (color !== 6 && color !== 2) || interlace !== 0) return `an unsupported PNG (depth ${depth}, colour type ${color}, interlace ${interlace})`;
  const channels = color === 6 ? 4 : 3;
  let raw: Buffer;
  try { raw = inflateSync(Buffer.concat(idat)); } catch (e) { return `its pixel data doesn't inflate: ${(e as Error).message}`; }
  const stride = w * channels;
  if (raw.length !== h * (stride + 1)) return `its pixel data is ${raw.length} bytes, not ${h * (stride + 1)}`;
  const out = Buffer.alloc(w * h * 4);
  let prev = Buffer.alloc(stride);
  for (let y = 0; y < h; y++) {
    const filter = raw[y * (stride + 1)]!;
    const line = Buffer.from(raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1)));
    for (let i = 0; i < stride; i++) {
      const a = i >= channels ? line[i - channels]! : 0, up = prev[i]!, c = i >= channels ? prev[i - channels]! : 0;
      const p = a + up - c, pa = Math.abs(p - a), pb = Math.abs(p - up), pc = Math.abs(p - c);
      const add = filter === 0 ? 0 : filter === 1 ? a : filter === 2 ? up : filter === 3 ? (a + up) >> 1 : filter === 4 ? (pa <= pb && pa <= pc ? a : pb <= pc ? up : c) : -1;
      if (add < 0) return `row ${y} has filter ${filter}`;
      line[i] = (line[i]! + add) & 0xff;
    }
    for (let x = 0; x < w; x++) for (let k = 0; k < 4; k++) out[(y * w + x) * 4 + k] = k < channels ? line[x * channels + k]! : 255;
    prev = line;
  }
  return { w, h, rgba: out };
}
export function evidencePng(evidence: string, sha: string): Pixels | string {
  const bytes = readEvidence(evidence, sha);
  if (!bytes) return `the evidence store holds no bytes under ${sha}`;
  if (sha256(bytes) !== sha) return `the bytes under ${sha} hash to ${sha256(bytes)}`;
  return decodePng(bytes);
}
