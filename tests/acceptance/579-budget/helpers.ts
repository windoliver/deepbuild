import { spawn, spawnSync, type ChildProcessWithoutNullStreams } from 'node:child_process';
import { copyFileSync, lstatSync, mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, expect } from 'vitest';
import { REPO, TARGET, cargoError, obj, show, type JsonObject, type JsonValue } from '../2009/helpers.ts';
import { rng } from '../1918/helpers.ts';
import { lab } from '../522/helpers.ts';

export { caught, none, obj, show, type JsonObject, type JsonValue } from '../2009/helpers.ts';
export { rng, useTemp } from '../1918/helpers.ts';

export const CRITERIA = {
  1: '#579.66c52068',
  2: '#579.f1654c5c',
  5: '#579.58cfb4d4',
} as const;

export const TIMEOUT = 3_600_000;
export const MB = 1_000_000;
export const GB = 1_000_000_000;
export const FLOOR = 2 * GB;
export const SPAN_STEPS = 7200;
export const SPAN_FRAMES = 3600;
export const BAKE_KIND = 'physics.bake';
export const LIGHT_KIND = 'light.irradiance';

export const REMOVES_CURRENT = 'test-cache-removes-current';
export const REMOVES_JOB_OUTPUT = 'test-cache-removes-job-output';

export function inconclusive(why: string): never {
  throw Error(`INCONCLUSIVE: ${why}; this is not a pass`);
}

export interface Bins { bin: (feature?: string) => string }

export function useBins(features: ReadonlyArray<string | undefined>): Bins {
  let dir = '';
  const made = new Map<string, { bin: string; error: string }>();
  beforeAll(() => {
    dir = mkdtempSync(join(tmpdir(), 'deep-579-budget-bins-'));
    for (const feature of features) {
      const name = feature ?? 'clean';
      const args = ['build', '--locked', '-p', 'deep-physics-rapier', '--bin', 'deep-physics', ...(feature ? ['--features', feature] : [])];
      const error = cargoError(args);
      const bin = join(dir, `deep-physics-${name}`);
      if (error === '') copyFileSync(join(TARGET, 'debug', 'deep-physics'), bin);
      made.set(name, { bin, error: error === '' ? '' : `${args.join(' ')}: ${error}` });
    }
  }, TIMEOUT * Math.max(1, features.length));
  afterAll(() => { if (dir) rmSync(dir, { recursive: true, force: true }); dir = ''; });
  return {
    bin(feature?: string): string {
      const entry = made.get(feature ?? 'clean');
      if (!entry) throw Error(`the file didn't list the build ${feature ?? 'clean'} in useBins`);
      expect(entry.error, `deep-physics builds${feature ? ` with --features ${feature}` : ''}`).toBe('');
      return entry.bin;
    },
  };
}

export function ask(bin: string, calls: JsonObject[]): JsonObject[] {
  const run = spawnSync(bin, [], { cwd: REPO, input: `${calls.map((c) => JSON.stringify(c)).join('\n')}\n`, encoding: 'utf8', maxBuffer: 1024 * MB, timeout: TIMEOUT - 300_000, killSignal: 'SIGKILL' });
  expect(run.error?.message ?? '', 'deep-physics ran and finished in time').toBe('');
  expect(run.status, `deep-physics exits 0; stderr: ${(run.stderr ?? '').slice(-1500)}`).toBe(0);
  const lines = (run.stdout ?? '').split('\n').filter((l) => l !== '');
  expect(lines.length, 'deep-physics answers one reply per call').toBe(calls.length);
  return lines.map((l, i) => obj(JSON.parse(l) as JsonValue, `reply ${i} to ${show(calls[i]).slice(0, 160)}`));
}

export interface Session { call: (c: JsonObject) => Promise<JsonObject>; stop: () => void }

export function session(bin: string): Session {
  const child: ChildProcessWithoutNullStreams = spawn(bin, [], { cwd: REPO, stdio: ['pipe', 'pipe', 'pipe'] });
  if (child.pid === undefined) throw Error('deep-physics did not start');
  const pid = child.pid;
  let buffer = '';
  let stderr = '';
  const waiting: ((line: string) => void)[] = [];
  child.stdout.setEncoding('utf8');
  child.stdout.on('data', (d: string) => {
    buffer += d;
    let nl: number;
    while ((nl = buffer.indexOf('\n')) >= 0) {
      const line = buffer.slice(0, nl);
      buffer = buffer.slice(nl + 1);
      waiting.shift()?.(line);
    }
  });
  child.stderr.setEncoding('utf8');
  child.stderr.on('data', (d: string) => { stderr += d; });
  child.stdin.on('error', () => {});
  const exited = new Promise<string>((res) => child.once('exit', (code) => res(JSON.stringify({ ok: false, code: 'exited', status: code, stderr: stderr.slice(-1500) }))));
  return {
    call: async (c) => {
      const got = new Promise<string>((res) => waiting.push(res));
      child.stdin.write(`${JSON.stringify(c)}\n`);
      const text = await Promise.race([got, exited]);
      let parsed: JsonValue;
      try { parsed = JSON.parse(text) as JsonValue; } catch { parsed = text; }
      return obj(parsed, `the reply to ${show(c).slice(0, 160)}`);
    },
    stop: () => { if (child.exitCode === null) { try { process.kill(pid, 'SIGKILL'); } catch { return; } } },
  };
}

export function revision(r: number): JsonObject {
  const w = lab();
  const bodies = obj(w['bodies'], 'the lab: bodies');
  const ball = obj(bodies['ball'], 'the lab: ball');
  return { ...w, bodies: { ...bodies, ball: { ...ball, velocity: { linear: [6 + 0.05 * r, 3, 0.4] } } } };
}

export const bakeCall = (r: number, store: string, extra: JsonObject = {}): JsonObject =>
  ({ call: 'bake', world: revision(r), track: [], steps: SPAN_STEPS, store, ...extra });
export const seekCall = (r: number, store: string, frame: number, extra: JsonObject = {}): JsonObject =>
  ({ call: 'seek', world: revision(r), track: [], steps: SPAN_STEPS, store, frame, ...extra });
export const cacheCall = (store: string): JsonObject => ({ call: 'cache', store });

export function diskBytes(dir: string): number {
  let total = 0;
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    const st = lstatSync(path);
    total += st.isDirectory() ? diskBytes(path) : Math.max(st.size, st.blocks * 512);
  }
  return total;
}

export function keysListed(reply: JsonObject): string[] {
  expect(reply['ok'], `the cache listing answers: ${show(reply)}`).toBe(true);
  const entries = reply['entries'];
  expect(Array.isArray(entries), `the cache listing has entries: ${show(reply)}`).toBe(true);
  return (entries as JsonValue[]).map((e) => String(obj(e, 'a cache entry')['key'])).sort();
}

export function removedKeys(reply: JsonObject): string[] {
  const removed = reply['removed'];
  expect(Array.isArray(removed), `the write names what it removed: ${show(reply)}`).toBe(true);
  return (removed as JsonValue[]).map((e) => String(obj(e, 'a removed entry')['key']));
}

export interface Held { bytes: number; tick: number; names: Set<string>; job: boolean }

export class LeastRecentlyRead {
  readonly entries = new Map<number, Held>();
  private tick = 0;
  constructor(private readonly room: number) {}
  total(): number { return [...this.entries.values()].reduce((s, e) => s + e.bytes, 0); }
  read(r: number): void { const e = this.entries.get(r); if (e) e.tick = ++this.tick; }
  write(r: number, bytes: number, names: readonly string[], job = false): { removed: number[]; written: boolean } {
    if (names.includes('revision')) for (const e of this.entries.values()) e.names.delete('revision');
    const removed: number[] = [];
    while (this.total() + bytes > this.room) {
      const next = [...this.entries.entries()].filter(([, e]) => e.names.size === 0 && !e.job).sort((a, b) => a[1].tick - b[1].tick)[0];
      if (!next) return { removed, written: false };
      this.entries.delete(next[0]);
      removed.push(next[0]);
    }
    this.entries.set(r, { bytes, tick: ++this.tick, names: new Set(names), job });
    return { removed, written: true };
  }
  present(): number[] { return [...this.entries.keys()]; }
}

export function currentSeekFailures(reply: JsonObject, key: string): string[] {
  if (reply['ok'] !== true) return [`the seek of the current revision's bake ${key} failed: ${show(reply)}`];
  if (reply['simulated'] !== false) return [`the seek of the current revision's bake ${key} simulated again (simulated: ${show(reply['simulated'])}); the manifest removed the bake the current revision names`];
  return [];
}

export function jobOutputFailures(listing: JsonObject, jobKey: string): string[] {
  return keysListed(listing).includes(jobKey) ? [] : [`the job's output ${jobKey} (${LIGHT_KIND}, rebuild: job) was removed to make room`];
}
