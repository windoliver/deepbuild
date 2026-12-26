import { spawn, spawnSync, type ChildProcess } from 'node:child_process';
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, afterEach, beforeAll, beforeEach, expect } from 'vitest';

export type JsonValue = null | boolean | number | string | JsonValue[] | { [key: string]: JsonValue };
export type JsonObject = { [key: string]: JsonValue };

export const REPO = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
export const FLICKS = 705_600_000;
export const RATE = 60;
export const STEP = FLICKS / RATE;
export const TIMEOUT = 3_600_000;

export const PLANTED_APPLIES_EVERY_ENTRY = 'input_read_applies_every_entry';
export const PLANTED_READS_LIVE_SESSION = 'input_read_from_live_session';
export const PLANTED_ROUTER_LOGS_EVERY_KEY = 'router_logs_every_key';

export const REASONS = ['not_focused', 'card_presented', 'pointer_unlocked', 'no_action', 'not_applied', 'read_no_change', 'not_read'] as const;

for (const key of Object.keys(process.env)) if (key.startsWith('CLAUDE') || key.startsWith('DEEP_') || key.startsWith('GIT_') || key === 'AI_AGENT') delete process.env[key];
const TARGET = process.env.CARGO_TARGET_DIR ?? join(REPO, 'target');
const CARGO_ENV: NodeJS.ProcessEnv = { ...process.env, CARGO_TARGET_DIR: TARGET, CARGO_INCREMENTAL: process.env.CARGO_INCREMENTAL ?? '0', CARGO_PROFILE_DEV_DEBUG: process.env.CARGO_PROFILE_DEV_DEBUG ?? '0' };
const HOME = realpathSync(mkdtempSync(join(tmpdir(), 'deep-5873-tagged-home-')));
process.env.HOME = HOME;
afterAll(() => { rmSync(HOME, { recursive: true, force: true }); });

export const brief = (value: unknown, n = 1500): string => (JSON.stringify(value) ?? 'undefined').slice(0, n);
export const isObject = (v: unknown): v is JsonObject => typeof v === 'object' && v !== null && !Array.isArray(v);
export const sha256 = (b: Uint8Array | string): string => createHash('sha256').update(b).digest('hex');

export function obj(v: JsonValue | undefined, what: string): JsonObject {
  expect(isObject(v), `${what} is an object: ${brief(v, 800)}`).toBe(true);
  return v as JsonObject;
}
export function arr(v: JsonValue | undefined, what: string): JsonValue[] {
  expect(Array.isArray(v), `${what} is a list: ${brief(v, 800)}`).toBe(true);
  return v as JsonValue[];
}

export function useScratch(): () => string {
  let dir = '';
  beforeEach(() => { dir = realpathSync(mkdtempSync(join(tmpdir(), 'deep-5873-tagged-'))); });
  afterEach(() => { if (dir) rmSync(dir, { recursive: true, force: true }); dir = ''; });
  return () => dir;
}

function buildBin(pkg: string, bin: string, features: string[] = []): { path: string; error: string } {
  const dir = mkdtempSync(join(tmpdir(), `deep-5873-tagged-${bin}-`));
  const args = ['build', '--locked', '-p', pkg, '--bin', bin, ...(features.length ? ['--features', features.join(',')] : [])];
  const r = spawnSync('cargo', args, { cwd: REPO, env: CARGO_ENV, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  if (r.error || r.status !== 0) return { path: '', error: `cargo ${args.join(' ')} failed: ${r.error?.message ?? ''}${(r.stderr ?? '').slice(-4000)}` };
  copyFileSync(join(TARGET, 'debug', bin), join(dir, bin));
  return { path: join(dir, bin), error: '' };
}

export function useDeepShow(): () => string {
  let built = { path: '', error: 'not built' };
  beforeAll(() => { built = buildBin('deep-show', 'deep-show'); }, TIMEOUT);
  afterAll(() => { if (built.path) rmSync(dirname(built.path), { recursive: true, force: true }); });
  return () => {
    expect(built.error, 'deep-show builds').toBe('');
    return built.path;
  };
}

export function useDeepDrive(): () => string {
  let built = { path: '', error: 'not built' };
  beforeAll(() => { built = buildBin('deep-replica', 'deep-drive', ['env-plants']); }, TIMEOUT);
  afterAll(() => { if (built.path) rmSync(dirname(built.path), { recursive: true, force: true }); });
  return () => {
    expect(built.error, 'deep-drive builds').toBe('');
    return built.path;
  };
}

export function putEvidence(evidence: string, bytes: Uint8Array): string {
  const h = sha256(bytes);
  mkdirSync(join(evidence, h.slice(0, 2)), { recursive: true });
  writeFileSync(join(evidence, h.slice(0, 2), h.slice(2)), bytes);
  return h;
}

export const SESSION = 'sess-5873';
export const OTHER_SESSION = 'sess-5873-other';
export const PLATFORMER = '01JC5873PLAT000000000000A1';
export const TURNS = '01JC5873TURN000000000000A2';
export const HERO = 'hero';
export const WORLD = 'level';
export const MOVES = 'moves';
export const BOARD = 'board';
export const IDLE = 'idle';

const SESSIONS: JsonObject = {
  [SESSION]: { thread: 'thread-5873', name: 'Test agent: where an input went', process: { pid: 4100, start: 1_000 } },
  [OTHER_SESSION]: { thread: 'thread-5873-b', name: 'Test agent: another session', process: { pid: 4200, start: 1_100 } },
};
const PROCESSES: JsonObject[] = [
  { pid: 1, ppid: 0, start: 0 }, { pid: 3000, ppid: 1, start: 100 }, { pid: 3001, ppid: 3000, start: 110 },
  { pid: 4100, ppid: 3001, start: 1_000 }, { pid: 4200, ppid: 3001, start: 1_100 },
];

export function scenario(evidence: string, doc: string, calls: JsonObject[]): JsonObject {
  return {
    evidence, sessions: SESSIONS, processes: PROCESSES, panels: { p1: { rect: [0, 0, 640, 360] } }, docs: { [doc]: { panel: 'p1' } },
    clock: { refresh_hz: 120, lead: 2 * (FLICKS / 1000), check: FLICKS / 2000 }, display: [1600, 900], calls,
  };
}

export function runShow(bin: string, sc: JsonObject, what: string, planted?: string): JsonObject[] {
  const args = ['run', ...(planted ? ['--planted', planted] : [])];
  const r = spawnSync(bin, args, { cwd: REPO, input: `${JSON.stringify(sc)}\n`, encoding: 'utf8', maxBuffer: 1024 * 1024 * 1024, timeout: 1_800_000, killSignal: 'SIGKILL' });
  const line = (r.stdout ?? '').split('\n').find((l) => l.trim() !== '');
  let out: JsonValue = null;
  try { out = line ? (JSON.parse(line) as JsonValue) : null; } catch { out = line ?? null; }
  expect(isObject(out) && out['ok'] === true, `${what}: deep-show run ${args.join(' ')} takes the scenario: ${brief(out, 1500)} ${(r.stderr ?? '').slice(-1500)}`).toBe(true);
  const list = arr((out as JsonObject)['replies'], `${what}: replies`).map((x, i) => obj(x, `${what}: replies[${i}]`));
  expect(list.length, `${what}: one reply per call`).toBe(arr(sc['calls'] as JsonValue, 'calls').length);
  return list;
}

const LICENSE: JsonObject = { id: 'CC0-1.0', terms: 'Public domain dedication.', shareable: true, credit: 'Test fixture made by the #5873 acceptance tests.' };
const camera: JsonObject = { id: 'cam', name: 'cam', order: 'a000', kind: 'camera@1', params: { projection: 'perspective', position: [0, 3, 9], target: [0, 1, 0], fov: 45 } };
const actions = (fields: JsonObject): JsonObject => ({ kind: 'actions', class: 'document', label: 'Moves', role: 'application', ...fields });

export function platformerDocument(look = false): JsonObject {
  const use = (shape: string): JsonObject[] => [{ shape, contact_material: 'm' }];
  return {
    format: 1, profile: 'scene', title: 'The ledge', description: 'A character body on a floor that jumps on Space: a #5873 acceptance fixture.',
    size: [640, 360], camera: 'cam', seed: 5873, transport: { span: '6s', frame_rate: [RATE, 1] },
    requires: { modules: { scene3d: '^1', physics: '^1', input: '^1' } },
    controls: {
      [MOVES]: actions({
        actions: { jump: { keys: ['Space'] }, open: { keys: ['KeyI'] } },
        contexts: { play: ['jump'], menu: ['open'] },
        ...(look ? { look: { buttons: ['primary'] } } : {}),
      }),
    },
    worlds: {
      [WORLD]: {
        kind: 'physics.world@1', dimensions: 3, step_rate: RATE, substeps: 4, gravity: [0, -9.81, 0], seed: 5873, mode: 'dynamic',
        capacity: { bodies: 4, shapes: 4, joints: 0, contacts: 64, particles: 0 },
        contact_materials: { m: { friction: 0.5, restitution: 0, density: 1000 } },
        shapes: { floor: { kind: 'box', half: [20, 0.5, 20] }, capsule: { kind: 'capsule', radius: 0.3, half_height: 0.6 } },
        bodies: {
          floor: { kind: 'static', shapes: use('floor'), pose: { pos: [0, -0.5, 0] } },
          [HERO]: { kind: 'character', shapes: use('capsule'), pose: { pos: [0, 0.9, 0] }, character: { jump: { height: 1 } } },
        },
        inputs: { jump: { kind: 'jump', targets: [HERO], on: { control: MOVES, each: 'entry' } } },
      },
    },
    items: { cam: camera },
  };
}

function noOpProgram(): Buffer {
  const uleb = (n: number): number[] => { const o: number[] = []; let v = n >>> 0; do { let b = v & 0x7f; v >>>= 7; if (v) b |= 0x80; o.push(b); } while (v); return o; };
  const name = (s: string): number[] => [...uleb(s.length), ...Buffer.from(s, 'utf8')];
  const vec = (xs: number[][]): number[] => [...uleb(xs.length), ...xs.flat()];
  const section = (id: number, body: number[]): number[] => [id, ...uleb(body.length), ...body];
  const i32 = (n: number): number[] => [0x41, ...uleb(n)];
  return Buffer.from([
    0x00, 0x61, 0x73, 0x6d, 0x01, 0x00, 0x00, 0x00,
    ...section(1, vec([[0x60, 0x01, 0x7e, 0x00]])),
    ...section(3, vec([[0x00], [0x00]])),
    ...section(5, vec([[0x01, 0x01, 0x01]])),
    ...section(6, vec([[0x7f, 0x00, ...i32(0), 0x0b], [0x7f, 0x00, 0x41, 0x80, 0x20, 0x0b]])),
    ...section(7, vec([[...name('memory'), 0x02, 0x00], [...name('reads_at'), 0x03, 0x00], [...name('writes_at'), 0x03, 0x01], [...name('init'), 0x00, 0x00], [...name('step'), 0x00, 0x01]])),
    ...section(10, vec([[0x02, 0x00, 0x0b], [0x02, 0x00, 0x0b]])),
  ]);
}

export function turnGameDocument(evidence: string): JsonObject {
  const program = putEvidence(evidence, noOpProgram());
  return {
    format: 1, profile: 'scene', title: 'The refusing board', description: 'A turn game whose board reads each move and refuses every one as illegal, and an idle button nothing reads: a #5873 acceptance fixture.',
    size: [640, 360], camera: 'cam', seed: 5873, transport: { span: '4s', frame_rate: [RATE, 1] },
    requires: { modules: { scene3d: '^1', logic: '^1', input: '^1' } },
    controls: {
      [MOVES]: actions({ actions: { move: { keys: ['Digit1'] } }, contexts: { play: ['move'] } }),
      [IDLE]: { kind: 'press', class: 'document', label: 'Idle', role: 'button' },
    },
    items: {
      cam: camera,
      [BOARD]: { id: BOARD, name: BOARD, order: 'a001', kind: 'logic@1', params: { program, step_rate: RATE, reads: [MOVES], writes: { turn: { type: 'i32' } } } },
    },
    assets: { board_program: { sha256: program, license: LICENSE } },
  };
}

export class Script {
  readonly calls: JsonObject[] = [];
  private last = 0;
  constructor(readonly doc: string, document: JsonObject) {
    this.add({ call: 'deep_show', session: SESSION, doc, document, include: ['issues'] }, 1);
  }
  add(c: JsonObject, at: number): number {
    this.last = Math.max(this.last + 1, at);
    this.calls.push({ ...c, at: this.last });
    return this.calls.length - 1;
  }
  key(code: string, key: string, step: number): void {
    this.add({ call: 'input', panel: 'p1', event: { type: 'key', code, key, phase: 'down' } }, step * STEP);
    this.add({ call: 'input', panel: 'p1', event: { type: 'key', code, key, phase: 'up' } }, step * STEP + STEP / 2);
  }
  press(control: string, step: number): void {
    this.add({ call: 'input', panel: 'p1', event: { type: 'control', control, value: true } }, step * STEP);
  }
  track(): number { return this.add({ call: 'track', doc: this.doc }, this.last + STEP); }
  read(track: string, entry: Entry, more: JsonObject = {}, session = SESSION): number {
    return this.add({ call: 'deep_query', session, doc: this.doc, what: 'input', of: track, entry: { step: entry.step, seq: entry.seq }, ...more }, this.last + 1);
  }
}

export interface Entry { step: number; seq: number; control: string; value: JsonValue }
export interface Track { hash: string; entries: Entry[] }

export function trackOf(reply: JsonObject, what: string): Track {
  const hash = reply['hash'];
  expect(typeof hash === 'string' && /^[0-9a-f]{64}$/.test(hash), `${what}: the track call names the track's sha256: ${brief(reply, 600)}`).toBe(true);
  const entries = arr(reply['track'], `${what}: the track's entries`).map((e, i) => {
    const o = obj(e, `${what}: track[${i}]`);
    const t = o['t'];
    expect(typeof t === 'number', `${what}: track[${i}] has its flick`).toBe(true);
    const step = typeof o['step'] === 'number' ? o['step'] : Math.ceil((t as number) / STEP);
    return { step, seq: typeof o['seq'] === 'number' ? o['seq'] : 0, control: String(o['control'] ?? ''), value: o['value'] ?? null };
  });
  return { hash: hash as string, entries };
}

export function reasonName(why: JsonValue | undefined): string {
  if (typeof why === 'string') return why;
  if (!isObject(why)) return '';
  for (const k of ['code', 'reason', 'kind']) if (typeof why[k] === 'string' && (REASONS as readonly string[]).includes(why[k] as string)) return why[k] as string;
  const keys = Object.keys(why).filter((k) => (REASONS as readonly string[]).includes(k));
  return keys.length === 1 ? keys[0]! : '';
}

export function reasonFields(why: JsonValue | undefined): JsonObject {
  if (!isObject(why)) return {};
  const name = reasonName(why);
  const inner = why[name];
  return isObject(inner) ? { ...why, ...inner } : why;
}

export interface InputRead {
  entry: JsonValue; stamped: number; inputs: JsonObject[]; read_by: string[]; changed: JsonObject[]; dropped: string; why: JsonValue; raw: JsonObject;
}

export function inputRead(reply: JsonObject, what: string): InputRead {
  expect(reply['code'] ?? reply['error'], `${what}: deep_query what: input answers, not refuses: ${brief(reply, 1500)}`).toBeUndefined();
  expect(typeof reply['stamped'], `${what}: the read names the step the entry is stamped at: ${brief(reply, 1500)}`).toBe('number');
  return {
    entry: reply['entry'] ?? null, stamped: reply['stamped'] as number,
    inputs: arr(reply['inputs'], `${what}: inputs`).map((x, i) => obj(x, `${what}: inputs[${i}]`)),
    read_by: arr(reply['read_by'], `${what}: read_by`).map(String),
    changed: arr(reply['changed'], `${what}: changed`).map((x, i) => obj(x, `${what}: changed[${i}]`)),
    dropped: String(reply['dropped']), why: reply['why'] ?? null, raw: reply,
  };
}

export function airborneJumpFailures(read: InputRead): string[] {
  const out: string[] = [];
  const at = `the press stamped at step ${read.stamped}`;
  if (read.dropped !== 'world_input') out.push(`${at} reads dropped: ${read.dropped}, not world_input`);
  if (reasonName(read.why) !== 'not_applied' || reasonFields(read.why)['why'] !== 'not_grounded') out.push(`${at} reads why ${brief(read.why, 200)}, not not_applied {why: not_grounded}`);
  const jump = read.inputs.find((i) => i['target'] === HERO);
  if (!jump) out.push(`${at} names no derived input on the body ${HERO}`);
  else if (jump['applied'] !== false) out.push(`${at} reports the jump on ${HERO} as applied while it is in the air`);
  return out;
}

export function appliedJumpFailures(read: InputRead): string[] {
  const out: string[] = [];
  const at = `the press stamped at step ${read.stamped}`;
  const jump = read.inputs.find((i) => i['target'] === HERO);
  if (!jump || jump['applied'] !== true) out.push(`${at} reads no applied jump on ${HERO}: ${brief(read.inputs, 400)}`);
  if (read.dropped !== 'none') out.push(`${at} reads dropped: ${read.dropped}, not none`);
  if (!read.changed.some((c) => typeof c['path'] === 'string' && c['path'].includes(HERO) && /vel/.test(c['path']))) out.push(`${at} lists no velocity of ${HERO} among what changed: ${brief(read.changed, 600)}`);
  return out;
}

export function presented(reply: JsonObject, what: string): void {
  expect(reply['outcome'], `${what} is presented: ${brief(reply['issues'] ?? reply, 2000)}`).toBe('presented');
}

export const onMac = process.platform === 'darwin';

export class Replica {
  private buffer = '';
  private readonly waiting: ((line: JsonObject) => void)[] = [];
  private exited = false;
  private err = '';
  readonly out: string;

  private constructor(private readonly child: ChildProcess, out: string) {
    this.out = out;
    child.stdout!.setEncoding('utf8').on('data', (d: string) => {
      this.buffer += d;
      for (let i = this.buffer.indexOf('\n'); i >= 0; i = this.buffer.indexOf('\n')) {
        const line = this.buffer.slice(0, i);
        this.buffer = this.buffer.slice(i + 1);
        let parsed: JsonObject;
        try { parsed = JSON.parse(line) as JsonObject; } catch { parsed = { unparsed: line }; }
        this.waiting.shift()?.(parsed);
      }
    });
    child.stderr!.setEncoding('utf8').on('data', (d: string) => { this.err = (this.err + d).slice(-4000); });
    child.on('exit', () => { this.exited = true; for (const wake of this.waiting.splice(0)) wake({ exited: true }); });
  }

  static async launch(bin: string, dir: string): Promise<Replica> {
    const out = join(dir, 'out');
    mkdirSync(out, { recursive: true });
    const child = spawn(bin, ['--out', out], { cwd: REPO, env: { ...process.env, HOME: dir, TMPDIR: dir }, stdio: ['pipe', 'pipe', 'pipe'] });
    const r = new Replica(child, out);
    const ready = await r.next();
    expect(ready['ready'], `deep-drive starts: ${brief(ready)} ${r.err}`).toBe(true);
    return r;
  }

  private next(): Promise<JsonObject> {
    if (this.exited) return Promise.resolve({ exited: true });
    return new Promise((resolve) => { this.waiting.push(resolve); });
  }

  async must(what: string, args: JsonObject): Promise<JsonObject> {
    const reply = this.next();
    this.child.stdin!.write(`${JSON.stringify(args)}\n`);
    const got = await reply;
    expect(got['ok'], `${what}: the replica answers ${brief(got, 800)} ${this.err.slice(-600)}`).toBe(true);
    return got;
  }

  async stop(): Promise<void> {
    this.child.stdin!.end();
    if (!this.exited) await new Promise<void>((resolve) => this.child.once('exit', () => resolve()));
  }
}

export function inputRows(tracePath: string): JsonObject[] {
  const trace = JSON.parse(readFileSync(tracePath, 'utf8')) as JsonObject;
  const rows: JsonObject[] = [];
  const walk = (v: JsonValue | undefined): void => {
    if (Array.isArray(v)) v.forEach(walk);
    else if (isObject(v)) {
      if ('delivered_to' in v && 'dropped' in v && 'serial' in v) rows.push(v);
      else Object.values(v).forEach(walk);
    }
  };
  walk(trace);
  return rows;
}
