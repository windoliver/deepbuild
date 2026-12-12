import { spawn, spawnSync, type ChildProcessWithoutNullStreams } from 'node:child_process';
import { copyFileSync } from 'node:fs';
import { createRequire, syncBuiltinESMExports } from 'node:module';
import { cpus } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';
import { expect } from 'vitest';

export type JsonValue = null | boolean | number | string | JsonValue[] | { [key: string]: JsonValue };
export type JsonObject = { [key: string]: JsonValue };

export const REPO = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
export const SIZE: [number, number] = [1936, 1584];
export const SUBJECT = 'subject';
export const STAND_IN = 'stand-in';
const SHOW = 'deep-show';
const SESSION = 'sess-alpha';
const UNIT_EV100 = -Math.log2(1.2);

export function isObject(v: JsonValue | undefined): v is JsonObject {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}
export const brief = (v: JsonValue | undefined, n = 1200): string => (JSON.stringify(v) ?? 'undefined').slice(0, n);
function obj(v: JsonValue | undefined, what: string): JsonObject {
  expect(isObject(v), `${what} is an object, got ${brief(v, 600)}`).toBe(true);
  return v as JsonObject;
}
function arr(v: JsonValue | undefined, what: string): JsonValue[] {
  expect(Array.isArray(v), `${what} is an array, got ${brief(v, 600)}`).toBe(true);
  return v as JsonValue[];
}

export function buildRelease(dir: string): { path: string; error: string } {
  const args = ['build', '--locked', '--release', '-p', SHOW, '--bin', SHOW];
  // deadline: a warm release build of deep-show takes a few minutes; past 12 the folder's 18-minute share is gone
  const r = spawnSync('cargo', args, { cwd: REPO, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, timeout: 720_000, killSignal: 'SIGKILL' });
  if (r.error) return { path: '', error: `cargo ${args.join(' ')} did not finish: ${r.error.message}` };
  if (r.status !== 0) return { path: '', error: `cargo ${args.join(' ')} exited ${r.status}: ${(r.stderr ?? '').slice(-4000)}` };
  const target = process.env['CARGO_TARGET_DIR'] ? resolve(REPO, process.env['CARGO_TARGET_DIR']) : join(REPO, 'target');
  const path = join(dir, SHOW);
  copyFileSync(join(target, 'release', SHOW), path);
  return { path, error: '' };
}

const ulid = (prefix: string, n: number): string => `${prefix}${String(n).padStart(26 - prefix.length, '0')}`;
export const docId = (n: number): string => ulid('01JB2513D', n);

const unlit = (v: number): JsonObject =>
  ({ kind: 'material@1', params: { base_color: [v, v, v, 1], unlit: true, alpha_mode: 'opaque', alpha: 1, double_sided: true } });
const box = (size: number, pos: [number, number, number], material: string, extra: JsonObject = {}): JsonObject =>
  ({ kind: 'mark.box@1', params: { size: [size, size, size] }, at: { pos }, material, ...extra });

export function frameFillingDoc(keep: string): JsonObject {
  const items: Record<string, JsonObject> = {
    cam: {
      kind: 'camera@1',
      params: { projection: 'perspective', target: [0, 1, 0], orbit: { azimuth: 0, elevation: 0 }, fov: 40, near: 0.05, far: 50, fit: { keep: [keep], fill: 1, pad: 0 }, exposure: UNIT_EV100 },
    },
    sky: { kind: 'sky@1', params: { top: [0, 0, 0, 1], low: [0, 0, 0, 1], ambient_top: [0, 0, 0], ambient_low: [0, 0, 0] } },
    'grey-mat': unlit(0.18),
    [SUBJECT]: box(0.2, [0, 1, 0], 'grey-mat'),
    [STAND_IN]: box(0.2, [0, 1, 0], 'grey-mat', { visible: false }),
  };
  let k = 0;
  const named: JsonObject = {};
  for (const [id, item] of Object.entries(items)) named[id] = { id, name: id, order: `a${String(k++).padStart(4, '0')}`, ...item };
  return {
    format: 1, profile: 'scene',
    title: 'A grey cube filling the frame',
    description: 'A grey cube the camera keeps, framed to fill the frame from top to bottom.',
    size: [...SIZE], camera: 'cam', requires: { modules: { scene3d: '^1' } }, items: named,
  };
}

const WORLD: JsonObject = {
  sessions: { [SESSION]: { thread: 'thread-alpha', name: 'Claude Code: the readings', process: { pid: 4100, start: 1_000 } } },
  processes: [{ pid: 1, ppid: 0, start: 0 }, { pid: 3000, ppid: 1, start: 100 }, { pid: 3001, ppid: 3000, start: 110 }, { pid: 4100, ppid: 3001, start: 1_000 }],
  panels: { main: { rect: [0, 0, 1280, 720] } },
};

export function renderBack(evidence: string, doc: string, document: JsonObject): JsonObject {
  return {
    evidence, ...WORLD,
    docs: { [doc]: { panel: 'main' } },
    claims: {},
    calls: [{ call: 'deep_show', session: SESSION, doc, document, t: '0s', size: [...SIZE], include: ['issues', 'pixels'] }],
  };
}

export function snapshotsOf(reply: JsonObject | undefined, what: string): JsonObject[] {
  const r = obj(reply, what);
  expect(r['outcome'], `${what} is presented: ${brief(r, 2000)}`).toBe('presented');
  return arr(r['snapshots'], `${what}: snapshots`).map((s, i) => obj(s, `${what}: snapshots[${i}]`));
}

export function hasReadings(snapshot: JsonObject): boolean {
  const l = snapshot['light'];
  return isObject(l) && ['clipped', 'crushed', 'key_ev'].every((k) => typeof l[k] === 'number' && Number.isFinite(l[k]));
}

export class Streamed {
  private readonly child: ChildProcessWithoutNullStreams;
  private readonly waiting: { done: (line: string) => void; failed: (error: Error) => void }[] = [];
  private ended = '';
  private stderr = '';
  constructor(bin: string) {
    this.child = spawn(bin, ['run'], { cwd: REPO, stdio: ['pipe', 'pipe', 'pipe'] });
    this.child.stderr.on('data', (chunk: Buffer) => { this.stderr = `${this.stderr}${chunk.toString()}`.slice(-3000); });
    createInterface({ input: this.child.stdout }).on('line', (line) => this.waiting.shift()?.done(line));
    this.child.stdin.on('error', (error) => this.end(`${SHOW} run's input closed: ${error.message}`));
    this.child.on('error', (error) => this.end(`${SHOW} run could not run: ${error.message}`));
    this.child.on('exit', (code, signal) => this.end(`${SHOW} run ended (${code ?? signal}) with an answer owed; stderr: ${this.stderr}`));
  }
  private end(why: string): void {
    if (!this.ended) this.ended = why;
    for (const w of this.waiting.splice(0)) w.failed(Error(this.ended));
  }
  async send(scenario: JsonObject): Promise<{ replies: JsonObject[]; ms: number }> {
    if (this.ended) throw Error(this.ended);
    const line = new Promise<string>((done, failed) => this.waiting.push({ done, failed }));
    const t0 = performance.now();
    this.child.stdin.write(`${JSON.stringify(scenario)}\n`);
    const text = await line;
    const ms = performance.now() - t0;
    const out = obj(JSON.parse(text) as JsonValue, `${SHOW} run (kept open): the answer`);
    expect(out['ok'], `${SHOW} run (kept open) answers the scenario: ${text.slice(0, 1500)}`).toBe(true);
    return { replies: arr(out['replies'], 'replies').map((r, i) => obj(r, `replies[${i}]`)), ms };
  }
  close(): void {
    this.child.stdin.end();
    if (this.child.pid !== undefined && this.child.exitCode === null && this.child.signalCode === null) {
      try { process.kill(this.child.pid, 'SIGKILL'); } catch { return; }
    }
  }
}

export const median = (xs: readonly number[]): number => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)] ?? NaN;

const os = createRequire(import.meta.url)('node:os') as { loadavg: () => number[] };
const kernelLoadavg = os.loadavg;
export const PINNED_LOAD = 4 * cpus().length + 1;
export function pinLoad(): void {
  os.loadavg = () => [PINNED_LOAD, PINNED_LOAD, PINNED_LOAD];
  syncBuiltinESMExports();
}
export const oneMinuteLoad = (): number => os.loadavg()[0] ?? NaN;
export const kernelLoad = (): number => kernelLoadavg()[0] ?? NaN;

export interface IdleMark { at: number; ticks: unknown }
export interface Verdict { status: string; reason?: string }
export interface Benchmark {
  fingerprint(): unknown;
  idleMark(): IdleMark;
  idleSince(mark: IdleMark): number | null;
  judgeLimit(input: { limit: number; runs: number[]; fingerprint: unknown; loads: { start: number; end: number }[]; idle: (number | null)[] }): Verdict;
}
export const benchmark = async (): Promise<Benchmark> => (await import(join(REPO, 'scripts', 'benchmark.mjs'))) as Benchmark;
