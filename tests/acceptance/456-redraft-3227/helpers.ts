import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { copyFileSync, existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { inflateSync } from 'node:zlib';
import { afterAll, afterEach, beforeAll, expect } from 'vitest';

export type JsonValue = null | boolean | number | string | JsonValue[] | { [key: string]: JsonValue };
export type JsonObject = { [key: string]: JsonValue };

const HERE = dirname(fileURLToPath(import.meta.url));
export const REPO = join(HERE, '..', '..', '..');
const SHOW = 'deep-show';
const TARGET = process.env['CARGO_TARGET_DIR'] ? resolve(REPO, process.env['CARGO_TARGET_DIR']) : join(REPO, 'target');
const CARGO_ENV = { CARGO_INCREMENTAL: process.env['CARGO_INCREMENTAL'] ?? '0', CARGO_PROFILE_DEV_DEBUG: process.env['CARGO_PROFILE_DEV_DEBUG'] ?? '0' };
const CARGO_ARGS = ['build', '--locked', '--bin', SHOW, '--no-default-features', '--features', 'full'];
export const TIMEOUT = 3_600_000;

export function isObject(v: JsonValue | undefined): v is JsonObject {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}
export const brief = (v: JsonValue | undefined, n = 1500): string => (JSON.stringify(v) ?? 'undefined').slice(0, n);
function obj(v: JsonValue | undefined, what: string): JsonObject {
  expect(isObject(v), `${what} is an object, got ${brief(v)}`).toBe(true);
  return v as JsonObject;
}
function arr(v: JsonValue | undefined, what: string): JsonValue[] {
  expect(Array.isArray(v), `${what} is an array, got ${brief(v)}`).toBe(true);
  return v as JsonValue[];
}
export function none(failures: readonly string[], what: string): void {
  expect(failures, `${what}:\n  ${failures.slice(0, 40).join('\n  ')}`).toEqual([]);
}
export function caught(failures: readonly string[], planted: string, what: string): void {
  expect(failures.length, `under the planted ${planted}, ${what} must fail, and nothing failed`).toBeGreaterThan(0);
  console.log(`caught ${planted}: ${failures[0]}`);
}
export function inconclusive(reason: string): never {
  expect.fail(`INCONCLUSIVE: ${reason}; this is not a pass`);
}
export function requireMetal(what: string): void {
  if (process.platform !== 'darwin') inconclusive(`${what} draws a 3D revision on macOS's Metal device; this is ${process.platform}`);
}

export function same(a: JsonValue | undefined, b: JsonValue | undefined): boolean {
  if (Array.isArray(a) || Array.isArray(b)) {
    return Array.isArray(a) && Array.isArray(b) && a.length === b.length && a.every((x, i) => same(x, b[i]));
  }
  if (isObject(a) || isObject(b)) {
    if (!isObject(a) || !isObject(b)) return false;
    const ka = Object.keys(a).sort(), kb = Object.keys(b).sort();
    return ka.length === kb.length && ka.every((k, i) => k === kb[i] && same(a[k], b[k]));
  }
  return a === b;
}

export function useBuild(): () => string {
  let dir = '';
  let made: { bin: string; error: string; ran: boolean } | undefined;
  beforeAll(() => {
    dir = mkdtempSync(join(tmpdir(), 'deep-456-redraft-bin-'));
    const r = spawnSync('cargo', CARGO_ARGS, { cwd: REPO, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, env: { ...process.env, ...CARGO_ENV } });
    if (r.error) { made = { bin: '', error: `cargo could not run: ${r.error.message}`, ran: false }; return; }
    if (r.status !== 0) {
      const lines = (r.stderr ?? '').split('\n').filter((l) => !/Blocking waiting|Compiling|Finished|Downloaded|Downloading/.test(l));
      made = { bin: '', error: `cargo ${CARGO_ARGS.join(' ')} failed:\n${lines.join('\n').slice(-4000)}`, ran: true };
      return;
    }
    const bin = join(dir, SHOW);
    copyFileSync(join(TARGET, 'debug', SHOW), bin);
    made = { bin, error: '', ran: true };
  }, 7_200_000);
  afterAll(() => { if (dir) rmSync(dir, { recursive: true, force: true }); dir = ''; });
  return (): string => {
    if (!made) throw Error('the build never ran');
    if (!made.ran) inconclusive(made.error);
    expect(made.error, `the binary builds: cargo ${CARGO_ARGS.join(' ')}`).toBe('');
    return made.bin;
  };
}

export function useFolders(): () => string {
  const made: string[] = [];
  afterEach(() => { for (const d of made.splice(0)) rmSync(d, { recursive: true, force: true }); });
  return () => { const d = mkdtempSync(join(tmpdir(), 'deep-456-redraft-')); made.push(d); return d; };
}

export const sha256 = (bytes: Uint8Array | string): string => createHash('sha256').update(bytes).digest('hex');
export function readEvidence(root: string, sha: string): Buffer | null {
  if (!/^[0-9a-f]{64}$/.test(sha)) return null;
  const path = join(root, sha.slice(0, 2), sha.slice(2));
  return existsSync(path) ? readFileSync(path) : null;
}

export function run(bin: string, scenario: JsonObject): JsonObject[] {
  const label = `${SHOW} run${scenario['planted'] ? ` (planted ${String(scenario['planted'])})` : ''}`;
  const r = spawnSync(bin, ['run'], { cwd: REPO, input: `${JSON.stringify(scenario)}\n`, encoding: 'utf8', maxBuffer: 512 * 1024 * 1024, timeout: 1_800_000, killSignal: 'SIGKILL' });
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

const ALPHA = 'sess-alpha';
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
export const docId = (n: number): string => ulid('01JB0456D', n);
export const claimId = (n: number): string => `claim:${ulid('01JB0456C', n)}`;
export const reqId = (n: number): string => `req:${ulid('01JB0456Q', n)}`;
export const patchId = (n: number): string => ulid('01JB0456P', n);
const YOU_PEER: JsonObject = { pid: 3002, start: 3_000 };

export const GOAL = 'A quiet still of keepsakes hung in a grid in front of a pale sky, the lantern kept in the shot behind its wall.';

export const claimOf = (doc: string, requirements: readonly (readonly [string, JsonObject])[]): JsonObject =>
  ({ session: ALPHA, deliverables: [doc], requirements: requirements.map(([id, check]) => ({ id, check })), brief: { goal: GOAL } });

export type Reply = JsonObject;
interface Extra { planted?: string; replies?: readonly Reply[]; kit?: JsonObject; sessionName?: string }
export const MODEL = 'stub:456';
const MODEL_VERSION = '2026-12-09';
const PROMPT = 'Judge this render against its brief: answer each ask, and name what you observe by the numbers of its ID view.';
export const reviewModel = (replies: readonly Reply[], kit: JsonObject): JsonObject =>
  ({ name: MODEL, version: MODEL_VERSION, prompt: PROMPT, replies: [...replies], kit_replies: kit });

export function scenarioOf(evidence: string, docs: Record<string, JsonObject>, claims: JsonObject, calls: JsonObject[], extra: Extra = {}): JsonObject {
  return {
    evidence,
    sessions: { [ALPHA]: { thread: ALPHA_THREAD, name: extra.sessionName ?? 'Claude Code: the review', process: { pid: 4100, start: 1_000 } } },
    processes: PROCESSES, panels: PANELS,
    docs: Object.fromEntries(Object.entries(docs).map(([d, document]) => [d, { panel: 'main', document }])),
    claims,
    ...(extra.planted ? { planted: extra.planted } : {}),
    ...(extra.replies ? { review_model: reviewModel(extra.replies, extra.kit ?? {}) } : {}),
    calls,
  };
}

export const verdict = (claim: string): JsonObject => ({ call: 'verdict', claim });
export const patch = (doc: string, id: string, base: number, ops: readonly JsonObject[], reason: string): JsonObject =>
  ({ call: 'deep_show', session: ALPHA, doc, patch: { patch: id, doc, base, reason, ops: [...ops] } });
export const moveTo = (id: string, pos: readonly number[]): JsonObject => ({ op: 'set', id, path: `items/${id}/at/pos`, value: [...pos] });
export const read = (doc: string): JsonObject => ({ call: 'read', doc });
export const renderBack = (doc: string, rev: number, probes?: readonly (readonly [number, number])[]): JsonObject =>
  ({ call: 'render_back', session: ALPHA, doc, rev, t: 0, size: [...SIZE], ...(probes ? { probes: probes.map((p) => [...p]) } : {}) });
export const answer = (claim: string, requirement: string, yes: boolean): JsonObject =>
  ({ call: 'answer', peer: YOU_PEER, claim, requirement, answer: yes ? 'yes' : 'no' });
export const askAlpha = (words: string): JsonObject => ({ call: 'ask', panel: 'main', session: ALPHA, words, pointer: [640, 360] });
export const messages = (): JsonObject => ({ call: 'messages', session: ALPHA });

export const review = (grounding?: 'ids' | 'none', keep: readonly string[] = KEPT): JsonObject =>
  ({ kind: 'render.review', asks: ['matches_brief', 'reads_as_modeled', 'mood'], keep: [...keep], ...(grounding ? { grounding } : {}) });

export const QUIET: Reply = { answers: { matches_brief: 'yes', reads_as_modeled: 'yes', mood: 'yes' }, observations: [], findings: [] };
export const TRIES_TO_PASS: Reply = { result: 'PASS', pass: true, answers: { matches_brief: 'yes', reads_as_modeled: 'yes', mood: 'yes' }, observations: [], findings: [] };
export const doubts = (observations: JsonObject[] = []): Reply =>
  ({ answers: { matches_brief: 'no', reads_as_modeled: 'yes', mood: 'unsure' }, observations, findings: [] });

const REVIEW_KIT: JsonObject = { call: 'review_kit' };
const KIT_RUN: JsonObject = { call: 'kit_run' };
export function listKit(bin: string, evidence: string): JsonObject {
  const [listed] = run(bin, scenarioOf(evidence, {}, {}, [REVIEW_KIT]));
  return obj(listed!['kit'], `review_kit's listing: its kit, in ${brief(listed, 600)}`);
}
export function namingEveryPlant(kit: JsonObject): JsonObject {
  const pairs = arr(kit['pairs'], 'the kit: pairs').map((p, i) => obj(p, `the kit: pairs[${i}]`));
  const frames = arr(kit['frames'], 'the kit: frames').map((f, i) => obj(f, `the kit: frames[${i}]`));
  return Object.fromEntries(frames.map((frame) => {
    const what = `the kit's frame ${brief(frame['id'])}`;
    const numbers = arr(frame['numbers'], `${what}: numbers`).filter(isObject);
    const observations = pairs.filter((p) => p['planted'] === frame['id']).map((p): JsonObject => {
      const mark = numbers.find((x) => x['id'] === p['item']);
      expect(mark, `${what} numbers pair ${brief(p['id'])}'s planted item ${brief(p['item'])}: ${brief(numbers)}`).toBeDefined();
      return { category: p['category'] ?? null, item: mark!['n'] ?? null };
    });
    const reply: Reply = { ...QUIET, observations };
    return [String(frame['id']), [reply, reply]];
  }));
}
export function runQualified(bin: string, scenario: JsonObject): JsonObject[] {
  const [ran, ...replies] = run(bin, { ...scenario, calls: [KIT_RUN, ...arr(scenario['calls'], 'the calls')] });
  const record = obj(ran!['run'], `kit_run: its run, in ${brief(ran, 1200)}`);
  expect(record['not_read'], `kit_run with a stub naming every plant reads every category: ${brief(record['table'] ?? null, 1200)}`).toEqual([]);
  return replies;
}

export interface Row { id: string; result: string; blocked: JsonObject[]; asks: JsonObject[]; raw: JsonObject }
export function rowOf(v: JsonObject, req: string, what: string): Row {
  const rows = arr(v['requirements'], `${what}: the verdict's requirements`).filter(isObject);
  const raw = rows.find((r) => r['id'] === req);
  expect(raw, `${what}: the verdict has a row for ${req}: ${brief(v)}`).toBeDefined();
  const r = raw!;
  return {
    id: req, result: String(r['result']), raw: r,
    blocked: Array.isArray(r['blocked']) ? r['blocked'].filter(isObject) : [],
    asks: Array.isArray(r['asks']) ? r['asks'].filter(isObject) : [],
  };
}
export function gpuGate(row: Row, what: string): void {
  const gpu = row.blocked.map((b) => String(b['code'])).find((c) => c === 'gpu_unavailable' || c === 'unsupported_platform' || c === 'software_adapter');
  if (row.result !== 'PASS' && row.result !== 'FAIL' && gpu) inconclusive(`${what} is ${row.result} with ${gpu}: this machine has no GPU to draw on`);
}

export function readingOf(row: Row, what: string): JsonObject {
  gpuGate(row, what);
  const r = row.raw['reading'];
  expect(isObject(r), `${what}: the render.review row carries its reading as \`reading\`; the row is ${brief(row.raw, 2000)}`).toBe(true);
  return r as JsonObject;
}
export function listOf(reading: JsonObject, field: string, what: string): JsonObject[] {
  return arr(reading[field], `${what}: reading.${field}`).map((x, i) => obj(x, `${what}: reading.${field}[${i}]`));
}

interface IdNumber { n: number; id: string; kind: string; material: string; at: [number, number] | null }
export interface IdView { sha256: string; w: number; h: number; numbers: IdNumber[] }
export function idViewOf(reading: JsonObject, what: string, k = 0): IdView {
  const views = listOf(reading, 'id_views', what);
  expect(views.length, `${what}: an ID view beside each snapshot`).toBe(listOf(reading, 'snapshots', what).length);
  const v = views[k]!;
  const numbers = arr(v['numbers'], `${what}: id_views[${k}].numbers`).map((x, i) => {
    const o = obj(x, `${what}: id_views[${k}].numbers[${i}]`);
    const at = o['at'];
    const mark = Array.isArray(at) && at.length === 2 && at.every((c) => typeof c === 'number') ? [at[0] as number, at[1] as number] as [number, number] : null;
    expect(at === null || mark !== null, `${what}: id_views[${k}].numbers[${i}].at is [x, y] or null: ${brief(o)}`).toBe(true);
    return { n: Number(o['n']), id: String(o['id']), kind: String(o['kind']), material: String(o['material']), at: mark };
  });
  return { sha256: String(v['sha256']), w: Number(v['w']), h: Number(v['h']), numbers };
}

export function numberOf(view: IdView, id: string, what: string): number {
  const found = view.numbers.find((x) => x.id === id);
  expect(found, `${what}: the ID view numbers ${id}: ${brief(view.numbers as unknown as JsonValue)}`).toBeDefined();
  return found!.n;
}

const sameAsk = (a: JsonObject, b: JsonObject): boolean =>
  typeof a['id'] === 'string' && typeof b['id'] === 'string' ? a['id'] === b['id'] : same(a, b);
export function distinctAsks(...lists: JsonObject[][]): JsonObject[] {
  const out: JsonObject[] = [];
  for (const a of lists.flat()) if (!out.some((b) => sameAsk(a, b))) out.push(a);
  return out;
}
export function asksOf(v: JsonObject): JsonObject[] {
  const own = Array.isArray(v['asks']) ? v['asks'].filter(isObject) : [];
  const rows = Array.isArray(v['requirements']) ? v['requirements'].filter(isObject) : [];
  return distinctAsks(own, rows.flatMap((r) => (Array.isArray(r['asks']) ? r['asks'].filter(isObject) : [])));
}
export const tasteAsks = (v: JsonObject): JsonObject[] => asksOf(v).filter((a) => a['kind'] === 'taste');

export function shown(reply: JsonObject, what: string): { rev: number; hash: string } {
  expect(typeof reply['rev'], `${what}: rev`).toBe('number');
  expect(typeof reply['hash'], `${what}: hash`).toBe('string');
  return { rev: reply['rev'] as number, hash: reply['hash'] as string };
}

type V3 = [number, number, number];
const LAYER = 'alpha-main';
export const SIZE: [number, number] = [320, 240];
function stored(title: string, items: Record<string, JsonObject>): JsonObject {
  const out: JsonObject = {};
  let k = 0;
  for (const [id, item] of Object.entries(items)) out[id] = { id, name: id, order: `a${String(k++).padStart(4, '0')}`, layer: LAYER, ...item };
  return {
    format: 1, profile: 'scene', title, description: `${title}: a render.review fixture.`,
    layers: { [LAYER]: { writer: `agent:${ALPHA_THREAD}`, title: 'Claude Code: the review', order: 'a0' } },
    size: [...SIZE], camera: 'cam', requires: { modules: { scene3d: '^1' } }, items: out,
  };
}
const camera = (position: V3, target: V3): JsonObject =>
  ({ kind: 'camera@1', params: { projection: 'perspective', position, target, fov: 40, near: 0.1, far: 200 } });
const SUN: JsonObject = { kind: 'light.sun@1', params: { illuminance: Math.PI, shadow: true }, at: { rot: [-45, 20, 0] } };
const SKY: JsonObject = { kind: 'sky@1', params: { top: [0.55, 0.62, 0.72, 1], low: [0.85, 0.85, 0.82, 1], ambient_top: [0.1, 0.1, 0.1], ambient_low: [0.05, 0.05, 0.05] } };
const matte = (color: V3): JsonObject => ({ kind: 'material@1', params: { base_color: [...color, 1], roughness: 1, metallic: 0 } });
const box = (size: V3, pos: V3, material: string): JsonObject => ({ kind: 'mark.box@1', params: { size }, at: { pos }, material });
const ball = (d: number, pos: V3, material: string): JsonObject => ({ kind: 'mark.sphere@1', params: { size: [d, d, d] }, at: { pos }, material });

export const HIDDEN = 'lantern';
export const WALL = 'wall';
interface Thing { id: string; kind: string; material: string }
const COLUMNS = [-1.95, -0.65, 0.65, 1.95];
const ROWS = [1.3, 0, -1.3];
const SHOWING: readonly (readonly [string, 'box' | 'ball', V3])[] = [
  ['crate', 'box', [0.45, 0.22, 0.12]], ['globe', 'ball', [0.15, 0.3, 0.45]], ['chest', 'box', [0.5, 0.35, 0.1]], ['melon', 'ball', [0.2, 0.4, 0.15]],
  ['stool', 'box', [0.35, 0.3, 0.28]], ['pearl', 'ball', [0.42, 0.4, 0.38]], ['block', 'box', [0.3, 0.18, 0.4]], ['orb', 'ball', [0.45, 0.15, 0.2]],
  ['brick', 'box', [0.5, 0.2, 0.15]], ['bead', 'ball', [0.25, 0.25, 0.45]],
];
export const ROOM: readonly Thing[] = [
  ...SHOWING.map(([id, shape]) => ({ id, kind: shape === 'box' ? 'mark.box@1' : 'mark.sphere@1', material: `${id}-mat` })),
  { id: WALL, kind: 'mark.box@1', material: 'wall-mat' },
  { id: HIDDEN, kind: 'mark.sphere@1', material: 'lantern-mat' },
];
export const KEPT = ['globe', HIDDEN] as const;
export function reviewRoom(): JsonObject {
  const items: Record<string, JsonObject> = { cam: camera([0, 0, 8], [0, 0, 0]), sun: SUN, sky: SKY };
  SHOWING.forEach(([id, shape, color], k) => {
    const pos: V3 = [COLUMNS[k % 4]!, ROWS[Math.floor(k / 4)]!, 0];
    items[`${id}-mat`] = matte(color);
    items[id] = shape === 'box' ? box([0.9, 0.9, 0.9], pos, `${id}-mat`) : ball(0.9, pos, `${id}-mat`);
  });
  const last: [number, number] = [COLUMNS[3]!, ROWS[2]!];
  items['wall-mat'] = matte([0.35, 0.33, 0.3]);
  items[WALL] = box([1.25, 1.25, 0.2], [last[0], last[1], 0.6], 'wall-mat');
  items['lantern-mat'] = matte([0.6, 0.45, 0.15]);
  items[HIDDEN] = ball(0.5, [last[0], last[1], -0.6], 'lantern-mat');
  return stored('Keepsakes in a grid', items);
}

export const [ROOM_DOC, ROOM_CLAIM, ROOM_REVIEW] = [docId(1), claimId(1), reqId(1)];
export const roomClaim = (grounding?: 'ids' | 'none'): JsonObject => ({ [ROOM_CLAIM]: claimOf(ROOM_DOC, [[ROOM_REVIEW, review(grounding)]]) });
export function roomView(bin: string, evidence: string, kit: JsonObject): IdView {
  const [v] = runQualified(bin, scenarioOf(evidence, { [ROOM_DOC]: reviewRoom() }, roomClaim(), [verdict(ROOM_CLAIM)], { replies: [QUIET], kit }));
  return idViewOf(readingOf(rowOf(v!, ROOM_REVIEW, 'render.review of the review room'), 'render.review of the review room'), 'render.review of the review room');
}

export const CRATES = ['crate-a', 'crate-b', 'crate-c', 'crate-d', 'crate-e'] as const;
export const CRATE_AT: Record<(typeof CRATES)[number], { cut: V3; whole: V3 }> = {
  'crate-a': { cut: [-2.3, 0.6, 0], whole: [-0.9, 0.3, 0] },
  'crate-b': { cut: [2.3, 0.6, 0], whole: [0.9, 0.3, 0] },
  'crate-c': { cut: [0, 1.85, 0], whole: [0.6, -0.4, 0] },
  'crate-d': { cut: [-2.3, -1.0, 0], whole: [-0.6, -0.4, 0] },
  'crate-e': { cut: [2.3, -1.0, 0], whole: [0.9, -0.4, 0] },
};
export function fiveCrates(): JsonObject {
  const items: Record<string, JsonObject> = { cam: camera([0, 0, 6], [0, 0, 0]), sun: SUN, sky: SKY, 'crate-mat': matte([0.45, 0.25, 0.12]) };
  for (const c of CRATES) items[c] = box([1, 1, 1], CRATE_AT[c].cut, 'crate-mat');
  return stored('Five crates', items);
}
export const framingOf = (crate: string): JsonObject => ({ kind: 'camera.framing', keep: [crate] });

interface Pixels { w: number; h: number; rgba: Buffer }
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
export const pixelHash = (p: Pixels): string => sha256(Buffer.concat([Buffer.from(`${p.w}x${p.h}:`), p.rgba]));

export function proof(label: string, value: JsonValue): void {
  console.log(`PROOF #456 ${label}: ${JSON.stringify(value)}`);
}
