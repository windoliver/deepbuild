import { mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { syncBuiltinESMExports } from 'node:module';
import os, { cpus, tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import Database from 'better-sqlite3';
import { afterAll, vi } from 'vitest';
import { openAsks } from '../../../packages/asks/src/index.ts';
import { openEvidenceStore, type EvidenceStore } from '../../../packages/evidence/src/index.ts';
import {
  openExtensionHost, openTrust, packageDigest, type BoundValue, type ExtensionHost, type HttpClient, type InstallFrom, type SecretStore,
} from '../../../packages/extension-host/src/index.ts';
import { openRecord, recordSize, type RecordStore } from '../../../packages/record/src/index.ts';
import { openSupervisor, type Supervisor } from '../../../packages/supervisor/src/index.ts';

for (const key of Object.keys(process.env)) {
  if (key.startsWith('CLAUDE') || key.startsWith('DEEP_') || key.startsWith('ANTHROPIC_') || key === 'AI_AGENT') delete process.env[key];
}
process.env.TZ = 'UTC';

export const ID = '#262.7859de09';
export const SOURCE = 'ext.series.day';
const HOST = 'api.series.example';
const TIMEOUT_MS = 5_000; // deadline: the source's call timeout, 5 s as the issue's day gives it; a window closes 5 s after its end
export const STEP = 10_000;
export const DAY = 86_400_000;
export const DAY0 = Date.UTC(2026, 10, 2);
export const CALLS = DAY / STEP;
export const SERIES = Array.from({ length: 500 }, (_, i) => `s${String(i).padStart(3, '0')}`);
export const HANDLES = SERIES.map((name) => `reading:${SOURCE}#${name}`);
export const valueOf = (asOf: number, i: number): number => (((asOf / STEP) * 31 + i * 17) % 4001) / 4;
const REPO = fileURLToPath(new URL('../../../', import.meta.url));

const made: string[] = [];
const closers: (() => Promise<unknown>)[] = [];
const tempDir = (tag: string): string => {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), `d262r-${tag}-`)));
  made.push(dir);
  return dir;
};
process.env.HOME = tempDir('home');
afterAll(async () => {
  for (const close of closers.splice(0).reverse()) await close().catch(() => undefined);
  for (const dir of made.splice(0)) rmSync(dir, { recursive: true, force: true });
}, 120_000); // deadline: closing the host, its plug-in process, the supervisor and the record

export interface Clock { now(): number; set(at: number): void }
const clock = (start: number): Clock => {
  let at = start;
  return { now: () => at, set: (next) => { if (next < at) throw Error('the clock moves forward only'); at = next; } };
};

const PACKAGE = `export default async function (deep: any): Promise<void> {
  await deep.registerSource('${SOURCE}', {
    variant: 'polled', host: '${HOST}', path: '/day', shape: 'series',
    quota: { per_minute: 600, per_day: 100_000 }, timeout: ${TIMEOUT_MS}, freshFor: 1_000,
    parse(answer: { body: string }): unknown { return { values: JSON.parse(answer.body), unit: 'n' }; },
  });
}
`;
const GRANT: NonNullable<InstallFrom['grant']> = { hosts: [{ host: HOST, quota: { calls: 1_000_000, per_ms: 3_600_000 } }] };

function seriesPackage(): string {
  const dir = tempDir('pkg');
  writeFileSync(join(dir, 'index.ts'), PACKAGE);
  const manifest = {
    id: 'test/series', version: '1.0.0', access: { words: ['hosts'] }, requires: { preview: ['deep.registerSource'] },
    sources: [{ name: SOURCE, variant: 'polled' }], digest: `d1:${'0'.repeat(64)}`,
  };
  writeFileSync(join(dir, 'deepbuild.json'), `${JSON.stringify(manifest, null, 2)}\n`);
  manifest.digest = packageDigest(dir);
  writeFileSync(join(dir, 'deepbuild.json'), `${JSON.stringify(manifest, null, 2)}\n`);
  return dir;
}

const memorySecrets = (): SecretStore => {
  const entries = new Map<string, string>();
  return { get: async (key) => entries.get(key), set: async (key, value) => { entries.set(key, value); }, delete: async (key) => { entries.delete(key); } };
};

const answering = (c: Clock): HttpClient => async (request) => {
  if (new URL(request.url).hostname !== HOST) throw new TypeError(`fetch failed: no test server answers ${request.url}`);
  const at = c.now();
  return { status: 200, headers: { 'content-type': 'application/json' }, body: JSON.stringify(Object.fromEntries(SERIES.map((name, i) => [name, valueOf(at, i)]))) };
};

export interface World { dir: string; clock: Clock; record: RecordStore; evidence: EvidenceStore; host: ExtensionHost }

export async function openDay(): Promise<World> {
  const dir = tempDir('world');
  const c = clock(DAY0 - 60_000);
  const evidence = await openEvidenceStore({ root: join(dir, 'evidence'), now: c.now });
  const record = await openRecord({ path: join(dir, 'ledger.db'), now: c.now, evidence });
  closers.push(() => record.close());
  const asks = await openAsks({ record, now: c.now, deliver: () => undefined });
  const sup: Supervisor = await openSupervisor({ record, asks, now: c.now, settings: { asks: { unblock: { deadline_ms: 2 * DAY } } } });
  closers.push(() => sup.close());
  vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
  try {
    const host = await openExtensionHost({
      record, evidence, supervisor: sup, trust: await openTrust({ record, now: c.now }), home: join(dir, 'deepbuild'), release: [], now: c.now,
      asks, secrets: memorySecrets(), http: answering(c), recording: false,
    });
    closers.push(() => host.close());
    await host.ready();
    const installed = await host.install({ from: seriesPackage(), builtBy: null, grant: GRANT });
    const checked = await host.check(installed);
    if (!checked.passed) throw Error(`set-up: the series package passes its check: ${checked.reasons.join('; ')}`);
    const load = await host.load(installed);
    if (load.status !== 'loaded') throw Error(`set-up: the series package loads: ${load.reason}`);
    await host.tick();
    return { dir, clock: c, record, evidence, host };
  } finally {
    vi.useRealTimers();
  }
}

const head = async (record: RecordStore): Promise<number> => Number(((await record.raw('SELECT COALESCE(MAX(log_pos), 0) AS head FROM events')) as { head: number }[])[0]?.head ?? 0);

function compacted(path: string, keepFrom?: number): number {
  const db = new Database(path);
  try {
    db.pragma('foreign_keys = OFF');
    if (keepFrom !== undefined) {
      for (const { name } of db.prepare("SELECT name FROM sqlite_master WHERE type = 'trigger' AND tbl_name = 'events' AND sql LIKE '%RAISE%'").all() as { name: string }[]) db.exec(`DROP TRIGGER "${name}"`);
      db.prepare("DELETE FROM events WHERE log_pos > ? AND kind NOT IN ('reading.batch', 'reading.rollup')").run(keepFrom);
    }
    db.pragma('journal_mode = DELETE');
    db.exec('VACUUM');
  } finally {
    db.close();
  }
  return recordSize(path);
}

export interface Day { refused: string[]; batchBytes: number; counts: Record<string, number>; recordAdded: number }

export async function driveDay(w: World): Promise<Day> {
  await w.record.sync();
  const before = join(w.dir, 'before.db');
  await w.record.backup(before);
  const start = await head(w.record);
  const refused: string[] = [];
  let batchBytes = 0;
  for (let n = 0; n < CALLS; n++) {
    w.clock.set(DAY0 + n * STEP);
    const read = await w.host.readSource(SOURCE);
    if (read.status !== 'batch') refused.push(`call ${n}: ${read.status}${'cause' in read ? `: ${read.cause}` : ''}`);
    else {
      const size = (await w.evidence.get(read.batch.file))?.size;
      if (size === undefined) refused.push(`call ${n}: its batch file ${read.batch.file} isn't in the evidence store`);
      else batchBytes += size;
    }
    await w.host.tick();
  }
  w.clock.set(DAY0 + DAY + STEP);
  await w.host.tick();
  await w.record.sync();
  const after = join(w.dir, 'after.db');
  await w.record.backup(after);
  const rows = (await w.record.raw("SELECT kind, COUNT(*) AS n FROM events WHERE log_pos > ? AND kind IN ('reading.batch', 'reading.rollup') GROUP BY kind ORDER BY kind", [start])) as { kind: string; n: number }[];
  const counts = Object.fromEntries(rows.map((r) => [r.kind, Number(r.n)]));
  return { refused, batchBytes, counts, recordAdded: compacted(after, start) - compacted(before) };
}

export interface Bench {
  judgeLimit(o: { limit: number; runs: number[]; fingerprint: Machine; loads: { start: number; end: number }[]; idle: (number | null)[] }): { status: string; reason?: string };
  fingerprint(): Machine;
  idleMark(): unknown;
  idleSince(mark: unknown): number | null;
  references: readonly { model: string; chip: string; memoryBytes: number }[];
}
export type Machine = Record<string, unknown>;
export const bench = (): Promise<Bench> => import(join(REPO, 'scripts/benchmark.mjs')) as Promise<Bench>;

export const fitReference = (b: Bench, m: Machine): boolean => b.references.some((r) => r.model === m.model && r.chip === m.chip && r.memoryBytes === m.memoryBytes)
  && m.power === 'ac' && m.lowPowerMode === false && m.thermalState === 'nominal' && typeof m.macosBuild === 'string' && m.macosBuild !== '';

const mutableOs = os as unknown as { loadavg: () => number[] };
export function plantLoad(): { load: number; restore(): void } {
  const real = mutableOs.loadavg;
  const load = cpus().length * 2 + 1;
  mutableOs.loadavg = () => [load, load, load];
  syncBuiltinESMExports();
  return { load, restore: () => { mutableOs.loadavg = real; syncBuiltinESMExports(); } };
}

export interface Runs { runs: number[]; loads: { start: number; end: number }[]; idle: (number | null)[]; notes: string[]; wrong: string[] }
export async function fiveRuns(b: Bench, one: () => Promise<{ figure: number; note: string; wrong: string[] }>): Promise<Runs> {
  const out: Runs = { runs: [], loads: [], idle: [], notes: [], wrong: [] };
  for (let k = 0; k < 5; k++) {
    const start = os.loadavg()[0]!;
    const mark = b.idleMark();
    const run = await one();
    out.idle.push(b.idleSince(mark));
    out.loads.push({ start, end: os.loadavg()[0]! });
    out.runs.push(run.figure);
    out.notes.push(run.note);
    out.wrong.push(...run.wrong);
  }
  return out;
}

const timed = async <T>(work: () => Promise<T>): Promise<{ value: T; ms: number }> => {
  const started = performance.now();
  const value = await work();
  return { value, ms: performance.now() - started };
};
const quantile = (sorted: readonly number[], q: number): number => sorted[Math.ceil(sorted.length * q) - 1]!;
const wrongValue = (v: BoundValue | undefined, expected: number, what: string): string[] => (v?.status === 'reading' && v.value === expected ? [] : [`${what} read ${JSON.stringify(v)}, not ${expected}`]);

export const RUN_FLOOR_MS = 400; // deadline: a timed run keeps going until this much wall time has passed, so idleSince reads its cores, which it can't under 100 ms
const goOn = (k: number, least: number, started: number, floorMs: number): boolean => k < least || performance.now() - started < floorMs;

export async function refreshRun(w: World, least: number, floorMs = 0): Promise<{ figure: number; note: string; wrong: string[] }> {
  let total = 0;
  let lands = 0;
  const wrong: string[] = [];
  const started = performance.now();
  for (let k = 0; goOn(k, least, started, floorMs); k++) {
    lands = k + 1;
    const at = w.clock.now() + STEP;
    w.clock.set(at);
    const read = await w.host.readSource(SOURCE);
    if (read.status !== 'batch') wrong.push(`the call at ${new Date(at).toISOString()} landed no batch: ${read.status}`);
    const refreshed = await timed(() => w.host.boundValues(HANDLES));
    total += refreshed.ms;
    wrong.push(...SERIES.flatMap((name, i) => wrongValue(refreshed.value[i], valueOf(at, i), `${name} after the batch of ${new Date(at).toISOString()}`)).slice(0, 3));
  }
  return { figure: total / lands, note: `${(total / lands).toFixed(3)} ms a refresh, mean of ${lands}`, wrong };
}

export interface Landed { log_pos: number; as_of: number }
export async function pastBatches(w: World): Promise<Landed[]> {
  const rows = (await w.record.raw("SELECT log_pos, json_extract(data, '$.as_of') AS as_of FROM events WHERE kind = 'reading.batch' AND json_extract(data, '$.as_of') BETWEEN ? AND ? ORDER BY log_pos", [DAY0 + 3_600_000, DAY0 + DAY - STEP])) as { log_pos: number; as_of: number }[];
  return rows.map((r) => ({ log_pos: Number(r.log_pos), as_of: Number(r.as_of) }));
}

export function seeded(seed: number): () => number {
  let s = seed >>> 0;
  return () => (s = (Math.imul(s, 1_664_525) + 1_013_904_223) >>> 0) / 2 ** 32;
}

export async function pastRun(w: World, batches: readonly Landed[], next: () => number, least: number, floorMs = 0): Promise<{ figure: number; note: string; wrong: string[] }> {
  const times: number[] = [];
  const wrong: string[] = [];
  const started = performance.now();
  for (let k = 0; goOn(k, least, started, floorMs); k++) {
    const b = batches[Math.floor(next() * batches.length)]!;
    const i = Math.floor(next() * SERIES.length);
    const got = await timed(() => w.host.boundValues([HANDLES[i]!], { log_pos: b.log_pos }));
    times.push(got.ms);
    if (wrong.length < 3) wrong.push(...wrongValue(got.value[0], valueOf(b.as_of, i), `${SERIES[i]} at log position ${b.log_pos}`));
  }
  times.sort((a, b) => a - b);
  const p50 = quantile(times, 0.5);
  return { figure: p50, note: `p50 ${p50.toFixed(3)} ms, p95 ${quantile(times, 0.95).toFixed(3)} ms over ${times.length}`, wrong };
}
