import { spawn, type ChildProcess } from 'node:child_process';
import { mkdirSync, mkdtempSync, realpathSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { loadavg } from 'node:os';
import { basename, dirname, join } from 'node:path';
import { performance } from 'node:perf_hooks';
import { createInterface } from 'node:readline';
import { afterAll, beforeAll, expect } from 'vitest';
import { CLI, NODE, childEnv, run, type Hub } from '../26/helpers.ts';
import { PANELS, board, label, rect, sorted, type JsonObject, type JsonValue } from '../393/helpers.ts';
import { cleanup, own, startHub } from '../806/helpers.ts';

export const AC1 = '#4410.255c6a92';
export const AC2 = '#4410.753ea352';
export const AC3 = '#4410.aea1768c';
export const AC4 = '#4410.4f4e784b';

export const TEST_MS = 180_000;
export const BOUND_MS = 500;
export const FIRST_REPLY_MS = 60_000;
export const LATE_REPLY_MS = 10_000;
export const EXIT_MS = 5000;

const docId = (n: number): string => `01JB4410D${String(n).padStart(17, '0')}`;
export const DOCS = { warm: docId(1), inPlace: docId(2), renamed: docId(3), malformed: docId(4), sigint: docId(5), sigterm: docId(6), claim: docId(7) } as const;
export const FIGURE_ITEMS = ['back', 'bar', 'caption'];

export function figureCaptioned(caption: string): JsonObject {
  return board('Watched figure', [320, 200], [
    rect('back', 'Backdrop', [0, 0, 320, 200], 'a0', 'ground'),
    rect('bar', 'Progress bar', [16, 90, 180, 16], 'a1'),
    label('caption', 'Caption', caption, [16, 160], 'a2'),
  ]);
}

const made: string[] = [];
export function tempFolder(): string {
  const dir = realpathSync(mkdtempSync('/tmp/dh4410-'));
  made.push(dir);
  return dir;
}
async function removeEverythingStarted(): Promise<void> {
  await cleanup();
  for (const dir of made.splice(0)) rmSync(dir, { recursive: true, force: true });
}

export function tempHome(): { tmp: string; home: string } {
  const tmp = tempFolder();
  const home = join(tmp, 'h');
  mkdirSync(home);
  return { tmp, home };
}

export function documentFileIn(tmp: string, name: string, doc: JsonObject | string): string {
  const folder = join(tmp, name);
  mkdirSync(folder, { recursive: true });
  const file = join(folder, 'figure.json');
  writeFileSync(file, typeof doc === 'string' ? doc : JSON.stringify(doc));
  return file;
}

export function saveInPlace(file: string, doc: JsonObject | string): number {
  writeFileSync(file, typeof doc === 'string' ? doc : JSON.stringify(doc));
  return performance.now();
}

let renames = 0;
export function saveByRenameOver(file: string, doc: JsonObject): number {
  const tmp = join(dirname(file), `.${basename(file)}.${++renames}.tmp`);
  writeFileSync(tmp, JSON.stringify(doc));
  renameSync(tmp, file);
  return performance.now();
}

export interface LiveHub { tmp: string; home: string; hub: Hub }

function lastJsonLine(stdout: string): JsonObject | undefined {
  const last = stdout.trim().split('\n').filter((l) => l.startsWith('{')).at(-1);
  try { return last === undefined ? undefined : (JSON.parse(last) as JsonObject); } catch { return undefined; }
}

async function openLiveHub(): Promise<LiveHub> {
  const { tmp, home } = tempHome();
  const world = join(tmp, 'world.json');
  writeFileSync(world, `${JSON.stringify({ panels: PANELS, docs: Object.fromEntries(Object.values(DOCS).map((d) => [d, { panel: 'main' }])) })}\n`);
  const hub = await startHub(home, { world });
  const warm = documentFileIn(tmp, 'warm', figureCaptioned('Ready for review'));
  const ran = await run(NODE, [CLI, 'show', '--doc', DOCS.warm, '--document', warm, '--json'], { env: childEnv(home), timeoutMs: 120_000 });
  if (lastJsonLine(ran.stdout)?.['outcome'] === 'presented') return { tmp, home, hub };
  throw Error(`BLOCKED: a plain deep show of the fixture figure was not presented by the live hub (exit ${ran.code}; stdout: ${ran.stdout.slice(0, 600)}; stderr: ${ran.stderr.slice(0, 600)}); the hub said: ${hub.output().slice(-800)}`);
}

export function useLiveHub(): () => LiveHub {
  let live: LiveHub | undefined;
  let error = 'the hub was not started';
  beforeAll(async () => {
    try { live = await openLiveHub(); } catch (e) { error = e instanceof Error ? e.message : String(e); }
  }, 300_000);
  afterAll(removeEverythingStarted, 60_000);
  return () => {
    if (!live) throw Error(error.startsWith('BLOCKED') ? error : `BLOCKED: ${error}`);
    return live;
  };
}

export interface Arrived { at: number; reply: JsonObject }
export interface Exited { code: number | null; signal: NodeJS.Signals | null; at: number }

export class WatchingShow {
  readonly replies: Arrived[] = [];
  readonly errors: { at: number; text: string }[] = [];
  private stdout = '';
  private stderr = '';
  exited: Exited | undefined;
  private readonly wakers = new Set<() => void>();

  private constructor(private readonly child: ChildProcess) {
    createInterface({ input: child.stdout! }).on('line', (line) => {
      this.stdout += `${line}\n`;
      let parsed: JsonValue | undefined;
      try { parsed = JSON.parse(line) as JsonValue; } catch { parsed = undefined; }
      if (typeof parsed === 'object' && parsed !== null && !Array.isArray(parsed)) this.replies.push({ at: performance.now(), reply: parsed });
      this.wake();
    });
    child.stderr!.setEncoding('utf8').on('data', (text: string) => {
      this.stderr += text;
      this.errors.push({ at: performance.now(), text });
      this.wake();
    });
    child.on('exit', (code, signal) => {
      this.exited = { code, signal, at: performance.now() };
      this.wake();
    });
  }

  static start(home: string, doc: string, file: string): WatchingShow {
    const child = spawn(NODE, [CLI, 'show', '--doc', doc, '--document', file, '--watch', '--json'], { env: childEnv(home), stdio: ['ignore', 'pipe', 'pipe'] });
    own(child.pid);
    return new WatchingShow(child);
  }

  get pid(): number { return this.child.pid!; }

  private wake(): void { for (const w of [...this.wakers]) w(); }

  until(done: () => boolean, ms: number): Promise<boolean> {
    return new Promise((resolve) => {
      const check = (): void => {
        if (done()) { finish(true); return; }
      };
      const finish = (value: boolean): void => { clearTimeout(timer); this.wakers.delete(check); resolve(value); };
      // deadline: only bounds a wait for a line, a stderr write or the exit, so a program that never sends one fails instead of hanging
      const timer = setTimeout(() => finish(done()), ms);
      this.wakers.add(check);
      check();
    });
  }

  async replyAfter(count: number, ms: number): Promise<Arrived | undefined> {
    await this.until(() => this.replies.length > count || this.exited !== undefined, ms);
    return this.replies[count];
  }

  async errorSince(at: number, ms: number): Promise<string> {
    await this.until(() => this.errors.some((e) => e.at >= at) || this.exited !== undefined, ms);
    return this.errors.filter((e) => e.at >= at).map((e) => e.text).join('');
  }

  async exitWithin(ms: number): Promise<Exited | undefined> {
    await this.until(() => this.exited !== undefined, ms);
    return this.exited;
  }

  signal(name: NodeJS.Signals): number {
    process.kill(this.pid, name);
    return performance.now();
  }

  said(): string {
    const exit = this.exited ? `exited with code ${this.exited.code} signal ${this.exited.signal}` : 'still running';
    return `deep show --watch ${exit}; stdout: ${this.stdout.slice(-900) || '(none)'}; stderr: ${this.stderr.slice(-900) || '(none)'}`;
  }
}

export const loadReading = (): string => `load ${loadavg().map((l) => l.toFixed(2)).join(' ')}`;

export async function expectInitialResult(watch: WatchingShow): Promise<Arrived> {
  const first = await watch.replyAfter(0, FIRST_REPLY_MS);
  expect(first, `deep show --watch --json emits one JSON result for the initial file: ${watch.said()}`).toBeDefined();
  expect(first!.reply['outcome'], `the initial result presents the figure: ${JSON.stringify(first!.reply).slice(0, 600)}`).toBe('presented');
  expect(sorted((first!.reply['created'] ?? []) as string[]), 'the initial result is the initial file\'s three items').toEqual(FIGURE_ITEMS);
  expect(watch.replies.length, `one result for the initial file: ${watch.said()}`).toBe(1);
  expect(watch.exited, `deep show --watch keeps running after the initial result: ${watch.said()}`).toBeUndefined();
  return first!;
}

export async function expectUpdatedResultWithin(watch: WatchingShow, previous: Arrived, savedAt: number, how: string): Promise<Arrived> {
  return expectUpdatedResult(watch, previous, savedAt, how, BOUND_MS);
}

export async function expectUpdatedResult(watch: WatchingShow, previous: Arrived, savedAt: number, how: string, boundMs?: number): Promise<Arrived> {
  const count = watch.replies.indexOf(previous) + 1;
  expect(watch.replies.length, `no result between the one before and the ${how}: ${watch.said()}`).toBe(count);
  expect(watch.exited, `deep show --watch was still running at the ${how}: ${watch.said()}`).toBeUndefined();
  const next = await watch.replyAfter(count, LATE_REPLY_MS);
  expect(next, `a ${how} emits an updated JSON result: none came before deep show ended or within ${LATE_REPLY_MS} ms; ${watch.said()}`).toBeDefined();
  const ms = Math.round(next!.at - savedAt);
  if (boundMs !== undefined) expect(ms, `the result for the ${how} arrived ${ms} ms after the save, over ${boundMs} ms (${loadReading()})`).toBeLessThanOrEqual(boundMs);
  expect(next!.reply['outcome'], `the result for the ${how} presents the saved figure: ${JSON.stringify(next!.reply).slice(0, 600)}`).toBe('presented');
  expect(next!.reply['changed'], `the result for the ${how} is of the saved file: its caption changed`).toEqual(['caption']);
  expect(Number(next!.reply['rev']), `the result for the ${how} is a newer revision than the one before`).toBeGreaterThan(Number(previous.reply['rev']));
  expect(watch.replies.length, `one result for the ${how}: ${watch.said()}`).toBe(count + 1);
  expect(watch.exited, `deep show --watch keeps running after the ${how}: ${watch.said()}`).toBeUndefined();
  return next!;
}

export async function expectOneResultPerSaveOnceStopped(watch: WatchingShow, results: number): Promise<void> {
  expect(watch.exited, `deep show --watch is still running when it is stopped: ${watch.said()}`).toBeUndefined();
  watch.signal('SIGTERM');
  await watch.exitWithin(EXIT_MS);
  expect(watch.replies.length, `one result for the initial file and one for each save, counted once deep show --watch has ended: ${watch.said()}`).toBe(results);
}
