import { spawn, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { closeSync, existsSync, mkdirSync, mkdtempSync, openSync, readFileSync, rmSync, writeFileSync, writeSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export type Json = null | boolean | number | string | Json[] | { [key: string]: Json };
type JsonObject = { [key: string]: Json };

export const REPO = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
export const BASE = '8bb1ff2e8';
const DOC = join(REPO, 'docs', 'spikes', '3031', 'fixtures', 'every-pass-plus.json');
export const LOOK = join(REPO, 'docs', 'spikes', '3031', 'fixtures', 'every-pass-plus.look.json');
const SIZE: [number, number] = [3456, 2234];
const FPS = 5;
export const COUNTED_FRAMES = 300;
const CHUNK = 25;
const PARALLEL = 3;
export const TIMED_FRAMES = 25;
export const WARM_FRAMES = 5;
export const GEOMETRY_PASS = 'scene3d.geometry';
const SESSION = 'sess-3507';
const DOC_ID = `01JB3507R4688${'0'.repeat(12)}1`;
const LICENSE: JsonObject = { id: 'CC0-1.0', terms: 'https://creativecommons.org/publicdomain/zero/1.0/legalcode', shareable: true, credit: 'Made by this suite' };

export class Inconclusive extends Error {}
const blocked = (text: string): Error => Error(`BLOCKED: ${text}; this is not a pass`);

export class Clock {
  private readonly until: number;
  constructor(ms: number) {
    this.until = Date.now() + ms;
  }
  left(what: string): number {
    const ms = this.until - Date.now();
    if (ms < 30_000) throw new Inconclusive(`${what} wasn't started: this folder's time left ${Math.max(0, Math.round(ms / 1000))} s`);
    return ms;
  }
}

export const isObject = (v: Json | undefined): v is JsonObject => typeof v === 'object' && v !== null && !Array.isArray(v);
export const brief = (v: Json | undefined, n = 1500): string => (JSON.stringify(v) ?? 'undefined').slice(0, n);

function parsed(text: string, what: string): Json {
  try {
    return JSON.parse(text) as Json;
  } catch (error) {
    throw blocked(`${what} isn't JSON (${(error as Error).message}): ${text.slice(0, 800)}`);
  }
}

function median(values: readonly number[]): number {
  const s = [...values].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m]! : (s[m - 1]! + s[m]!) / 2;
}

const target = (): string => {
  const set = process.env['CARGO_TARGET_DIR'];
  return set ? resolve(REPO, set) : join(REPO, 'target');
};
const work = (): string => join(target(), 'acceptance', '3507-redraft-4688');

function childEnv(extra: NodeJS.ProcessEnv = {}): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = {};
  for (const [k, v] of Object.entries(process.env)) {
    if (k.startsWith('CLAUDE') || k.startsWith('CODEX') || k.startsWith('DEEP_') || k.startsWith('GIT_') || k === 'AI_AGENT' || k === 'NODE_OPTIONS') continue;
    env[k] = v;
  }
  return { ...env, ...extra };
}
const buildEnv = (extra: NodeJS.ProcessEnv = {}): NodeJS.ProcessEnv => childEnv({ CARGO_INCREMENTAL: process.env['CARGO_INCREMENTAL'] ?? '0', ...extra });

interface Ran { status: number | null; stdout: string; stderr: string }

function run(bin: string, args: string[], cwd: string, env: NodeJS.ProcessEnv, input: string, clock: Clock, what: string): Ran {
  const ms = clock.left(what);
  const r = spawnSync(bin, args, {
    cwd,
    env,
    input,
    encoding: 'utf8',
    maxBuffer: 1 << 30,
    killSignal: 'SIGKILL',
    // deadline: a child may take what is left of this folder's time, and is stopped there
    timeout: ms,
  });
  if (r.error && (r.error as NodeJS.ErrnoException).code === 'ETIMEDOUT') throw new Inconclusive(`${what} hadn't ended after ${Math.round(ms / 1000)} s, the rest of this folder's time, and was stopped`);
  if (r.error) throw blocked(`${what} could not run: ${r.error.message}`);
  return { status: r.status, stdout: r.stdout ?? '', stderr: r.stderr ?? '' };
}

function runAsync(bin: string, args: string[], input: string, clock: Clock, what: string): Promise<Ran> {
  const ms = clock.left(what);
  return new Promise((done, fail) => {
    const proc = spawn(bin, args, {
      cwd: REPO,
      env: childEnv(),
      stdio: ['pipe', 'pipe', 'pipe'],
      killSignal: 'SIGKILL',
      // deadline: a child may take what is left of this folder's time, and is stopped there
      timeout: ms,
    });
    const out: Buffer[] = [];
    let err = '';
    proc.stdout.on('data', (d: Buffer) => out.push(d));
    proc.stderr.setEncoding('utf8').on('data', (d: string) => { err = (err + d).slice(-4000); });
    proc.stdin.on('error', () => undefined);
    proc.once('error', (error) => fail(blocked(`${what} could not run: ${error.message}`)));
    proc.once('close', (status, signal) => {
      if (signal === 'SIGKILL') fail(new Inconclusive(`${what} hadn't ended after ${Math.round(ms / 1000)} s, the rest of this folder's time, and was stopped`));
      else done({ status, stdout: Buffer.concat(out).toString('utf8'), stderr: err });
    });
    proc.stdin.end(input);
  });
}

const quiet = (stderr: string): string => stderr.split('\n').filter((l) => !/Blocking waiting|Compiling|Finished|Downloaded|Downloading|Locking|Updating/.test(l)).join('\n').slice(-3000);

function found(path: string, what: string): string {
  if (!existsSync(path)) throw blocked(`${what} is missing after its build: ${path}`);
  return path;
}

export interface Built { show: string; gpu: string }

function built(cwd: string, dir: string, clock: Clock, what: string): Built {
  const args = ['build', '--locked', '--release', '--bin', 'deep-show', '--bin', 'deep-gpu'];
  const r = run('cargo', args, cwd, buildEnv({ CARGO_TARGET_DIR: dir }), '', clock, what);
  if (r.status !== 0) throw blocked(`${what} doesn't build (cargo ${args.join(' ')}): ${quiet(r.stderr)}`);
  return { show: found(join(dir, 'release', 'deep-show'), what), gpu: found(join(dir, 'release', 'deep-gpu'), what) };
}

export const ownBuilt = (clock: Clock): Built => built(REPO, target(), clock, 'this checkout\'s deep-show and deep-gpu, in release');

function cargoConfigAbove(path: string): string | null {
  const home = resolve(process.env['CARGO_HOME'] ?? join(homedir(), '.cargo'));
  for (let dir = dirname(path); ; dir = dirname(dir)) {
    const config = [join(dir, '.cargo', 'config.toml'), join(dir, '.cargo', 'config')].find((f) => existsSync(f));
    if (config && resolve(dir, '.cargo') !== home) return config;
    if (dirname(dir) === dir) return null;
  }
}

function blob(spec: string, clock: Clock, what: string): Buffer | null {
  const ms = clock.left(what);
  // deadline: a child may take what is left of this folder's time, and is stopped there
  const r = spawnSync('git', ['-C', REPO, 'cat-file', 'blob', spec], { env: childEnv(), maxBuffer: 1 << 30, killSignal: 'SIGKILL', timeout: ms });
  if (r.error && (r.error as NodeJS.ErrnoException).code === 'ETIMEDOUT') throw new Inconclusive(`${what} hadn't ended after ${Math.round(ms / 1000)} s, the rest of this folder's time, and was stopped`);
  if (r.error) throw blocked(`${what} could not run: ${r.error.message}`);
  return r.status === 0 ? r.stdout : null;
}

function layPlayers(path: string, clock: Clock): void {
  const record = parsed(readFileSync(join(path, 'crates', 'deep-player', 'web', 'dist', 'sets.json'), 'utf8'), 'the merge base\'s player sets.json');
  const sets = isObject(record) ? record['sets'] : undefined;
  if (!isObject(sets)) throw blocked(`the merge base's player sets.json names no sets: ${brief(record, 400)}`);
  for (const [set, entry] of Object.entries(sets)) {
    for (const part of ['wasm', 'glue']) {
      const file = isObject(entry) ? entry[part] : undefined;
      const at = isObject(file) ? file['path'] : undefined;
      const sha = isObject(file) ? file['sha256'] : undefined;
      const commit = isObject(file) ? file['commit'] : undefined;
      if (typeof at !== 'string' || typeof sha !== 'string' || typeof commit !== 'string') throw blocked(`the merge base's player set ${set} names no ${part} file: ${brief(entry, 400)}`);
      const bytes = blob(`${commit}:${at}`, clock, `git cat-file of the merge base's player set ${set} ${part}`);
      if (bytes === null) throw blocked(`the merge base's player set ${set} ${part} (${at} at ${commit}) isn't in this checkout; fetch it with git fetch origin refs/player/${set}:refs/player/${set}`);
      const got = createHash('sha256').update(bytes).digest('hex');
      if (got !== sha) throw blocked(`the merge base's player set ${set} ${part} at ${commit} has sha256 ${got}, and its sets.json names ${sha}`);
      mkdirSync(dirname(join(path, at)), { recursive: true });
      writeFileSync(join(path, at), bytes);
    }
  }
}

export function baseBuilt(clock: Clock): Built {
  const rev = run('git', ['-C', REPO, 'rev-parse', '--verify', `${BASE}^{commit}`], REPO, childEnv(), '', clock, 'git rev-parse of the merge base');
  const commit = rev.stdout.trim();
  if (rev.status !== 0 || !/^[0-9a-f]{40}$/.test(commit)) throw blocked(`git can't name the merge base ${BASE} in this checkout: ${rev.stderr.slice(-800)}`);
  const path = join(tmpdir(), `deep-3507-r4688-base-${commit.slice(0, 12)}`);
  const inherited = cargoConfigAbove(path);
  if (inherited !== null) throw blocked(`the merge base's export at ${path} would build under ${inherited}, a cargo config from outside it, and not as the merge base builds; set TMPDIR to a folder no checkout holds`);
  if (!existsSync(join(path, '.exported')) || readFileSync(join(path, '.exported'), 'utf8') !== commit) {
    rmSync(path, { recursive: true, force: true });
    mkdirSync(path, { recursive: true });
    const tar = `${path}.tar`;
    try {
      const a = run('git', ['-C', REPO, 'archive', '--format=tar', '-o', tar, commit], REPO, childEnv(), '', clock, `git archive of the merge base ${BASE}`);
      if (a.status !== 0) throw blocked(`git archive ${commit} failed: ${a.stderr.slice(-800)}`);
      const x = run('tar', ['-xf', tar, '-C', path], REPO, childEnv(), '', clock, 'unpacking the merge base');
      if (x.status !== 0) throw blocked(`unpacking the merge base ${commit} failed: ${x.stderr.slice(-800)}`);
    } finally {
      rmSync(tar, { force: true });
    }
    layPlayers(path, clock);
    writeFileSync(join(path, '.exported'), commit);
  }
  return built(path, join(work(), 'base-target'), clock, `the merge base's (${commit.slice(0, 12)}) deep-show and deep-gpu, in release`);
}

const LEASE = (): string => join(homedir(), '.cache', 'deepbuild-gpu', 'lease');
function leaseHolder(): number | null {
  try {
    const pid = Number(readFileSync(LEASE(), 'utf8').trim());
    return Number.isSafeInteger(pid) && pid > 0 ? pid : null;
  } catch {
    return null;
  }
}
function alive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    return (error as NodeJS.ErrnoException).code === 'EPERM';
  }
}

export async function underLease<T>(what: string, body: () => Promise<T>): Promise<T> {
  const by = leaseHolder();
  if (by !== null && by !== process.pid && alive(by)) throw blocked(`${what} draws under the machine's GPU lease, and process ${by} holds it; nothing was drawn`);
  mkdirSync(dirname(LEASE()), { recursive: true });
  rmSync(LEASE(), { force: true });
  try {
    const fd = openSync(LEASE(), 'wx');
    writeSync(fd, String(process.pid));
    closeSync(fd);
  } catch (error) {
    throw blocked(`${what}: the machine's GPU lease couldn't be taken (${(error as Error).message})`);
  }
  try {
    const result = await body();
    if (leaseHolder() !== process.pid) throw blocked(`${what}: the machine's GPU lease was taken from this run while it drew`);
    return result;
  } finally {
    if (leaseHolder() === process.pid) rmSync(LEASE(), { force: true });
  }
}

export interface Counted { frames: number; count: number; least: number; most: number }

const at = (k: number): string => (k % FPS === 0 ? `${k / FPS}s` : `${Math.floor(k / FPS)}.${(k % FPS) * (10 / FPS)}s`);

function scenario(evidence: string, look: string, frames: number[]): JsonObject {
  const document = { ...(parsed(readFileSync(DOC, 'utf8'), 'the every-pass fixture') as JsonObject), look: { asset: 'scene-3031@1' }, assets: { 'scene-3031': { sha256: look, license: LICENSE } } };
  const calls: JsonObject[] = [
    { call: 'deep_show', session: SESSION, doc: DOC_ID, document, t: '0s', size: [...SIZE], include: ['issues'] },
    ...frames.map((k): JsonObject => ({ call: 'deep_show', session: SESSION, doc: DOC_ID, mode: 'overdraw', t: at(k), size: [...SIZE] })),
  ];
  return {
    evidence,
    sessions: { [SESSION]: { thread: 'thread-3507', name: 'Test agent: the geometry pass\'s count', process: { pid: 4100, start: 1_000 } } },
    panels: { p1: { rect: [0, 0, 1280, 800] } },
    docs: { [DOC_ID]: { panel: 'p1' } },
    calls,
  };
}

async function chunk(bin: string, frames: number[], clock: Clock, what: string): Promise<number[]> {
  const evidence = mkdtempSync(join(tmpdir(), 'deep-3507-r4688-evidence-'));
  try {
    const bytes = readFileSync(LOOK);
    const sha = createHash('sha256').update(bytes).digest('hex');
    mkdirSync(join(evidence, sha.slice(0, 2)), { recursive: true });
    writeFileSync(join(evidence, sha.slice(0, 2), sha.slice(2)), bytes);
    const shown = `${what}, frames ${frames[0]} to ${frames.at(-1)}`;
    const ran = await runAsync(bin, ['run'], `${JSON.stringify(scenario(evidence, sha, frames))}\n`, clock, shown);
    if (ran.status !== 0) throw blocked(`${shown}: deep-show run exited ${String(ran.status)}: ${ran.stdout.slice(0, 800)} ${ran.stderr.slice(-1500)}`);
    const lines = ran.stdout.split('\n').filter((l) => l.trim() !== '');
    if (lines.length !== 1) throw blocked(`${shown}: deep-show run printed ${lines.length} lines, not one answer`);
    const answer = parsed(lines[0]!, `${shown}'s answer`);
    if (!isObject(answer) || answer['ok'] !== true) throw blocked(`${shown}: deep-show run refused the scenario: ${brief(answer)}`);
    const replies = answer['replies'];
    if (!Array.isArray(replies) || replies.length !== frames.length + 1) throw blocked(`${shown}: ${Array.isArray(replies) ? replies.length : 'no'} replies to ${frames.length + 1} calls`);
    const shownDoc = replies[0];
    if (!isObject(shownDoc) || shownDoc['outcome'] !== 'presented') throw blocked(`${shown}: the fixture wasn't presented: ${brief(shownDoc)}`);
    return frames.map((k, i) => {
      const reply = replies[i + 1];
      if (!isObject(reply) || reply['outcome'] !== 'presented') throw blocked(`${shown}: frame ${k}'s overdraw view didn't draw: ${brief(reply)}`);
      const drawn = reply['drawn'];
      const row = Array.isArray(drawn) ? drawn.find((r) => isObject(r) && r['id'] === 'frame' && r['what'] === 'overdraw') : undefined;
      const s = isObject(row) ? row['shaded'] : undefined;
      const c = isObject(row) ? row['covered'] : undefined;
      if (typeof s !== 'number' || typeof c !== 'number' || !Number.isFinite(s) || !Number.isFinite(c) || s < 0 || c <= 0) throw blocked(`${shown}: frame ${k} (${at(k)}) has no count of what the geometry pass shades over what an opaque solid covers: ${brief(row ?? null, 400)}${typeof reply['next'] === 'string' ? ' (its readings run on past one page)' : ''}`);
      return s / c;
    });
  } finally {
    rmSync(evidence, { recursive: true, force: true });
  }
}

export async function count(bin: string, clock: Clock, what: string): Promise<Counted> {
  const chunks: number[][] = [];
  for (let k = 0; k < COUNTED_FRAMES; k += CHUNK) chunks.push(Array.from({ length: Math.min(CHUNK, COUNTED_FRAMES - k) }, (_, i) => k + i));
  const each: number[] = [];
  for (let i = 0; i < chunks.length; i += PARALLEL) {
    const read = await Promise.all(chunks.slice(i, i + PARALLEL).map((frames) => chunk(bin, frames, clock, what)));
    for (const r of read) each.push(...r);
  }
  return { frames: each.length, count: each.reduce((a, b) => a + b, 0) / each.length, least: Math.min(...each), most: Math.max(...each) };
}

export function geometryP50(bin: string, look: Json, clock: Clock, what: string): number {
  const out = mkdtempSync(join(tmpdir(), 'deep-3507-r4688-time-'));
  try {
    const call = { call: 'view3d', look, doc: DOC, size: SIZE, fps: FPS, frames: TIMED_FRAMES, timings: true };
    const ran = run(bin, ['run'], REPO, childEnv(), `${JSON.stringify({ out, calls: [call] })}\n`, clock, what);
    if (ran.status !== 0) throw blocked(`${what} exited ${String(ran.status)}: ${ran.stdout.slice(0, 800)} ${ran.stderr.slice(-1500)}`);
    const lines = ran.stdout.split('\n').filter((l) => l.trim() !== '');
    if (lines.length !== 1) throw blocked(`${what} printed ${lines.length} lines, not one answer`);
    const answer = parsed(lines[0]!, `${what}'s answer`);
    if (!isObject(answer) || answer['ok'] !== true) throw blocked(`${what} refused the call: ${brief(answer)}`);
    const replies = answer['replies'];
    const reply = Array.isArray(replies) ? replies[0] : undefined;
    if (!isObject(reply) || reply['code'] !== undefined) throw blocked(`${what} refused the view: ${brief(reply)}`);
    const frames = reply['frames'];
    if (!Array.isArray(frames) || frames.length !== TIMED_FRAMES) throw blocked(`${what} drew ${Array.isArray(frames) ? frames.length : 'no'} frames, not ${TIMED_FRAMES}`);
    const ms = frames.slice(WARM_FRAMES).map((frame, k) => {
      const passes = isObject(frame) ? frame['passes_ms'] : undefined;
      const v = isObject(passes) ? passes[GEOMETRY_PASS] : undefined;
      if (typeof v !== 'number' || !Number.isFinite(v) || v <= 0) throw blocked(`${what}: frame ${k + WARM_FRAMES} has no ${GEOMETRY_PASS} time: ${brief(passes ?? null, 600)}`);
      return v;
    });
    return median(ms);
  } finally {
    rmSync(out, { recursive: true, force: true });
  }
}
