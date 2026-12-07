import { spawn, spawnSync, type ChildProcessWithoutNullStreams } from 'node:child_process';
import { copyFileSync, existsSync } from 'node:fs';
import { delimiter, dirname, join, resolve } from 'node:path';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';
import { expect } from 'vitest';

export type JsonValue = null | boolean | number | string | JsonValue[] | { [key: string]: JsonValue };
export type JsonObject = { [key: string]: JsonValue };

const HERE = dirname(fileURLToPath(import.meta.url));
export const REPO = join(HERE, '..', '..', '..');
const SHOW = 'deep-show';
const RUSTUP_BIN = '/opt/homebrew/opt/rustup/bin';
const MIB = 1024 * 1024;
export const BUILD_MS = 900_000;

export const isObject = (v: JsonValue | undefined): v is JsonObject => typeof v === 'object' && v !== null && !Array.isArray(v);
export const brief = (v: JsonValue | undefined, n = 1500): string => (JSON.stringify(v) ?? 'undefined').slice(0, n);
export function obj(v: JsonValue | undefined, what: string): JsonObject {
  expect(isObject(v), `${what} is an object, got ${brief(v, 600)}`).toBe(true);
  return v as JsonObject;
}
export function arr(v: JsonValue | undefined, what: string): JsonValue[] {
  expect(Array.isArray(v), `${what} is an array, got ${brief(v, 600)}`).toBe(true);
  return v as JsonValue[];
}

const targetDir = (): string => (process.env['CARGO_TARGET_DIR'] ? resolve(REPO, process.env['CARGO_TARGET_DIR']) : join(REPO, 'target'));
export const RELEASE_ARGS = ['build', '--locked', '--release', '-p', SHOW, '--bin', SHOW];

export function releaseShow(into: string): { path: string; error: string } {
  const env = { ...process.env, ...(existsSync(RUSTUP_BIN) ? { PATH: `${RUSTUP_BIN}${delimiter}${process.env['PATH'] ?? ''}` } : {}) };
  const r = spawnSync('cargo', RELEASE_ARGS, {
    cwd: REPO,
    env,
    encoding: 'utf8',
    maxBuffer: 64 * MIB,
    killSignal: 'SIGKILL',
    // deadline: a release build of deep-show that hangs fails here instead of holding the lane
    timeout: BUILD_MS,
  });
  if (r.error) return { path: '', error: `cargo ${RELEASE_ARGS.join(' ')} could not run: ${r.error.message}` };
  if (r.status !== 0) {
    const lines = (r.stderr ?? '').split('\n').filter((l) => !/Blocking waiting|Compiling|Finished|Downloaded|Downloading|Updating|Locking/.test(l));
    return { path: '', error: `cargo ${RELEASE_ARGS.join(' ')} exited ${String(r.status)}:\n${lines.join('\n').slice(-4000)}` };
  }
  const path = join(into, `${SHOW}-release`);
  copyFileSync(join(targetDir(), 'release', SHOW), path);
  return { path, error: '' };
}

export class Streamed {
  private child: ChildProcessWithoutNullStreams;
  private early: string[] = [];
  private waiting: ((line: string | null) => void)[] = [];
  private ended = false;
  private stderr = '';
  constructor(bin: string) {
    this.child = spawn(bin, ['run'], { cwd: REPO, stdio: ['pipe', 'pipe', 'pipe'] });
    const lines = createInterface({ input: this.child.stdout });
    lines.on('line', (line) => { const w = this.waiting.shift(); if (w) w(line); else this.early.push(line); });
    lines.on('close', () => { this.ended = true; for (const w of this.waiting.splice(0)) w(null); });
    this.child.stderr.on('data', (d: Buffer) => { this.stderr = (this.stderr + d.toString()).slice(-3000); });
    this.child.stdin.on('error', () => undefined);
  }
  async send(scenario: JsonObject): Promise<{ replies: JsonObject[]; ms: number }> {
    const first = this.early.shift();
    const line = first !== undefined ? Promise.resolve(first)
      : this.ended ? Promise.resolve(null) : new Promise<string | null>((done) => this.waiting.push(done));
    const t0 = performance.now();
    if (!this.ended) this.child.stdin.write(`${JSON.stringify(scenario)}\n`);
    const text = await line;
    const ms = performance.now() - t0;
    if (text === null) throw Error(`${SHOW} run, kept open, ended before it answered (exit ${String(this.child.exitCode)}): ${this.stderr}`);
    const out = obj(JSON.parse(text) as JsonValue, `${SHOW} run: the answer`);
    expect(out['ok'], `${SHOW} run answers the scenario: ${text.slice(0, 1500)}`).toBe(true);
    const replies = arr(out['replies'], `${SHOW} run: replies`).map((r, i) => obj(r, `replies[${i}]`));
    return { replies, ms };
  }
  close(): void {
    this.child.stdin.end();
    if (this.child.pid !== undefined && this.child.exitCode === null && this.child.signalCode === null) {
      try { process.kill(this.child.pid, 'SIGKILL'); } catch { return; }
    }
  }
}

export const FRAME: [number, number] = [1936, 1584];
export const SUBJECT = 'card';
export const STAND_IN = 'stand-in';
const SIDE = FRAME[1] / FRAME[0];
const GREY = 0.18;
const EV100 = 1 - Math.log2(1.2);

const SESSION = 'sess-alpha';
const WORLD: JsonObject = {
  sessions: { [SESSION]: { thread: 'thread-alpha', name: 'Claude Code: light readings', process: { pid: 4100, start: 1_000 } } },
  processes: [{ pid: 1, ppid: 0, start: 0 }, { pid: 3000, ppid: 1, start: 100 }, { pid: 3001, ppid: 3000, start: 110 }, { pid: 4100, ppid: 3001, start: 1_000 }],
  panels: { main: { rect: [0, 0, 1280, 720] } },
};
export const docId = (n: number): string => `01JB1939D${String(n).padStart(17, '0')}`;

export function scenarioOf(evidence: string, doc: string, document: JsonObject): JsonObject {
  return {
    evidence, ...WORLD,
    docs: { [doc]: { panel: 'main' } },
    claims: {},
    calls: [{ call: 'deep_show', session: SESSION, doc, document, t: '0s', size: [...FRAME], include: ['issues', 'pixels'] }],
  };
}

const unlit = (v: number): JsonObject =>
  ({ kind: 'material@1', params: { base_color: [v, v, v, 1], unlit: true, alpha_mode: 'opaque', alpha: 1, double_sided: true } });
const card = (extra: JsonObject = {}): JsonObject =>
  ({ kind: 'mark.box@1', params: { size: [SIDE, SIDE, 0.05] }, at: { pos: [0, 1, 0] }, material: 'grey-mat', ...extra });

export function cardDoc(keep: string): JsonObject {
  const items: Record<string, JsonObject> = {
    cam: { kind: 'camera@1', params: { projection: 'orthographic', target: [0, 1, 0], orbit: { azimuth: 0, elevation: 0 }, near: 0.05, far: 50, fit: { keep: [keep], fill: 1, pad: 0 }, exposure: EV100 } },
    sky: { kind: 'sky@1', params: { top: [0, 0, 0, 1], low: [0, 0, 0, 1], ambient_top: [0, 0, 0], ambient_low: [0, 0, 0] } },
    'grey-mat': unlit(GREY),
    [SUBJECT]: card(),
    [STAND_IN]: card({ visible: false }),
  };
  const named: JsonObject = {};
  Object.entries(items).forEach(([id, item], k) => { named[id] = { id, name: id, order: `a${String(k).padStart(4, '0')}`, ...item }; });
  return {
    format: 1, profile: 'scene',
    title: 'A grey card filling the frame',
    description: keep === SUBJECT
      ? 'A middle grey card the camera keeps, framed to the height of the frame.'
      : 'A middle grey card beside a hidden stand-in the camera keeps, framed to the height of the frame.',
    size: [...FRAME], camera: 'cam', requires: { modules: { scene3d: '^1' } }, items: named,
  };
}

export type Light = { clipped: number; crushed: number; key_ev: number };
const KEYS = ['clipped', 'crushed', 'key_ev'] as const;

export function lightOf(snapshot: JsonObject): Light | null {
  const l = snapshot['light'];
  if (!isObject(l)) return null;
  const [clipped, crushed, keyEv] = KEYS.map((k) => l[k]);
  if (typeof clipped !== 'number' || typeof crushed !== 'number' || typeof keyEv !== 'number') return null;
  if (![clipped, crushed, keyEv].every(Number.isFinite)) return null;
  return { clipped, crushed, key_ev: keyEv };
}

export function oneSnapshot(reply: JsonObject | undefined, what: string): JsonObject {
  const r = obj(reply, what);
  expect(r['outcome'], `${what} is presented: ${brief(r, 2000)}`).toBe('presented');
  const snaps = arr(r['snapshots'], `${what}: snapshots`).map((s, i) => obj(s, `${what}: snapshots[${i}]`));
  expect(snaps.map((s) => [s['w'], s['h']]), `${what} returns one snapshot of ${FRAME[0]} × ${FRAME[1]} px`).toEqual([[FRAME[0], FRAME[1]]]);
  return snaps[0]!;
}

export const median = (xs: readonly number[]): number => {
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m]! : (s[m - 1]! + s[m]!) / 2;
};

export interface IdleMark { at: number; ticks: unknown }
export interface Load { start: number; end: number }
export interface Verdict { status: string; reason?: string; margin?: number }
export interface Bench {
  fingerprint(): JsonObject;
  idleMark(): IdleMark;
  idleSince(mark: IdleMark): number | null;
  judgeLimit(input: { limit: number; runs: number[]; fingerprint: JsonObject; loads: Load[]; idle: (number | null)[] }): Verdict;
}
export const loadBench = async (): Promise<Bench> => (await import(join(REPO, 'scripts', 'benchmark.mjs'))) as Bench;
