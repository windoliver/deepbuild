import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire, syncBuiltinESMExports } from 'node:module';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { expect, type TestContext } from 'vitest';

const kernel = createRequire(import.meta.url)('node:os') as { loadavg: () => number[]; cpus: () => unknown[]; availableParallelism: () => number };
export const CORES = Math.max(kernel.cpus().length, kernel.availableParallelism());
export const PINNED_LOAD = CORES + 7.25;
kernel.loadavg = () => [PINNED_LOAD, PINNED_LOAD, PINNED_LOAD];
syncBuiltinESMExports();

export type Json = null | boolean | number | string | Json[] | { [key: string]: Json };
export type Obj = { [key: string]: Json };

const HERE = dirname(fileURLToPath(import.meta.url));
export const REPO = resolve(HERE, '..', '..', '..');
const TARGET = process.env['CARGO_TARGET_DIR'] ? resolve(REPO, process.env['CARGO_TARGET_DIR']) : join(REPO, 'target');
const RUSTUP_BIN = '/opt/homebrew/opt/rustup/bin';

export const F = 705_600_000;
export const MS = F / 1000;
export const STEP = F / 60;
export const READINGS = 5;

export const show = (v: unknown): string => (JSON.stringify(v) ?? 'undefined').slice(0, 2000);

export function isObj(v: Json | undefined): v is Obj {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}
export function obj(v: Json | undefined, what: string): Obj {
  expect(isObj(v), `${what} is an object, got ${show(v)}`).toBe(true);
  return v as Obj;
}
export function list(v: Json | undefined, what: string): Json[] {
  expect(Array.isArray(v), `${what} is a list, got ${show(v)}`).toBe(true);
  return v as Json[];
}

const COUNTER_HEX = '0061736d0100000001050160017e0003030200000504010101010617047f004180080b7f004180100b7f0141000b7f0141000b072f05066d656d6f727902000872656164735f61740300097772697465735f6174030104696e69740000047374657000010a290202000b2400230241016a240223034180082802006a2403418010230236020041881023033602000b0028046e616d65020e020001000473656564010100016b07110202057374657073030770726573736573';
export const COUNTER = Buffer.from(COUNTER_HEX, 'hex');
export const COUNTER_SHA = createHash('sha256').update(COUNTER).digest('hex');
export const COUNTER_WRITES: Obj = { steps: { type: 'i32' }, presses: { type: 'i32' } };
const ADDS_ITS_FIRST_READ = '23034180082802006a2403';
const ADDS_ZERO = '23034100010101016a2403';
export const UNREADING = Buffer.from(COUNTER_HEX.replace(ADDS_ITS_FIRST_READ, ADDS_ZERO), 'hex');
export const UNREADING_SHA = createHash('sha256').update(UNREADING).digest('hex');

let scratchDir = '';
export function scratch(): string {
  if (!scratchDir) scratchDir = mkdtempSync(join(tmpdir(), 'deep-210-4688-'));
  return scratchDir;
}
export function cleanScratch(): void {
  if (scratchDir) rmSync(scratchDir, { recursive: true, force: true });
  scratchDir = '';
}

export interface Built { bin: string; error: string }
export function build(bin: string, release: boolean): Built {
  const env: NodeJS.ProcessEnv = {
    ...process.env,
    CARGO_INCREMENTAL: process.env['CARGO_INCREMENTAL'] ?? '0',
    CARGO_PROFILE_DEV_DEBUG: process.env['CARGO_PROFILE_DEV_DEBUG'] ?? '0',
    ...(existsSync(RUSTUP_BIN) ? { PATH: `${RUSTUP_BIN}:${process.env['PATH'] ?? ''}` } : {}),
  };
  const args = ['build', '--locked', ...(release ? ['--release'] : []), '--bin', bin];
  const run = spawnSync('cargo', args, {
    cwd: REPO, env, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024,
    // deadline: a cold build of one binary of this workspace on a reference Mac takes minutes, never nine
    timeout: 540_000,
  });
  if (run.error) return { bin: '', error: `cargo ${args.join(' ')} did not finish: ${run.error.message}` };
  if (run.status !== 0) return { bin: '', error: `cargo ${args.join(' ')} failed:\n${(run.stderr ?? '').slice(-4000)}` };
  const to = join(scratch(), `${bin}-${release ? 'release' : 'debug'}`);
  copyFileSync(join(TARGET, release ? 'release' : 'debug', bin), to);
  return { bin: to, error: '' };
}

export interface Ran { ms: number; stdout: string }
export function feed(bin: string, args: string[], input: string, what: string): Ran {
  const began = performance.now();
  const run = spawnSync(bin, args, {
    cwd: REPO, input, encoding: 'utf8', maxBuffer: 1024 * 1024 * 1024, killSignal: 'SIGKILL',
    // deadline: one bake or one scenario of this suite runs for seconds; ten minutes means it hung
    timeout: 600_000,
  });
  const ms = performance.now() - began;
  expect(run.error?.message ?? null, `${what} ran to its end`).toBe(null);
  expect(run.status, `${what} exits 0; stderr: ${(run.stderr ?? '').slice(-2000)}`).toBe(0);
  return { ms, stdout: run.stdout ?? '' };
}

interface Judged { status: string; reason?: string }
interface Bench {
  judgeLimit(input: { limit: number; runs: number[]; fingerprint: unknown; loads: { start: number; end: number }[]; idle: (number | null)[] }): Judged;
  fingerprint(): unknown;
  idleMark(): unknown;
  idleSince(mark: unknown): number | null;
}
export async function bench(): Promise<Bench> {
  return (await import(pathToFileURL(join(REPO, 'scripts', 'benchmark.mjs')).href)) as Bench;
}

export interface Readings { runs: number[]; loads: { start: number; end: number }[]; idle: (number | null)[]; ms: number[] }
export async function readings(once: () => number): Promise<Readings> {
  const b = await bench();
  once();
  const out: Readings = { runs: [], loads: [], idle: [], ms: [] };
  for (let n = 0; n < READINGS; n++) {
    const start = kernel.loadavg()[0]!;
    const mark = b.idleMark();
    const began = performance.now();
    const value = once();
    out.ms.push(Math.round(performance.now() - began));
    out.idle.push(b.idleSince(mark));
    out.loads.push({ start, end: kernel.loadavg()[0]! });
    out.runs.push(value);
  }
  return out;
}

export async function verdict(ctx: TestContext, what: string, limit: number, r: Readings): Promise<void> {
  const b = await bench();
  const machine = b.fingerprint();
  const judged = b.judgeLimit({ limit, runs: r.runs, fingerprint: machine, loads: r.loads, idle: r.idle });
  const shown = `${what} (limit ${limit}): ${show({ judged, runs: r.runs, idle: r.idle, loads: r.loads, ms: r.ms })}`;
  expect(judged.status, shown).not.toBe('FAIL');
  expect(judged.status, shown).not.toBe('BLOCKED');
  if (judged.status === 'INCONCLUSIVE') {
    const probe = b.judgeLimit({
      limit: 1, runs: [0, 0, 0, 0, 0], fingerprint: machine,
      loads: Array.from({ length: READINGS }, () => ({ start: 0, end: 0 })),
      idle: Array.from({ length: READINGS }, () => 1000),
    });
    const rested = r.idle.every((cores) => typeof cores === 'number' && cores >= 1000);
    if (probe.status === 'PASS' && rested) {
      expect(judged.status, `on a fit reference Mac, with a core or more idle over each of the five runs beside a one-minute load of ${PINNED_LOAD} on ${CORES} cores, the judge read INCONCLUSIVE: it decided by the load, not by the idle cores. ${shown}`).toBe('PASS');
    }
    ctx.skip(`INCONCLUSIVE: ${what}: ${probe.status === 'PASS' ? `a run left under one core idle (${show(r.idle)})` : `this machine can't judge a budget now: ${probe.reason ?? probe.status}`}; the judge: ${judged.reason ?? ''}`);
    return;
  }
  expect(judged.status, shown).toBe('PASS');
}

export function sizedRepeats(warmMs: number, wantMs: number, most: number): number {
  return Math.max(1, Math.min(most, Math.ceil(wantMs / Math.max(1, warmMs))));
}

export function p99(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.max(0, Math.ceil(0.99 * sorted.length) - 1)]!;
}

export const DOC = '01JB210R000000000000004688';
export const PANEL = 'main';
export const PLUGIN = 'synth';
export const PORT = 'keys';
const DISPLAY = 'D2100000-0000-4000-8000-000000004688';

export function storeProgram(root: string): void {
  const dir = join(root, COUNTER_SHA.slice(0, 2));
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, COUNTER_SHA.slice(2)), COUNTER);
}

export function portFixture(withPort: boolean): Obj {
  return {
    format: 1, profile: 'board', seed: 210, title: 'Port fixture', description: 'A synth piece whose notes control goes out through a port.',
    size: [64, 36], transport: { span: '12s', frame_rate: [60, 1] },
    controls: { notes: { kind: 'press', class: 'document', label: 'Notes', role: 'button' } },
    items: {
      synth: {
        id: 'synth', kind: 'logic@1', name: 'Synth', order: 'a1',
        params: { program: COUNTER_SHA, step_rate: 60, reads: ['notes'], writes: COUNTER_WRITES },
      },
    },
    ...(withPort ? { ports: { [PORT]: { plugin: PLUGIN, out: ['notes'] } } } : {}),
  };
}

export const MANIFEST: Obj = { grant: { hosts: ['synth.localhost'] }, ports: { [PORT]: { entries: ['notes'] } } };

const input = (ms: number, event: Obj): Obj => ({ call: 'input', at: ms * MS, panel: PANEL, event });

export function scenarioOf(root: string, calls: Obj[]): Obj {
  return {
    evidence: root,
    sessions: { 'sess-alpha': { thread: 'thread-alpha', name: 'Alpha', process: { pid: 4100, start: 1000 } } },
    clock: { lead: 2 * MS, check: MS / 2 },
    displays: [{ uuid: DISPLAY, bounds: [0, 0, 1512, 982], scale: 2, refresh_hz: 120, next_vsync: F / 120, color_space: 'p3' }],
    window: [1200, 700],
    panels: { [PANEL]: { rect: [0, 0, 960, 540] } },
    docs: { [DOC]: { panel: PANEL } },
    calls,
  };
}

export function showRun(bin: string, root: string, calls: Obj[], what: string): { ms: number; replies: Obj[] } {
  const ran = feed(bin, ['run'], `${JSON.stringify(scenarioOf(root, calls))}\n`, what);
  const line = ran.stdout.split('\n').find((l) => l.trim() !== '') ?? '';
  const answer = obj(JSON.parse(line) as Json, `${what}: the answer`);
  expect(answer['ok'], `${what}: deep-show took the scenario: ${show(answer)}`).toBe(true);
  const replies = list(answer['replies'], `${what}: replies`).map((r, i) => obj(r, `${what}: reply ${i}`));
  expect(replies.length, `${what}: one reply per call`).toBe(calls.length);
  return { ms: ran.ms, replies };
}

export const PRESS_FROM_MS = 500;
export const PRESS_EVERY_MS = 50;
export const PRESSES = 200;
export const END_MS = PRESS_FROM_MS + PRESSES * PRESS_EVERY_MS + 100;

export interface Live { prefix: Obj[]; rest: (serials: [number, number]) => Obj[] }
export function livePlay(withPort: boolean): Live {
  const prefix: Obj[] = [
    { call: 'deep_show', at: 2 * MS, session: 'sess-alpha', doc: DOC, document: portFixture(withPort), include: ['issues'] },
    ...(withPort ? [{ call: 'install', at: 5 * MS, plugin: PLUGIN, manifest: MANIFEST }] : []),
    input(100, { type: 'down', pos: [480, 270] }),
    input(160, { type: 'up', pos: [480, 270] }),
    input(300, { type: 'down', pos: [480, 270] }),
    input(360, { type: 'up', pos: [480, 270] }),
  ];
  const rest = ([play, connect]: [number, number]): Obj[] => [
    { call: 'play', at: 200 * MS, panel: PANEL, serial: play },
    ...(withPort ? [{ call: 'connect', at: 400 * MS, panel: PANEL, port: PORT, serial: connect }] : []),
    ...Array.from({ length: PRESSES }, (_, i) => input(PRESS_FROM_MS + i * PRESS_EVERY_MS, { type: 'control', control: 'notes', value: 1 })),
    ...(withPort ? [{ call: 'port', at: END_MS * MS, panel: PANEL, port: PORT }] : []),
    { call: 'transport', at: END_MS * MS, panel: PANEL, from: 0, to: END_MS * MS },
  ];
  return { prefix, rest };
}

export function serialsOf(bin: string, root: string, live: Live): [number, number] {
  const { replies } = showRun(bin, root, live.prefix, 'the live play up to your two clicks');
  expect(replies[0]!['outcome'], `the fixture is presented: ${show(replies[0])}`).toBe('presented');
  const downs = live.prefix.flatMap((c, i) => (c['call'] === 'input' && isObj(c['event']) && c['event']['type'] === 'down' ? [i] : []));
  const serials = downs.map((i) => replies[i]!['serial']);
  for (const s of serials) expect(typeof s === 'number' && Number.isSafeInteger(s), `each click in the panel gets a gesture serial: ${show(serials)}`).toBe(true);
  return [serials[0] as number, serials[1] as number];
}

export interface Bake { reads: boolean; delivery: 'each' | 'latest'; perStep: number; steps: number }
export function bakeLine(b: Bake): string {
  const source: Obj = b.delivery === 'each' ? { shape: 'scalar', delivery: 'each', max_per_step: 16 } : { shape: 'scalar', delivery: 'latest' };
  const piece: Obj = {
    seed: 210,
    sources: { feed: source },
    items: { r: { kind: 'logic@1', params: { program: b.reads ? COUNTER_SHA : UNREADING_SHA, step_rate: 60, reads: b.reads ? ['reading:feed'] : [], writes: COUNTER_WRITES } } },
    assets: b.reads ? { [COUNTER_SHA]: COUNTER.toString('base64') } : { [UNREADING_SHA]: UNREADING.toString('base64') },
  };
  const track: Obj[] = [];
  for (let k = 0; k < b.steps; k++) {
    for (let j = 0; j < b.perStep; j++) track.push({ t: k * STEP, seq: j, reading: 'reading:feed', value: k + j / 16, as_of: k * 16_000 + j });
  }
  return `${JSON.stringify({ call: 'bake', piece, track, steps: b.steps, arrays: ['r.presses'] })}\n`;
}

export function baked(bin: string, line: string, what: string): { ms: number; presses: number; steps: number } {
  const ran = feed(bin, [], line, what);
  const reply = obj(JSON.parse(ran.stdout.split('\n')[0] ?? '') as Json, `${what}: the reply`);
  expect(reply['ok'], `${what}: the bake runs: ${show(reply)}`).toBe(true);
  const steps = list(reply['steps'], `${what}: steps`);
  const last = obj(steps[steps.length - 1], `${what}: the last step`);
  const value = obj(last['arrays'], `${what}: the last step's arrays`)['r.presses'];
  const presses = Array.isArray(value) ? value[0] : value;
  expect(typeof presses, `${what}: the last step holds r.presses: ${show(last)}`).toBe('number');
  return { ms: ran.ms, presses: presses as number, steps: steps.length };
}
