import { spawn, spawnSync, type ChildProcess } from 'node:child_process';
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, expect } from 'vitest';

export type Json = null | boolean | number | string | Json[] | { [key: string]: Json };
export type JsonObject = { [key: string]: Json };

export const TAG = '#6519.3d5eaab2';
export const MIN = 60_000;
export const CONTROL = 'moves';
export const JUMP = 'jump';
export const DASH = 'dash';

const ACTIONS: JsonObject = { [DASH]: { keys: ['ShiftLeft+KeyJ'] }, [JUMP]: { keys: ['Space'] } };
const JUMP_INDEX = Object.keys(ACTIONS).sort().indexOf(JUMP);

const REPO = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const RATE = 60;
const STEP = 705_600_000 / RATE;
const SESSION = '6519e55a-7c1d-4f3e-9b2a-000000000001';
const DOC = '01JC6519S1A0000000000000A1';
const FIELD = 'field';
const HERO = 'hero';

export const shown = (value: unknown): string => (JSON.stringify(value) ?? 'undefined').slice(0, 1500);
const isObject = (v: unknown): v is JsonObject => typeof v === 'object' && v !== null && !Array.isArray(v);

const PLATFORMER: JsonObject = {
  format: 1,
  profile: 'figure',
  title: 'The ledge',
  description: 'A character body on a floor that jumps on Space and dashes on left Shift with J.',
  size: [640, 360],
  seed: 6519,
  camera: 'cam',
  transport: { span: '12s', frame_rate: [RATE, 1] },
  requires: { modules: { input: '^1', marks2d: '^1', physics: '^1' } },
  controls: {
    [CONTROL]: { kind: 'actions', class: 'document', label: 'Moves', role: 'application', actions: ACTIONS, contexts: { play: [DASH, JUMP] } },
  },
  worlds: {
    level: {
      kind: 'physics.world@1', dimensions: 3, step_rate: RATE, substeps: 4, gravity: [0, -9.81, 0], seed: 6519, mode: 'dynamic',
      capacity: { bodies: 4, shapes: 4, joints: 0, contacts: 64, particles: 0 },
      contact_materials: { m: { friction: 0.5, restitution: 0, density: 1000 } },
      shapes: { floor: { kind: 'box', half: [20, 0.5, 20] }, capsule: { kind: 'capsule', radius: 0.3, half_height: 0.6 } },
      bodies: {
        floor: { kind: 'static', shapes: [{ shape: 'floor', contact_material: 'm' }], pose: { pos: [0, -0.5, 0] } },
        [HERO]: { kind: 'character', shapes: [{ shape: 'capsule', contact_material: 'm' }], pose: { pos: [0, 0.9, 0] }, character: { jump: { height: 1 } } },
      },
      inputs: { hop: { kind: 'jump', targets: [HERO], on: { control: CONTROL, each: 'entry' } } },
    },
  },
  items: {
    cam: { id: 'cam', kind: 'camera@1', name: 'Camera', order: 'a0', params: { projection: 'orthographic', target: [320, 180, 0], view_width: 640 } },
    [FIELD]: { id: FIELD, kind: 'rect@1', name: 'Ledge field', order: 'a1', params: { box: [0, 0, 640, 360], paint: { fill: { role: 'muted' } } } },
  },
};

const recordEvent = (n: number, kind: string, writer: string, data: JsonObject): string => JSON.stringify({
  session_id: SESSION,
  event: { v: 1, id: `01KB6519EV000000000000000${n}`, kind, writer, actor: 'you', scope: 'you', data, ts: 1_799_999_100_000 + n * 1000, log_pos: n },
});

const RECORD_OF_ONE_SESSION = `${[
  recordEvent(1, 'session.start', 'hook', { agent: 'claude-code', worktree: '~/src/w1', branch: 'feat/w1', thread: SESSION }),
  recordEvent(2, 'task.created', 'app', { task_ref: 'task:01KB6519TK0000000000000001', thread: SESSION, owner: 'you', title: 'The ledge' }),
].join('\n')}\n`;

const ENV = Object.fromEntries(Object.entries(process.env).filter(([key]) => !/^(CLAUDE|DEEP_|GIT_|AI_AGENT$)/.test(key)));

export function useBuilt(pkg: string, bin: string): () => string {
  let dir = '';
  beforeAll(() => {
    if (process.platform !== 'darwin') throw Error('INCONCLUSIVE: the replica drives keys on macOS only; this file is read on a Mac');
    dir = realpathSync(mkdtempSync(join(tmpdir(), 'deep-6519-s1a-')));
    const target = process.env.CARGO_TARGET_DIR ?? join(REPO, 'target');
    const env = { ...ENV, CARGO_TARGET_DIR: target, CARGO_INCREMENTAL: '0', CARGO_PROFILE_DEV_DEBUG: '0' };
    const built = spawnSync('cargo', ['build', '--locked', '-p', pkg, '--bin', bin], { cwd: REPO, env, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
    if (built.status !== 0) throw Error(`BLOCKED: cargo builds no ${bin}: ${(built.stderr ?? '').slice(-3000)}`);
    copyFileSync(join(target, 'debug', bin), join(dir, bin));
  }, 60 * MIN);
  afterAll(() => { if (dir) rmSync(dir, { recursive: true, force: true }); });
  return () => join(dir, bin);
}

export interface Entry { step: number; seq: number }
export interface Played { rows: JsonObject[]; track: { sha256: string; entries: JsonObject[] } | null }

function inputRowsIn(value: Json): JsonObject[] {
  if (Array.isArray(value)) return value.flatMap(inputRowsIn);
  if (!isObject(value)) return [];
  return 'delivered_to' in value && 'dropped' in value ? [value] : Object.values(value).flatMap(inputRowsIn);
}

const fileAt = (handle: Json | undefined): Json => (isObject(handle) ? JSON.parse(readFileSync(String(handle['path']), 'utf8')) as Json : null);

async function ended(child: ChildProcess): Promise<void> {
  child.stdin!.end();
  if (child.exitCode === null && child.signalCode === null) await new Promise((resolve) => { child.once('exit', resolve); });
}

export async function playedInAReplica(bin: string, presses: string[]): Promise<Played> {
  const home = realpathSync(mkdtempSync(join(tmpdir(), 'deep-6519-s1a-home-')));
  const out = join(home, 'out');
  mkdirSync(out);
  const fixture = join(home, 'record.events.jsonl');
  writeFileSync(fixture, RECORD_OF_ONE_SESSION);
  const child = spawn(bin, ['--out', out], { cwd: REPO, env: { ...ENV, HOME: home, TMPDIR: home }, stdio: ['pipe', 'pipe', 'inherit'] });
  const lines = createInterface({ input: child.stdout! })[Symbol.asyncIterator]();
  const reply = async (): Promise<JsonObject> => {
    const line = await lines.next();
    return line.done ? { exited: true } : JSON.parse(line.value) as JsonObject;
  };
  const call = async (args: JsonObject): Promise<JsonObject> => {
    child.stdin!.write(`${JSON.stringify(args)}\n`);
    const got = await reply();
    expect(got['ok'], `the replica answers ${String(args['call'])}: ${shown(got)}`).toBe(true);
    return got;
  };
  try {
    expect((await reply())['ready'], 'deep-drive starts').toBe(true);
    await call({ call: 'launch', launch: { from: 'fixture', fixture } });
    await call({ call: 'show', show: { session: SESSION, document: PLATFORMER } });
    await call({ call: 'open', open: { address: `session/${SESSION}` } });
    await call({ call: 'wait_for', locator: { item: FIELD }, wait_for: { state: 'visible' }, timeout: 10_000 });
    await call({ call: 'act', locator: { item: FIELD }, act: { kind: 'click' } });
    for (const keys of presses) await call({ call: 'act', act: { kind: 'press', keys } });
    const closed = await call({ call: 'close' });
    const track = fileAt(closed['track']);
    return {
      rows: inputRowsIn(fileAt(closed['trace'])),
      track: isObject(track) ? { sha256: String((closed['track'] as JsonObject)['sha256']), entries: track['entries'] as JsonObject[] } : null,
    };
  } finally {
    await ended(child);
    rmSync(home, { recursive: true, force: true });
  }
}

export const orNone = (v: Json | undefined): Json => v ?? 'none';

export const namesAnEntry = (row: JsonObject): boolean => {
  const entry = row['entry'];
  return isObject(entry) && Number.isInteger(entry['step']) && Number.isInteger(entry['seq']);
};

export const entryOf = (row: JsonObject): Entry => {
  const entry = row['entry'] as JsonObject;
  return { step: entry['step'] as number, seq: entry['seq'] as number };
};

export function jumpEntriesOf(entries: JsonObject[]): Entry[] {
  const steps = entries.map((e) => Math.ceil((e['t'] as number) / STEP));
  return entries.flatMap((e, at) => {
    const value = e['value'];
    if (e['control'] !== CONTROL || !isObject(value) || value['action'] !== JUMP_INDEX) return [];
    return [{ step: steps[at]!, seq: steps.slice(0, at).filter((step) => step === steps[at]).length }];
  });
}

export function inputReads(bin: string, track: { sha256: string; entries: JsonObject[] }, asked: Entry[]): JsonObject[] {
  const evidence = realpathSync(mkdtempSync(join(tmpdir(), 'deep-6519-s1a-evidence-')));
  const calls: JsonObject[] = [
    { call: 'deep_show', session: SESSION, doc: DOC, document: PLATFORMER, include: ['issues'] },
    { call: 'track', doc: DOC, load: track.entries },
    ...asked.map((entry): JsonObject => ({ call: 'deep_query', session: SESSION, doc: DOC, what: 'input', of: track.sha256, entry: { step: entry.step, seq: entry.seq } })),
  ];
  const scenario: JsonObject = {
    evidence,
    sessions: { [SESSION]: { thread: 'thread-6519', name: 'Test agent: what a press added', process: { pid: 4100, start: 1_000 } } },
    processes: [{ pid: 1, ppid: 0, start: 0 }, { pid: 4100, ppid: 1, start: 1_000 }],
    panels: { p1: { rect: [0, 0, 640, 360] } },
    docs: { [DOC]: { panel: 'p1' } },
    clock: { refresh_hz: 120, lead: 1_411_200, check: 352_800 },
    display: [1600, 900],
    calls: calls.map((c, n) => ({ ...c, at: 1 + n * RATE * STEP })),
  };
  try {
    const ran = spawnSync(bin, ['run'], { cwd: REPO, env: { ...ENV, HOME: evidence }, input: `${JSON.stringify(scenario)}\n`, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024 });
    const line = ran.stdout.split('\n').find((l) => l.trim() !== '') ?? 'null';
    const replies = (JSON.parse(line) as JsonObject | null)?.['replies'];
    expect(Array.isArray(replies), `deep-show run answers each call: ${line.slice(0, 1500)} ${ran.stderr.slice(-1500)}`).toBe(true);
    const [present, , ...reads] = replies as JsonObject[];
    expect(present!['outcome'], `deep-show presents the platformer: ${shown(present)}`).toBe('presented');
    return reads;
  } finally {
    rmSync(evidence, { recursive: true, force: true });
  }
}
