import { fork, spawn, spawnSync, type ChildProcess } from 'node:child_process';
import { chmodSync, copyFileSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { afterAll, afterEach, beforeAll, expect } from 'vitest';
import { REPO, TIMEOUT, blocked, isObject, show, type Certs, type JsonObject, type JsonValue } from '../549/helpers.ts';
import { LATE, client, relayFrameOfBytes, startRelay, within, type Relay, type RelayAsk } from '../281/helpers.ts';

export const AC = {
  1: 'AC1 #5869.ef087a5a',
  2: 'AC2 #5869.cd970f0a',
  3: 'AC3 #5869.5af41bee',
  4: 'AC4 #5869.336085c8',
  5: 'AC5 #5869.1f644057',
  6: 'AC6 #5869.d8da8744',
  7: 'AC7 #5869.72b1250c',
  8: 'AC8 #5869.49b2f010',
} as const;

export const HELD = 8_192;
export const WAITING = 8_064;
export const PLAYING_MATCHES = 16;
export const PLAY_SECONDS = 60;
export const STEPS_PER_S = 60;
export const FRAME_BYTES = 77;
export const CPU_RATIO = 1.25;
export const FORWARD_MS = 1;
export const FULL_FORWARD_MS = 5;
export const KIB_PER_WAITING = 64;
export const BACK_WITHIN = 0.1;

interface Counted { processes: { cpuMs: number | null; footprintBytes: number | null }[] }
const reader = (await import(pathToFileURL(join(REPO, 'benchmarks/process-reader.mjs')).href)) as { startReading(pid: number): { stop(): Counted } };

const SEATS = 8;
const WAITING_SEATS = 7;
const PLAYERS_PROCESSES = 8;
const WAITERS_PROCESSES = 4;
const SEND_PHASES = 16;
const BACK_MS = 60_000;
const KIB = 1024;

const TARGET = process.env['CARGO_TARGET_DIR'] ? resolve(REPO, process.env['CARGO_TARGET_DIR']) : join(REPO, 'target');
export function useReleaseRelay(): () => string {
  let dir = '';
  let error = '';
  beforeAll(() => {
    dir = mkdtempSync(join(tmpdir(), 'deep-5869-bins-'));
    const args = ['build', '--locked', '--release', '-p', 'deep-relay', '--bin', 'deep-relay'];
    const r = spawnSync('cargo', args, { cwd: REPO, encoding: 'utf8', maxBuffer: 256 * KIB * KIB });
    if (r.error) error = `cargo could not run: ${r.error.message}`;
    else if (r.status !== 0) error = `cargo ${args.join(' ')} failed:\n${(r.stderr ?? '').slice(-4000)}`;
    else copyFileSync(join(TARGET, 'release', 'deep-relay'), join(dir, 'deep-relay'));
  }, TIMEOUT);
  afterAll(() => { if (dir) rmSync(dir, { recursive: true, force: true }); dir = ''; });
  return () => {
    if (/cargo could not run/.test(error)) blocked(`${error}: this machine lacks the Rust toolchain`);
    expect(error, 'the release deep-relay builds').toBe('');
    return join(dir, 'deep-relay');
  };
}

function holding(bin: string, connections: number): string {
  const held = `${bin}-holding-${connections}`;
  writeFileSync(held, `#!/bin/sh\nexec '${bin}' "$@" --connections ${connections}\n`);
  chmodSync(held, 0o755);
  return held;
}
export const startHolding = (bin: string, certs: Certs, connections: number, ask: RelayAsk = {}): Promise<Relay> => startRelay(holding(bin, connections), certs, ask);

export interface Started { listened: boolean; exit: number | null; stderr: string }
export async function startUnder(bin: string, certs: Certs, connections: number, openFiles?: number): Promise<Started> {
  const limit = openFiles === undefined ? '' : `ulimit -n ${openFiles}; `;
  const child = spawn('/bin/sh', ['-c', `${limit}exec "$0" "$@"`, bin, '--listen', '127.0.0.1:0', '--cert', certs.cert, '--key', certs.key, '--connections', String(connections)], { cwd: REPO, stdio: ['ignore', 'pipe', 'pipe'] });
  let stderr = '';
  let stdout = '';
  child.stderr.setEncoding('utf8').on('data', (d: string) => { stderr += d; });
  const ended = new Promise<number | null>((done) => child.once('close', (code) => done(code)));
  const listening = new Promise<true>((done) => { child.stdout.setEncoding('utf8').on('data', (d: string) => { stdout += d; if (/"listening"/.test(stdout)) done(true); }); });
  const first = await within(Promise.race([ended, listening]), 10_000);
  const listened = first === true;
  if (first === true || first === LATE) child.kill('SIGKILL');
  const exit = await ended;
  return { listened, exit, stderr: stderr.trim() };
}

interface CopiesState { open: number; closed: number; firstClosed: JsonObject | null; told: JsonObject[]; crossed: { count: number; first: Crossing | null }; disordered: { count: number; first: JsonObject | null } }
interface Crossing { at: number; match: string; player: number; step: number; reached: string; seat: number }
interface Played { sent: number; received: number; missing: number; firstMissing: JsonObject | null; forwardBins: [number, number][] }
interface Copies { ask: <T>(message: Record<string, unknown>) => Promise<T>; stop: () => void }

const running = new Set<ChildProcess>();
export function useCopies(): void {
  afterEach(() => { for (const child of running) child.kill('SIGKILL'); running.clear(); });
}
function startCopies(): Copies {
  const child = fork(join(REPO, 'tests', 'acceptance', '5869', 'copies.mjs'), [], { execArgv: [], stdio: ['ignore', 'ignore', 'inherit', 'ipc'] });
  running.add(child);
  child.once('exit', () => running.delete(child));
  return {
    ask: <T>(message: Record<string, unknown>) => new Promise<T>((done, fail) => {
      const exit = (code: number | null, signal: string | null): void => fail(Error(`a process of copies ended ${signal ?? code} while asked to ${String(message['verb'])}`));
      child.once('exit', exit);
      child.once('message', (answer: { reply?: T; error?: string }) => {
        child.off('exit', exit);
        if (answer.error !== undefined) fail(Error(answer.error));
        else done(answer.reply as T);
      });
      child.send(message);
    }),
    stop: () => { child.disconnect(); },
  };
}

export interface LoadReading {
  waiting: number;
  playing: number;
  seconds: number;
  sent: number;
  received: number;
  missing: number;
  firstMissing: JsonObject | null;
  closed: { count: number; first: JsonObject | null; told: JsonObject[] };
  crossed: { count: number; first: Crossing | null };
  disordered: { count: number; first: JsonObject | null };
  cpuUsPerFrame: number;
  forwardMs: number;
  startBytes: number;
  waitingBytes: number;
  backBytes: number;
  oneMore: { answer: string; ms: number } | null;
}

function readingOf(pid: number): { stop: () => { cpuMs: number; footprintBytes: number } } {
  const reading = reader.startReading(pid);
  return {
    stop: () => {
      const { cpuMs, footprintBytes } = reading.stop().processes[0]!;
      if (cpuMs === null || footprintBytes === null) return blocked(`benchmarks/process-reader.mjs reads no CPU time and footprint of pid ${pid} on this machine`);
      return { cpuMs, footprintBytes };
    },
  };
}
const footprintOf = (pid: number): number => readingOf(pid).stop().footprintBytes;

function percentile(bins: readonly [number, number][], share: number): number {
  const sorted = [...bins].sort((a, b) => a[0] - b[0]);
  const wanted = sorted.reduce((sum, [, n]) => sum + n, 0) * share;
  let seen = 0;
  for (const [ms, n] of sorted) { seen += n; if (seen >= wanted) return ms; }
  return Infinity;
}

async function tryOneMore(relay: Relay, ca: string): Promise<{ answer: string; ms: number }> {
  const from = performance.now();
  const answer = await client(relay.host, ca, { helloMs: 30_000 }).then((c) => { c.destroy(); return `held, with the hello ${show(c.hello, 200)}`; }, (e: Error) => `refused: ${e.message}`);
  return { answer, ms: performance.now() - from };
}

export interface Load { waiting: number; matches: number; seconds: number; oneMore?: boolean; untilBack?: boolean }
export async function underLoad(relay: Relay, certs: Certs, load: Load): Promise<LoadReading> {
  const port = Number(relay.host.split(':')[1]);
  const ca = readFileSync(certs.ca, 'utf8');
  const startBytes = footprintOf(relay.pid);
  const waiters = load.waiting > 0 ? Array.from({ length: WAITERS_PROCESSES }, startCopies) : [];
  const waitingMatches = load.waiting / WAITING_SEATS / WAITERS_PROCESSES;
  await Promise.all(waiters.map((w) => w.ask({ verb: 'open', port, ca, count: waitingMatches, seats: WAITING_SEATS, atOnce: 4 })));
  const waitingBytes = footprintOf(relay.pid);
  const players = Array.from({ length: Math.min(PLAYERS_PROCESSES, load.matches) }, startCopies);
  const each = load.matches / players.length;
  await Promise.all(players.map((p) => p.ask({ verb: 'open', port, ca, count: each, seats: SEATS, atOnce: 1 })));
  const oneMore = load.oneMore ? await tryOneMore(relay, certs.ca) : null;
  const template = relayFrameOfBytes('0'.repeat(32), 0, 0, FRAME_BYTES).toString('hex');
  const spent = readingOf(relay.pid);
  const played = load.matches === 0 ? [] : await Promise.all(players.map((p, i) => p.ask<Played>({ verb: 'play', steps: load.seconds * STEPS_PER_S, perSecond: STEPS_PER_S, template, phase: i, phases: SEND_PHASES })));
  const { cpuMs } = spent.stop();
  const all = [...players, ...waiters];
  const states = await Promise.all(all.map((c) => c.ask<CopiesState>({ verb: 'state' })));
  await Promise.all(all.map((c) => c.ask({ verb: 'leave' })));
  for (const c of all) c.stop();
  let backBytes = footprintOf(relay.pid);
  const until = performance.now() + BACK_MS;
  while (load.untilBack && backBytes > startBytes * (1 + BACK_WITHIN) && performance.now() < until) {
    await new Promise((done) => setTimeout(done, 1_000));
    backBytes = footprintOf(relay.pid);
  }
  const sum = <T>(xs: readonly T[], of: (x: T) => number): number => xs.reduce((n, x) => n + of(x), 0);
  const firstOf = <T>(xs: readonly (T | null)[]): T | null => xs.find((x) => x !== null) ?? null;
  const sent = sum(played, (p) => p.sent);
  const crossings = states.map((s) => s.crossed.first).filter((c) => c !== null).sort((a, b) => a.at - b.at);
  return {
    waiting: load.waiting, playing: load.matches * SEATS, seconds: load.seconds, sent,
    received: sum(played, (p) => p.received),
    missing: sum(played, (p) => p.missing), firstMissing: firstOf(played.map((p) => p.firstMissing)),
    closed: { count: sum(states, (s) => s.closed), first: firstOf(states.map((s) => s.firstClosed)), told: states.flatMap((s) => s.told).slice(0, 5) },
    crossed: { count: sum(states, (s) => s.crossed.count), first: crossings[0] ?? null },
    disordered: { count: sum(states, (s) => s.disordered.count), first: firstOf(states.map((s) => s.disordered.first)) },
    cpuUsPerFrame: (cpuMs * 1000) / sent,
    forwardMs: percentile(played.flatMap((p) => p.forwardBins), 0.99),
    startBytes, waitingBytes, backBytes, oneMore,
  };
}

export function deliveryFailures(r: LoadReading): string[] {
  const f: string[] = [];
  const frames = r.playing * r.seconds * STEPS_PER_S;
  const wanted = frames * (SEATS - 1);
  if (r.crossed.first) f.push(`${r.crossed.count} frames reached another match; the first frame that crossed: match ${r.crossed.first.match}'s player ${r.crossed.first.player}, step ${r.crossed.first.step}, reached match ${r.crossed.first.reached}'s seat ${r.crossed.first.seat}`);
  if (r.disordered.first) f.push(`${r.disordered.count} frames came out of order; the first: ${show(r.disordered.first)}`);
  if (r.missing > 0) f.push(`${r.missing} of the copies' streams ended short; the first: ${show(r.firstMissing)}`);
  if (r.closed.count > 0) f.push(`${r.closed.count} connections were closed; the first: ${show(r.closed.first)}; the relay said ${show(r.closed.told)}`);
  if (r.sent !== frames) f.push(`the playing copies sent ${r.sent} frames, not ${frames}`);
  if (r.received !== wanted) f.push(`the playing copies got ${r.received} of their match's frames, not ${wanted}`);
  return f;
}

export function cpuMisses(quiet: LoadReading, held: LoadReading): string[] {
  const ratio = held.cpuUsPerFrame / quiet.cpuUsPerFrame;
  return ratio <= CPU_RATIO ? [] : [`CPU time a forwarded frame is ${held.cpuUsPerFrame.toFixed(1)} us with ${held.waiting} connections waiting and ${quiet.cpuUsPerFrame.toFixed(1)} us with none waiting: ${ratio.toFixed(2)} times, not within ${CPU_RATIO}`];
}

export function forwardMisses(quiet: LoadReading, held: LoadReading): string[] {
  const more = held.forwardMs - quiet.forwardMs;
  if (quiet.forwardMs > FULL_FORWARD_MS) return [`the p99 forward time is ${quiet.forwardMs.toFixed(2)} ms with none waiting, past the ${FULL_FORWARD_MS} ms at which a relay is full, so no reading beside it says what waiting costs (${held.forwardMs.toFixed(2)} ms with ${held.waiting} waiting)`];
  return more <= FORWARD_MS ? [] : [`the p99 forward time is ${held.forwardMs.toFixed(2)} ms with ${held.waiting} connections waiting and ${quiet.forwardMs.toFixed(2)} ms with none waiting: ${more.toFixed(2)} ms more, not within ${FORWARD_MS} ms`];
}

export const kibPerWaiting = (r: LoadReading): number => (r.waitingBytes - r.startBytes) / KIB / r.waiting;
export function heldMemoryMisses(r: LoadReading): string[] {
  return kibPerWaiting(r) < KIB_PER_WAITING ? [] : [`${r.waiting} waiting connections cost ${kibPerWaiting(r).toFixed(1)} KiB each, not under ${KIB_PER_WAITING} KiB`];
}
export function keptMemoryMisses(r: LoadReading): string[] {
  const growth = r.backBytes / r.startBytes - 1;
  return growth <= BACK_WITHIN ? [] : [`after every connection closed the relay's memory grew by ${((r.backBytes - r.startBytes) / KIB).toFixed(0)} KiB, from ${(r.startBytes / KIB).toFixed(0)} KiB at its start to ${(r.backBytes / KIB).toFixed(0)} KiB: ${(growth * 100).toFixed(1)}%, not within ${BACK_WITHIN * 100}%`];
}

export interface Task { id: string; command: string[] }
export function tasksOf(): Task[] {
  const dir = join(REPO, 'benchmarks', 'tasks');
  return readdirSync(dir).filter((f) => f.endsWith('.json')).map((f) => JSON.parse(readFileSync(join(dir, f), 'utf8')) as JsonObject)
    .filter((t) => Array.isArray(t['criteria']) && t['criteria'].some((c) => String(c).startsWith('#5869.')))
    .map((t) => ({ id: String(t['id']), command: (t['command'] as JsonValue[]).map(String) }));
}
export function taskOf(argument: string): Task {
  const tasks = tasksOf();
  const named = tasks.filter((t) => t.command.includes(argument));
  expect(named.length, `one perf task in benchmarks/tasks with a criteria entry starting "#5869." has the argument ${argument} in its command (README: The perf tasks); the tasks: ${show(tasks)}`).toBe(1);
  return named[0]!;
}

export function lastLineOf(stdout: string, what: string): JsonObject {
  const last = stdout.split('\n').filter((l) => l.trim() !== '').pop() ?? '';
  let value: JsonValue = null;
  try { value = JSON.parse(last) as JsonValue; } catch { value = null; }
  expect(isObject(value), `${what}: its last stdout line is one JSON object, got ${show(last, 600)}`).toBe(true);
  return value as JsonObject;
}
