import { execFileSync } from 'node:child_process';
import { rmSync } from 'node:fs';
import { cpus, loadavg } from 'node:os';
import { join } from 'node:path';
import { performance } from 'node:perf_hooks';
import { fileURLToPath } from 'node:url';
import { afterAll, describe, expect, it, type TestContext } from 'vitest';
import { openEvidenceStore, type EvidenceStore, type PutResult, type Writer } from '../../../packages/evidence/src/index.ts';
import { anyUse, DAY, everyForm, layoutFiles, mulberry32, png, removeRoots, sha256, storeText, T0, tempRoot, word } from '../15/helpers.ts';

const REPO = fileURLToPath(new URL('../../../', import.meta.url));
const ID = '#15.f616fdc1';
const WARM = 1;
const RUNS = 5;
const MIB = 2 ** 20;

interface Load { start: number; end: number }
interface Judged { status: 'PASS' | 'FAIL' | 'INCONCLUSIVE' | 'BLOCKED'; reason?: string; runs: number[]; limit: number; margin?: number }
type Machine = Record<string, unknown>;
interface IdleMark { at: number; ticks: unknown }
interface Benchmark {
  fingerprint(): Machine;
  idleMark(): IdleMark;
  idleSince(mark: IdleMark): number | null;
  judgeLimit(input: { limit: number; runs: number[]; fingerprint: Machine; loads: Load[]; idle: (number | null)[] }): Judged;
  validateBudgets(current: unknown, base: unknown, approved: unknown): unknown;
  approvedItems(root: string, base: string, head: string): unknown;
}
interface BudgetTasks { budgetsText(file: string): string; budgetsTextAt(cwd: string, rev: string): string }
interface Task { id: string; command: string[]; margin: number }

const benchmark = (): Promise<Benchmark> => import(join(REPO, 'scripts/benchmark.mjs')) as Promise<Benchmark>;
const budgetTasks = (): Promise<BudgetTasks> => import(join(REPO, 'scripts/budget-tasks.mjs')) as Promise<BudgetTasks>;
const since = (start: number): number => performance.now() - start;

interface Readings { values: number[]; idle: (number | null)[]; loads: Load[]; shown: string[] }
interface Bench<T> {
  prepare(index: number): Promise<T>;
  measure(setup: T): Promise<{ value: number; shown: string }>;
  check(setup: T): Promise<void>;
}

async function timedRuns<T>(bench: Bench<T>): Promise<Readings> {
  const { idleMark, idleSince } = await benchmark();
  const readings: Readings = { values: [], idle: [], loads: [], shown: [] };
  for (let index = 0; index < WARM + RUNS; index++) {
    const setup = await bench.prepare(index);
    const start = loadavg()[0]!;
    const mark = idleMark();
    const { value, shown } = await bench.measure(setup);
    const idle = idleSince(mark);
    const end = loadavg()[0]!;
    await bench.check(setup);
    if (index < WARM) continue;
    readings.values.push(value);
    readings.idle.push(idle);
    readings.loads.push({ start, end });
    readings.shown.push(shown);
  }
  return readings;
}

async function settle(ctx: TestContext, what: string, limit: number, readings: Readings): Promise<void> {
  const { fingerprint, judgeLimit } = await benchmark();
  const machine = fingerprint();
  const result = judgeLimit({ limit, runs: readings.values, fingerprint: machine, loads: readings.loads, idle: readings.idle });
  const shown = `${what}, limit ${limit}: ${readings.shown.join('; ')}; idle ${JSON.stringify(readings.idle)} thousandths of a core; one-minute load ${readings.loads.map(({ start, end }) => `${start.toFixed(1)}→${end.toFixed(1)}`).join(', ')} on ${cpus().length} cores; ${String(machine.model)} ${String(machine.chip)} macOS ${String(machine.macosBuild)}: ${result.status}${result.reason ? ` (${result.reason})` : ''}`;
  console.log(`${ID} ${shown}`);
  if (result.status === 'BLOCKED') expect.fail(`BLOCKED: ${shown}`);
  if (result.status === 'INCONCLUSIVE') ctx.skip(`INCONCLUSIVE: ${shown}`);
  expect(result.status, `FAIL: ${shown}`).toBe('PASS');
}

function stored(result: PutResult | undefined, what: string): string {
  if (result?.status !== 'stored') throw Error(`${what} was not stored: ${result ? result.reason : 'no result'}`);
  return result.evidence.sha256;
}

const SCREENSHOT = { width: 1280, height: 1366 };

interface Shot { index: number; bytes: Uint8Array; result?: PutResult }

function screenshotBench(store: EvidenceStore, root: string): Bench<Shot> {
  const journey: Writer = store.connect({ role: 'deepbuild', via: 'journey' });
  return {
    prepare: async (index) => {
      const bytes = png(SCREENSHOT.width, SCREENSHOT.height, 0x15f6 + index, 0);
      expect(bytes.length, 'the screenshot is at least 5 MiB').toBeGreaterThanOrEqual(5 * MIB);
      return { index, bytes };
    },
    measure: async (shot) => {
      const start = performance.now();
      shot.result = await journey.put({ kind: 'screenshot', source: `journey:budget#${shot.index}`, redaction: 'complete', license: anyUse, declares: 'png', bytes: shot.bytes });
      const ms = since(start);
      return { value: ms, shown: `${(shot.bytes.length / MIB).toFixed(2)} MiB put in ${ms.toFixed(2)} ms` };
    },
    check: async (shot) => {
      const hash = stored(shot.result, `screenshot ${shot.index}`);
      if (shot.result?.status !== 'stored') return;
      expect(hash, `screenshot ${shot.index} is named by the SHA-256 of its bytes`).toBe(sha256(shot.bytes));
      expect(shot.result.evidence.size, `screenshot ${shot.index}'s recorded size`).toBe(shot.bytes.length);
      expect(shot.result.slot, `screenshot ${shot.index}'s slot`).toEqual({ state: 'captured' });
      expect(layoutFiles(root, hash), `screenshot ${shot.index} is one file at <root>/${hash.slice(0, 2)}/${hash.slice(2)}`).toHaveLength(1);
      expect(Buffer.from(await store.read(hash)).equals(Buffer.from(shot.bytes)), `screenshot ${shot.index} reads back byte for byte`).toBe(true);
    },
  };
}

const TEXT_BYTES = 8 * MIB;
const CHUNK = 65_521;
const PHASES = ['build', 'link', 'render', 'check', 'compile', 'fetch', 'parse', 'write'];
const BASE32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

interface LogText { bytes: Uint8Array; held: string[]; env: Record<string, string>; needles: { what: string; text: string }[]; clean: string[] }

function logText(seed: number): LogText {
  const rng = mulberry32(seed);
  const held = Array.from({ length: 16 }, () => word(rng, 24));
  const token = word(rng, 32);
  const forms = held.map((value) => everyForm(value));
  const needles = [{ what: 'the API_TOKEN value', text: token }];
  const lines: string[] = [];
  const clean: string[] = [];
  const pad = (n: number, width: number): string => String(n).padStart(width, '0');
  let size = 0;
  let planted = 0;
  for (let n = 1; ; n++) {
    let line: string;
    let plain = false;
    if (n % 500 === 0) {
      const k = planted++;
      if (k % 10 === 9) {
        const key = `AKIA${word(rng, 16, BASE32)}`;
        needles.push({ what: 'an AWS access key', text: key });
        line = `aws access ${key} in use\n`;
      } else if (k % 10 === 8) {
        line = `env says ${token}\n`;
      } else {
        const v = k % held.length;
        const these = forms[v]!;
        const form = these[Math.floor(k / held.length) % these.length]!;
        needles.push({ what: `held value ${v}, ${form.name}`, text: form.core });
        line = `held ${v} printed ${form.printed} here\n`;
      }
    } else {
      plain = true;
      line = `2026-10-01T12:${pad(Math.floor(n / 60) % 60, 2)}:${pad(n % 60, 2)}.${pad(n % 1000, 3)}Z info worker ${n % 7} step ${n} took ${Math.floor(rng() * 900)} ms in ${PHASES[n % PHASES.length]!}\n`;
    }
    if (size + line.length > TEXT_BYTES) break;
    lines.push(line);
    size += line.length;
    if (plain && n % 97 === 0) clean.push(line.slice(0, -1));
  }
  if (size < TEXT_BYTES) lines.push(`${'.'.repeat(TEXT_BYTES - size - 1)}\n`);
  const bytes = new Uint8Array(Buffer.from(lines.join(''), 'latin1'));
  return { bytes, held, env: { API_TOKEN: token, CI: 'true', NODE_ENV: 'test' }, needles, clean };
}

const chunksOf = (bytes: Uint8Array): Uint8Array[] => {
  const out: Uint8Array[] = [];
  for (let at = 0; at < bytes.length; at += CHUNK) out.push(bytes.subarray(at, Math.min(bytes.length, at + CHUNK)));
  return out;
};

interface Scrub { index: number; log: LogText; text?: PutResult; plain?: PutResult }

function redactionBench(store: EvidenceStore): Bench<Scrub> {
  const job: Writer = store.connect({ role: 'deepbuild', via: 'job' });
  return {
    prepare: async (index) => {
      const log = logText(0x15f616 + index);
      expect(log.bytes.length, 'the text is 8 MiB').toBe(TEXT_BYTES);
      return { index, log };
    },
    measure: async (scrub) => {
      const { log, index } = scrub;
      let plainMs = 0;
      let textMs = 0;
      const plain = async (): Promise<void> => {
        const start = performance.now();
        scrub.plain = await job.put({ kind: 'log', source: `job:plain#${index}`, redaction: 'complete', license: anyUse, bytes: log.bytes });
        plainMs = since(start);
      };
      const text = async (): Promise<void> => {
        const start = performance.now();
        scrub.text = await storeText(job, { kind: 'log', source: `job:text#${index}`, redaction: 'complete', license: anyUse, run: { env: log.env, held: log.held } }, chunksOf(log.bytes));
        textMs = since(start);
      };
      if (index % 2 === 0) { await plain(); await text(); } else { await text(); await plain(); }
      const value = Math.max(0, (textMs - plainMs) / (TEXT_BYTES / MIB));
      return { value, shown: `text put ${textMs.toFixed(1)} ms, plain put ${plainMs.toFixed(1)} ms of the same 8 MiB: ${value.toFixed(2)} ms per MiB` };
    },
    check: async (scrub) => {
      const plainHash = stored(scrub.plain, `the plain put of text ${scrub.index}`);
      expect(plainHash, `the plain put of text ${scrub.index} keeps its bytes`).toBe(sha256(scrub.log.bytes));
      const hash = stored(scrub.text, `text ${scrub.index}`);
      if (scrub.text?.status !== 'stored') return;
      expect(scrub.text.evidence.redaction, `text ${scrub.index}'s label`).toBe('complete');
      const kept = Buffer.from(await store.read(hash)).toString('latin1');
      const left = scrub.log.needles.filter(({ text }) => kept.includes(text)).map(({ what, text }) => `${what} (${text})`);
      expect(left, `text ${scrub.index}: what the scrub must remove before storage`).toEqual([]);
      const lines = new Set(kept.split('\n'));
      const lost = scrub.log.clean.filter((line) => !lines.has(line));
      expect(lost.slice(0, 3), `text ${scrub.index}: ${lost.length} of ${scrub.log.clean.length} sampled lines with nothing to scrub are not stored byte for byte`).toEqual([]);
    },
  };
}

const DAYS = 36;
const A_DAY = 500;
const EXPIRED_DAYS = 6;
const FILE_BYTES = 2048;

interface World { index: number; root: string; store: EvidenceStore; clock: { now: number }; cited: Set<string>; archived: Set<string>; expired: Set<string>; kept: Set<string>; removed?: string[] }

async function retentionWorld(index: number): Promise<World> {
  const root = tempRoot();
  const clock = { now: T0 };
  const store = await openEvidenceStore({ root, now: () => clock.now });
  const job = store.connect({ role: 'deepbuild', via: 'job' });
  const rng = mulberry32(0x15de + index);
  const world: World = { index, root, store, clock, cited: new Set(), archived: new Set(), expired: new Set(), kept: new Set() };
  for (let day = 0; day < DAYS; day++) {
    for (let i = 0; i < A_DAY; i++) {
      clock.now = T0 + day * DAY + (i + 1) * 60_000;
      const words = new Uint32Array(FILE_BYTES / 4);
      words[0] = index;
      words[1] = day;
      words[2] = i;
      for (let w = 3; w < words.length; w++) words[w] = Math.floor(rng() * 2 ** 32);
      const bytes = new Uint8Array(words.buffer);
      const hash = stored(await job.put({ kind: 'trace', source: `job:day${day}#${i}`, redaction: 'complete', license: anyUse, bytes }), `day ${day} file ${i}`);
      if (day < EXPIRED_DAYS && i % 50 === 0) world.cited.add(hash);
      else if (day < EXPIRED_DAYS && i % 50 === 25) world.archived.add(hash);
      else if (day < EXPIRED_DAYS) world.expired.add(hash);
      else world.kept.add(hash);
    }
  }
  clock.now = T0 + DAYS * DAY;
  return world;
}

function retentionBench(): Bench<World> {
  return {
    prepare: retentionWorld,
    measure: async (world) => {
      const start = performance.now();
      const result = await world.store.retain({ cited: world.cited, archived: world.archived });
      const ms = since(start);
      world.removed = result.removed;
      return { value: ms / 1000, shown: `pass over ${DAYS * A_DAY} files in ${(ms / 1000).toFixed(3)} s, ${result.removed.length} removed` };
    },
    check: async (world) => {
      const removed = new Set(world.removed ?? []);
      const notRemoved = [...world.expired].filter((hash) => !removed.has(hash));
      const wronglyRemoved = [...removed].filter((hash) => !world.expired.has(hash));
      expect(notRemoved.slice(0, 3), `world ${world.index}: ${notRemoved.length} of ${world.expired.size} files past 30 days, cited by nothing, are not removed`).toEqual([]);
      expect(wronglyRemoved.slice(0, 3), `world ${world.index}: ${wronglyRemoved.length} files removed that are cited, archived or within 30 days`).toEqual([]);
      const onDisk: string[] = [];
      for (const hash of world.expired) if ((await world.store.get(hash)) !== undefined || layoutFiles(world.root, hash).length) onDisk.push(hash);
      expect(onDisk.slice(0, 3), `world ${world.index}: ${onDisk.length} removed files still read or still on disk`).toEqual([]);
      const gone: string[] = [];
      for (const hash of [...world.cited, ...world.archived, ...world.kept]) if ((await world.store.get(hash)) === undefined || !layoutFiles(world.root, hash).length) gone.push(hash);
      expect(gone.slice(0, 3), `world ${world.index}: ${gone.length} kept files gone`).toEqual([]);
      rmSync(world.root, { recursive: true, force: true });
    },
  };
}

afterAll(() => removeRoots());

describe('#15.f616fdc1 Budgets, on the reference Mac in the local preflight, compared with the merge base: storing a 5 MB screenshot takes under 50 ms; redaction adds under 10 ms per MB of text; retention over 30 days of evidence finishes in under 10 s', () => {
  it('#15.f616fdc1 each of the three timings has a perf-lane task the local preflight compares with the merge base at no more than a 50% margin, and the budgets are valid against the merge base\'s', async () => {
    const { validateBudgets, approvedItems } = await benchmark();
    const { budgetsText, budgetsTextAt } = await budgetTasks();
    const current = JSON.parse(budgetsText(join(REPO, 'benchmarks/budgets.json'))) as { tasks: Task[] };
    let base: string;
    try {
      base = execFileSync('git', ['merge-base', 'HEAD', 'origin/main'], { cwd: REPO, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
    } catch (error) {
      throw Error(`BLOCKED: no merge base to compare with (git merge-base HEAD origin/main in ${REPO}): ${(error as Error).message.split('\n')[0]}`);
    }
    validateBudgets(current, JSON.parse(budgetsTextAt(REPO, base)), approvedItems(REPO, base, 'HEAD'));
    const wanted = ['evidence-put-5mb', 'evidence-redact-text', 'evidence-retain-30d'];
    const missing = wanted.filter((id) => !current.tasks.some((task) => task.id === id));
    expect(missing, 'timings with no perf-lane task to compare with the merge base').toEqual([]);
    const wide = current.tasks.filter((task) => wanted.includes(task.id) && !(task.margin <= 0.5)).map((task) => `${task.id} margin ${task.margin}`);
    expect(wide, 'a regression is a p50 more than 50% above the merge base\'s').toEqual([]);
  },
  // deadline: git and the budget files only; a hung git fails the test instead of holding the file
  120_000);

  it('#15.f616fdc1 storing a 5 MB screenshot takes under 50 ms: five runs after a warm-up, each one put of a fresh 5 MiB PNG through a journey\'s connection, judged by judgeLimit on the cores left idle', async (ctx) => {
    const root = tempRoot();
    const store = await openEvidenceStore({ root });
    const readings = await timedRuns(screenshotBench(store, root));
    await settle(ctx, 'storing a 5 MiB screenshot (ms)', 50, readings);
  },
  // deadline: six puts of 5 MiB and their read-backs on a loaded machine
  300_000);

  it('#15.f616fdc1 redaction adds under 10 ms per MB of text: five runs after a warm-up, each 8 MiB of output scrubbed in 64 KB chunks against 16 held values and a secret env value, minus a plain put of the same bytes, judged by judgeLimit on the cores left idle', async (ctx) => {
    const root = tempRoot();
    const store = await openEvidenceStore({ root });
    const readings = await timedRuns(redactionBench(store));
    await settle(ctx, 'what redaction adds (ms per MiB)', 10, readings);
  },
  // deadline: six rounds of 16 MiB stored and 8 MiB read back and searched, on a loaded machine
  600_000);

  it('#15.f616fdc1 retention over 30 days of evidence finishes in under 10 s: five runs after a warm-up, each one pass over 36 days of 500 files a day, judged by judgeLimit on the cores left idle', async (ctx) => {
    const readings = await timedRuns(retentionBench());
    await settle(ctx, 'a retention pass (s)', 10, readings);
  },
  // deadline: six stores of 18,000 files each built, passed over and checked, on a loaded machine
  1_800_000);
});
