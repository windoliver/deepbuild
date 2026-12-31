import { spawn, spawnSync, type ChildProcess } from 'node:child_process';
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, afterEach, beforeAll, beforeEach, expect } from 'vitest';

export type JsonValue = null | boolean | number | string | JsonValue[] | { [key: string]: JsonValue };
export type JsonObject = { [key: string]: JsonValue };

export const REPO = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
export const RATE = 60;
export const TIMEOUT = 3_600_000;
export const SESSION = 'sess-6519-s1a';
export const MOVES = 'moves';
export const HERO = 'hero';
export const WORLD = 'level';
export const CHORD_ACTION = 'dash';
export const CHORD = 'ShiftLeft+KeyJ';

for (const key of Object.keys(process.env)) if (key.startsWith('CLAUDE') || key.startsWith('DEEP_') || key.startsWith('GIT_') || key === 'AI_AGENT') delete process.env[key];
const TARGET = process.env.CARGO_TARGET_DIR ?? join(REPO, 'target');
const CARGO_ENV: NodeJS.ProcessEnv = { ...process.env, CARGO_TARGET_DIR: TARGET, CARGO_INCREMENTAL: process.env.CARGO_INCREMENTAL ?? '0', CARGO_PROFILE_DEV_DEBUG: process.env.CARGO_PROFILE_DEV_DEBUG ?? '0' };
const HOME = realpathSync(mkdtempSync(join(tmpdir(), 'deep-6519-s1a-home-')));
process.env.HOME = HOME;
afterAll(() => { rmSync(HOME, { recursive: true, force: true }); });

export const brief = (value: unknown, n = 1500): string => (JSON.stringify(value) ?? 'undefined').slice(0, n);
export const isObject = (v: unknown): v is JsonObject => typeof v === 'object' && v !== null && !Array.isArray(v);
export const onMac = process.platform === 'darwin';

export function onTheReferenceReplica(): void {
  if (!onMac) throw Error('INCONCLUSIVE: the replica drives keys on macOS only (crates/deep-replica/src/deep_drive.rs); this criterion is not run here');
}

export function useScratch(): () => string {
  let dir = '';
  beforeEach(() => { dir = realpathSync(mkdtempSync(join(tmpdir(), 'deep-6519-s1a-'))); });
  afterEach(() => { if (dir) rmSync(dir, { recursive: true, force: true }); dir = ''; });
  return () => dir;
}

function useBuilt(pkg: string, bin: string): () => string {
  let built = { path: '', error: 'not built' };
  beforeAll(() => {
    const dir = mkdtempSync(join(tmpdir(), `deep-6519-s1a-${bin}-`));
    const args = ['build', '--locked', '-p', pkg, '--bin', bin];
    const r = spawnSync('cargo', args, { cwd: REPO, env: CARGO_ENV, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
    if (r.error || r.status !== 0) { built = { path: '', error: `cargo ${args.join(' ')} failed: ${r.error?.message ?? ''}${(r.stderr ?? '').slice(-4000)}` }; return; }
    copyFileSync(join(TARGET, 'debug', bin), join(dir, bin));
    built = { path: join(dir, bin), error: '' };
  }, TIMEOUT);
  afterAll(() => { if (built.path) rmSync(dirname(built.path), { recursive: true, force: true }); });
  return () => {
    expect(built.error, `${bin} builds`).toBe('');
    return built.path;
  };
}

export const useDeepDrive = (): (() => string) => useBuilt('deep-replica', 'deep-drive');
export const useDeepShow = (): (() => string) => useBuilt('deep-show', 'deep-show');

export function platformerWithChord(): JsonObject {
  const use = (shape: string): JsonObject[] => [{ shape, contact_material: 'm' }];
  return {
    format: 1, profile: 'scene', title: 'The ledge', description: 'A character body on a floor that jumps on Space and dashes on Shift and J: a #6519 S1a acceptance fixture.',
    size: [640, 360], camera: 'cam', seed: 6519, transport: { span: '6s', frame_rate: [RATE, 1] },
    requires: { modules: { scene3d: '^1', physics: '^1', input: '^1' } },
    controls: {
      [MOVES]: {
        kind: 'actions', class: 'document', label: 'Moves', role: 'application',
        actions: { jump: { keys: ['Space'] }, [CHORD_ACTION]: { keys: [CHORD] }, open: { keys: ['KeyI'] } },
        contexts: { play: ['jump', CHORD_ACTION], menu: ['open'] },
      },
    },
    worlds: {
      [WORLD]: {
        kind: 'physics.world@1', dimensions: 3, step_rate: RATE, substeps: 4, gravity: [0, -9.81, 0], seed: 6519, mode: 'dynamic',
        capacity: { bodies: 4, shapes: 4, joints: 0, contacts: 64, particles: 0 },
        contact_materials: { m: { friction: 0.5, restitution: 0, density: 1000 } },
        shapes: { floor: { kind: 'box', half: [20, 0.5, 20] }, capsule: { kind: 'capsule', radius: 0.3, half_height: 0.6 } },
        bodies: {
          floor: { kind: 'static', shapes: use('floor'), pose: { pos: [0, -0.5, 0] } },
          [HERO]: { kind: 'character', shapes: use('capsule'), pose: { pos: [0, 0.9, 0] }, character: { jump: 1 } },
        },
        inputs: { jump: { kind: 'jump', targets: [HERO], on: { control: MOVES, each: 'entry' } } },
      },
    },
    items: { cam: { id: 'cam', name: 'cam', order: 'a000', kind: 'camera@1', params: { projection: 'perspective', position: [0, 3, 9], target: [0, 1, 0], fov: 45 } } },
  };
}

class Replica {
  private buffer = '';
  private readonly waiting: ((line: JsonObject) => void)[] = [];
  private exited = false;
  private err = '';

  private constructor(private readonly child: ChildProcess) {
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
    const r = new Replica(child);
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

function inputRows(tracePath: string): JsonObject[] {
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

export interface Pressed { rows: JsonObject[]; closed: JsonObject }

export async function keyRowsAfterPresses(bin: string, dir: string, keys: string[]): Promise<Pressed> {
  const r = await Replica.launch(bin, dir);
  await r.must('launching', { call: 'launch', launch: { from: 'empty' } });
  await r.must('showing the ledge', { call: 'show', show: { session: SESSION, document: platformerWithChord() } });
  for (const k of keys) await r.must(`pressing ${k}`, { call: 'act', locator: { role: 'application', name: 'Moves' }, act: { kind: 'press', keys: k } });
  const closed = await r.must('closing', { call: 'close' });
  await r.stop();
  const path = (closed['trace'] as JsonObject | undefined)?.['path'];
  expect(typeof path, `close names the trace's path: ${brief(closed, 800)}`).toBe('string');
  return { rows: inputRows(path as string).filter((row) => row['kind'] !== 'look'), closed };
}

export function replicaTrackEntries(closed: JsonObject): JsonValue[] {
  const track = closed['track'];
  expect(isObject(track) && typeof track['path'] === 'string' && typeof track['sha256'] === 'string', `close answers the replica's input track as track: {sha256, path} beside trace: ${brief(closed, 800)}`).toBe(true);
  const held = JSON.parse(readFileSync((track as JsonObject)['path'] as string, 'utf8')) as JsonValue;
  const entries = Array.isArray(held) ? held : isObject(held) ? held['track'] ?? held['entries'] : null;
  expect(Array.isArray(entries), `the track file holds its entries: ${brief(held, 800)}`).toBe(true);
  return entries as JsonValue[];
}

const FLICKS = 705_600_000;
const STEP = FLICKS / RATE;
const PLATFORMER = '01JC6519S1AP000000000000A1';
const SESSIONS: JsonObject = { [SESSION]: { thread: 'thread-6519-s1a', name: 'Test agent: where a press went', process: { pid: 4100, start: 1_000 } } };
const PROCESSES: JsonObject[] = [{ pid: 1, ppid: 0, start: 0 }, { pid: 3000, ppid: 1, start: 100 }, { pid: 3001, ppid: 3000, start: 110 }, { pid: 4100, ppid: 3001, start: 1_000 }];

export function readEntryOnTrack(bin: string, evidence: string, entries: JsonValue[], entry: JsonObject): JsonObject {
  mkdirSync(evidence, { recursive: true });
  const last = Math.max(0, ...entries.map((e) => (isObject(e) && typeof e['t'] === 'number' ? e['t'] : 0)));
  const calls: JsonObject[] = [
    { call: 'deep_show', session: SESSION, doc: PLATFORMER, document: platformerWithChord(), include: ['issues'], at: 1 },
    { call: 'track', doc: PLATFORMER, load: entries, at: last + STEP },
  ];
  const sc: JsonObject = {
    evidence, sessions: SESSIONS, processes: PROCESSES, panels: { p1: { rect: [0, 0, 640, 360] } }, docs: { [PLATFORMER]: { panel: 'p1' } },
    clock: { refresh_hz: 120, lead: 2 * (FLICKS / 1000), check: FLICKS / 2000 }, display: [1600, 900], calls,
  };
  const run = (): JsonObject[] => {
    const r = spawnSync(bin, ['run'], { cwd: REPO, input: `${JSON.stringify(sc)}\n`, encoding: 'utf8', maxBuffer: 1024 * 1024 * 1024, timeout: 1_800_000, killSignal: 'SIGKILL' });
    const line = (r.stdout ?? '').split('\n').find((l) => l.trim() !== '');
    let out: JsonValue = null;
    try { out = line ? (JSON.parse(line) as JsonValue) : null; } catch { out = line ?? null; }
    expect(isObject(out) && out['ok'] === true && Array.isArray(out['replies']), `deep-show run takes the scenario: ${brief(out, 1500)} ${(r.stderr ?? '').slice(-1500)}`).toBe(true);
    return (out as JsonObject)['replies'] as JsonObject[];
  };
  const loaded = run();
  expect(loaded[0]?.['outcome'], `the ledge is presented: ${brief(loaded[0], 1500)}`).toBe('presented');
  const hash = loaded[1]?.['hash'];
  expect(typeof hash, `the replica's track loads: ${brief(loaded[1], 800)}`).toBe('string');
  calls.push({ call: 'deep_query', session: SESSION, doc: PLATFORMER, what: 'input', of: hash as string, entry: { step: entry['step'] ?? null, seq: entry['seq'] ?? null }, at: last + 2 * STEP });
  return run()[2] ?? {};
}

export function rowName(row: JsonObject, n: number): string {
  return `row ${n} (t ${brief(row['t'], 40)}, control ${brief(row['control'], 60)}, action ${brief(row['action'], 60)})`;
}

const isStep = (v: JsonValue | undefined): boolean => typeof v === 'number' && Number.isInteger(v) && v >= 0;

export function pressEntryFailures(rows: JsonObject[]): string[] {
  if (rows.length !== 1) return [`the jump press writes ${rows.length} trace rows, not one: ${brief(rows, 1200)}`];
  const row = rows[0]!;
  const entry = row['entry'];
  const out: string[] = [];
  if (row['action'] !== 'jump') out.push(`${rowName(row, 0)} reads action ${brief(row['action'], 60)}, not jump`);
  if (!isObject(entry) || !isStep(entry['step']) || entry['seq'] !== 0) out.push(`${rowName(row, 0)} reads entry ${brief(entry, 200)}, not the {step, seq} of the entry the press added, the only entry at its step`);
  return out;
}

export function entryAnswerFailures(row: JsonObject, reply: JsonObject): string[] {
  const asked = row['entry'] as JsonObject;
  if (reply['code'] !== undefined || reply['error'] !== undefined) return [`deep_query what: input with ${rowName(row, 0)}'s entry ${brief(asked, 100)} answers ${brief(reply['code'] ?? reply['error'], 100)}, not the entry: ${brief(reply, 800)}`];
  const got = isObject(reply['entry']) ? reply['entry'] : {};
  const read = { step: got['step'], seq: got['seq'], control: got['control'] };
  const want = { step: asked['step'], seq: asked['seq'], control: MOVES };
  return JSON.stringify(read) === JSON.stringify(want) ? [] : [`deep_query what: input with ${rowName(row, 0)}'s entry reads the entry ${brief(read, 200)}, not ${brief(want, 200)}`];
}

export function chordActionFailures(rows: JsonObject[]): string[] {
  const n = rows.findIndex((row) => row['control'] === MOVES);
  if (n < 0) return [`no trace row on ${MOVES} for the press of Shift and J: ${brief(rows, 1200)}`];
  const row = rows[n]!;
  return row['action'] === CHORD_ACTION && row['dropped'] === 'none'
    ? []
    : [`${rowName(row, n)} reads action ${brief(row['action'], 60)}, dropped ${brief(row['dropped'], 40)}, why ${brief(row['why'], 200)}, not the chord ${CHORD}'s action ${CHORD_ACTION}`];
}
