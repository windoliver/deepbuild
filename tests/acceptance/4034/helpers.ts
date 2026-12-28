import { spawn, type ChildProcess } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, utimesSync, watch } from 'node:fs';
import net from 'node:net';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import Database from 'better-sqlite3';
import { openEvidenceStore } from '../../../packages/evidence/src/index.ts';
import type { EvidenceStore } from '../../../packages/evidence/src/index.ts';
import { openRecord, ulid } from '../../../packages/record/src/index.ts';
import type { Connection, EventInput, RecordStore } from '../../../packages/record/src/index.ts';

export const REPO = fileURLToPath(new URL('../../../', import.meta.url));
export const CLI = join(REPO, 'packages/cli/dist/main.js');
export const COMPACTOR = join(REPO, 'tests/acceptance/4034/compactor.mjs');
export const MB = 1_000_000;
export const DAY = 86_400_000;
export const RETENTION = 30 * DAY;
export const T0 = Date.UTC(2026, 9, 1, 12, 0, 0);
export const AC = {
  compaction: '#4034.b97c1d62',
  sweep: '#4034.31adedf3',
  kill: '#4034.7894c2d7',
  mtime: '#4034.b401eb12',
} as const;

const roots: string[] = [];
const children: ChildProcess[] = [];
const records: RecordStore[] = [];

export function tempDir(): string {
  const dir = mkdtempSync(join(tmpdir(), 'deep-4034-'));
  roots.push(dir);
  return dir;
}

export function killAfterTest<T extends ChildProcess>(child: T): T {
  children.push(child);
  return child;
}

export function closeAfterTest(record: RecordStore): RecordStore {
  records.push(record);
  return record;
}

export async function cleanup(): Promise<void> {
  for (const child of children.splice(0)) if (child.exitCode === null && child.signalCode === null) child.kill('SIGKILL');
  for (const record of records.splice(0)) await record.close().catch(() => undefined);
  for (const dir of roots.splice(0)) rmSync(dir, { recursive: true, force: true });
}

export const mb = (bytes: number): string => `${bytes} bytes (${(bytes / MB).toFixed(1)} MB)`;

export function diskBytes(path: string): { db: number; wal: number; total: number } {
  const size = (file: string): number => statSync(file, { throwIfNoEntry: false })?.size ?? 0;
  const db = size(path);
  const wal = size(`${path}-wal`);
  return { db, wal, total: db + wal };
}

export function freelistBytes(path: string): number {
  const db = new Database(path, { readonly: true, fileMustExist: true });
  try {
    return Number(db.pragma('freelist_count', { simple: true })) * Number(db.pragma('page_size', { simple: true }));
  } finally {
    db.close();
  }
}

export interface LogReading {
  rows: Map<string, string>;
  order: string[];
  count: number;
  tip: { log_pos: string; seq: string | null } | undefined;
  maxSeq: string | null;
}

export function digestLog(path: string): LogReading {
  const db = new Database(path, { readonly: true, fileMustExist: true });
  db.defaultSafeIntegers(true);
  try {
    const rows = new Map<string, string>();
    const order: string[] = [];
    let tip: LogReading['tip'];
    for (const row of db.prepare('SELECT * FROM events ORDER BY log_pos').iterate() as Iterable<Record<string, unknown>>) {
      const text = JSON.stringify(row, (_, v: unknown) => (typeof v === 'bigint' ? `${v}n` : v));
      const digest = createHash('sha256').update(text).digest('hex');
      const id = String(row.id);
      rows.set(id, digest);
      order.push(`${String(row.log_pos)} ${id} ${digest}`);
      tip = { log_pos: String(row.log_pos), seq: row.seq === null ? null : String(row.seq) };
    }
    const max = (db.prepare('SELECT max(seq) AS seq FROM events').get() as { seq: bigint | null }).seq;
    return { rows, order, count: order.length, tip, maxSeq: max === null ? null : String(max) };
  } finally {
    db.close();
  }
}

export const HOOK: Connection = { writer: 'hook', actor: 'you', scope: 'you', session: ulid(T0, '00000000000000004034'), agent: 'claude-code' };

export async function writeLog(path: string, events: number, chars: number): Promise<void> {
  let at = T0;
  const record = closeAfterTest(await openRecord({ path, now: () => at }));
  await record.append(HOOK, { v: 1, id: ulid(at), kind: 'session.start', ts: at, data: { agent: 'claude-code', worktree: '~/src/app', branch: 'main', thread: HOOK.session! } });
  const command = 'compaction keeps every event of the log '.repeat(Math.ceil(chars / 40)).slice(0, chars);
  const tool = (): EventInput => {
    at += 1;
    return { v: 1, id: ulid(at), kind: 'tool.after', ts: at, seq: `${BigInt(at) * 1_000_000n}`, data: { kind: 'shell', paths: [], command } };
  };
  for (let done = 0; done < events; done += 2000) {
    await Promise.all(Array.from({ length: Math.min(2000, events - done) }, () => record.append(HOOK, tool())));
  }
  await record.close();
}

export function insertAndDeleteProjectionRows(path: string, bytes: number): void {
  const db = new Database(path, { fileMustExist: true });
  try {
    db.pragma('synchronous = OFF');
    const insert = db.prepare('INSERT INTO readings (reading, value, unit, as_of, source, n, outside) VALUES (?, ?, ?, ?, ?, ?, ?)');
    const width = 4000;
    const body = 'a temporary reading row '.repeat(Math.ceil(width / 24)).slice(0, width - 12);
    const rows = Math.ceil(bytes / width);
    for (let start = 0; start < rows; start += 1000) {
      db.transaction(() => {
        for (let i = start; i < Math.min(rows, start + 1000); i++) insert.run(`scratch.4034.${i}`, `${body}${String(i).padStart(12, '0')}`, 'text', T0, 'fixture', 1, 0);
      })();
    }
    db.prepare("DELETE FROM readings WHERE reading LIKE 'scratch.4034.%'").run();
  } finally {
    db.close();
  }
}

export interface CompactorRun {
  said: string[];
  committed: string[];
  compacted: boolean;
  missing: boolean;
  killedAt: number | undefined;
  exit: { code: number | null; signal: NodeJS.Signals | null };
  stderr: string;
}

export async function killMidCompaction(path: string): Promise<CompactorRun> {
  const child = killAfterTest(spawn(process.execPath, [COMPACTOR, path, HOOK.session!], { cwd: REPO, stdio: ['ignore', 'pipe', 'pipe'] }));
  const said: string[] = [];
  let stderr = '';
  let buffer = '';
  let killedAt: number | undefined;
  child.stderr.setEncoding('utf8').on('data', (d: string) => { stderr += d; });
  const exit = new Promise<{ code: number | null; signal: NodeJS.Signals | null }>((resolve) => child.once('exit', (code, signal) => resolve({ code, signal })));
  const started = new Promise<void>((resolve) => {
    child.stdout.setEncoding('utf8').on('data', (d: string) => {
      buffer += d;
      let i: number;
      while ((i = buffer.indexOf('\n')) >= 0) {
        const line = buffer.slice(0, i);
        buffer = buffer.slice(i + 1);
        said.push(line);
        if (line === 'compacting' || line === 'no compact') resolve();
      }
    });
    void exit.then(() => resolve());
  });
  await started;
  if (said.includes('compacting')) {
    await compactionWrites(dirname(path), exit);
    if (child.exitCode === null && child.signalCode === null && !said.includes('compacted')) {
      killedAt = Date.now();
      process.kill(child.pid!, 'SIGKILL');
    }
  }
  const ended = await exit;
  if (buffer) said.push(buffer);
  return {
    said,
    committed: said.filter((line) => line.startsWith('committed ')).map((line) => line.slice('committed '.length)),
    compacted: said.includes('compacted'),
    missing: said.includes('no compact'),
    killedAt,
    exit: ended,
    stderr,
  };
}

function folderFiles(dir: string): Map<string, string> {
  return new Map(readdirSync(dir).filter((name) => !name.endsWith('-shm')).map((name) => {
    const stat = statSync(join(dir, name), { throwIfNoEntry: false });
    return [name, stat ? `${stat.size} ${stat.mtimeMs}` : 'gone'];
  }));
}

function compactionWrites(dir: string, exit: Promise<unknown>): Promise<void> {
  const before = folderFiles(dir);
  return new Promise<void>((resolve) => {
    const watcher = watch(dir, () => {
      const now = folderFiles(dir);
      const changed = now.size !== before.size || [...now].some(([name, seen]) => before.get(name) !== seen);
      if (changed) {
        watcher.close();
        resolve();
      }
    });
    void exit.then(() => { watcher.close(); resolve(); });
  });
}

export interface Home {
  home: string;
  root: string;
  ledger: string;
  evidence: string;
}

export function newHome(): Home {
  const home = join(tempDir(), 'home');
  const root = join(home, '.deepbuild');
  mkdirSync(root, { recursive: true });
  return { home, root, ledger: join(root, 'ledger.db'), evidence: join(root, 'evidence') };
}

export interface Kept {
  sha256: string;
  bytes: Buffer;
}

export async function storeEvidence(store: EvidenceStore, label: string): Promise<Kept> {
  const bytes = Buffer.from(`${label} ${randomBytes(16).toString('hex')}\n`.repeat(64));
  const put = await store.connect({ role: 'deepbuild', via: 'job' }).put({ bytes: new Uint8Array(bytes), kind: 'log', source: `fixture:${label}`, redaction: 'complete', license: { name: 'own', allows: [] } });
  if (put.status !== 'stored') throw Error(`BLOCKED: the evidence store refused the ${label} file: ${put.reason}`);
  return { sha256: put.evidence.sha256, bytes };
}

export function storedPath(home: Home, sha256: string): string | undefined {
  const folder = join(home.evidence, sha256.slice(0, 2));
  if (!existsSync(folder)) return undefined;
  const name = readdirSync(folder).find((file) => file.startsWith(sha256.slice(2)));
  return name ? join(folder, name) : undefined;
}

export function setFileMtime(home: Home, sha256: string, at: number): void {
  const file = storedPath(home, sha256);
  if (!file) throw Error(`BLOCKED: the evidence store holds no file for ${sha256}`);
  utimesSync(file, at / 1000, at / 1000);
}

export function storedBytes(home: Home, sha256: string): Buffer | undefined {
  const file = storedPath(home, sha256);
  return file ? readFileSync(file) : undefined;
}

export async function openHomeStore(home: Home, now: number): Promise<EvidenceStore> {
  return openEvidenceStore({ root: home.evidence, now: () => now });
}

export async function readThroughStore(home: Home, now: number, sha256: string): Promise<Buffer | undefined> {
  const store = await openEvidenceStore({ root: home.evidence, now: () => now, readOnly: true });
  return store.read(sha256).then((bytes) => Buffer.from(bytes), () => undefined);
}

export function askStatus(home: Home, id: string): string | undefined {
  const db = new Database(home.ledger, { readonly: true, fileMustExist: true });
  try {
    return (db.prepare('SELECT status FROM asks WHERE id = ?').get(id) as { status: string } | undefined)?.status;
  } finally {
    db.close();
  }
}

const CORE: Connection = { writer: 'core', actor: 'you', scope: 'you' };

export function decisionCiting(sha256: string, at: number): EventInput {
  return {
    v: 1, id: ulid(at), kind: 'decision.created', ts: at, evidence: [sha256],
    data: { key: createHash('sha256').update(`decision ${sha256}`).digest('hex'), scope: `repo:${ulid(at, '0000000000000000d001')}`, answer: 'merge', ask: `ask:${ulid(at, '0000000000000000a001')}` },
  };
}

export function claimCiting(sha256: string, at: number): EventInput {
  return {
    v: 3, id: ulid(at), kind: 'claim.made', ts: at, evidence: [sha256],
    data: { task_ref: `task:${ulid(at, '0000000000000000c001')}`, attempt: 1, commit: '0c5e145756bbdaef4d9b8bdaca2d0bd0f900ed46', scope: 'session', predictions: [{ check: 'unit', expects: 'passed', at }], hash: createHash('sha256').update(`claim ${sha256}`).digest('hex') },
  };
}

export function openAskCiting(sha256: string, at: number): EventInput {
  return {
    v: 6, id: ulid(at), kind: 'ask.created', ts: at, evidence: [sha256],
    data: {
      kind: 'authority', may_answer: 'trusted_path', question: 'Approve a budget of $4.00 for task:item42?',
      options: [{ id: 'approve', label: 'Approve $4.00', decision: 'allow' }, { id: 'decline', label: 'Do not fund it', decision: 'deny' }],
      recommended: null, deadline: at + 120 * DAY, fallback: 'you', default: 'decline', provisional: false, owner: 'you',
      key: createHash('sha256').update(`ask ${sha256}`).digest('hex'),
      pinned_to: { kind: 'commit', ref: '1b9d9ab15d6372fa7f019e1632f27774fd80212a' },
      action: { kind: 'budget.issue', scope: { kind: 'issue', ref: 'task:item42' }, runs: 1, cap_usd: 4, ends: at + 120 * DAY },
    },
  };
}

export async function appendCitingEvents(home: Home, store: EvidenceStore, at: number, events: EventInput[]): Promise<void> {
  const record = closeAfterTest(await openRecord({ path: home.ledger, now: () => at, evidence: store }));
  for (const event of events) await record.append(CORE, event);
  await record.close();
}

function hubEnv(home: string, clock: number): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = {};
  for (const [key, value] of Object.entries(process.env)) {
    if (key.startsWith('DEEP_') || key.startsWith('XDG_') || key.startsWith('CLAUDE') || key.startsWith('CODEX') || key === 'NODE_OPTIONS') continue;
    env[key] = value;
  }
  return { ...env, HOME: home, XDG_CONFIG_HOME: join(home, '.config'), XDG_CACHE_HOME: join(home, '.cache'), PATH: `${dirname(process.execPath)}:${process.env.PATH ?? '/usr/bin:/bin'}`, LC_ALL: 'C', DEEP_HUB_TEST_CLOCK: String(clock) };
}

export interface Hub {
  child: ChildProcess;
  root: string;
  stderr(): string;
  exit: Promise<unknown>;
}

export async function startHub(home: Home, clock: number): Promise<Hub> {
  const child = killAfterTest(spawn(process.execPath, [CLI, 'hub', 'run'], { cwd: REPO, env: hubEnv(home.home, clock), stdio: ['ignore', 'pipe', 'pipe'] }));
  let err = '';
  let out = '';
  child.stderr!.setEncoding('utf8').on('data', (d: string) => { err += d; });
  const exit = new Promise((resolve) => child.once('exit', resolve));
  const ready = await new Promise<boolean>((resolve) => {
    // deadline: bounds the wait for the hub's ready line, so a hub that never starts fails as BLOCKED instead of hanging.
    const timer = setTimeout(() => resolve(false), 60_000);
    child.stdout!.setEncoding('utf8').on('data', (d: string) => {
      out += d;
      const first = out.split('\n')[0];
      if (out.includes('\n')) {
        clearTimeout(timer);
        try { resolve((JSON.parse(first!) as { ready?: boolean }).ready === true); } catch { resolve(false); }
      }
    });
    void exit.then(() => { clearTimeout(timer); resolve(false); });
  });
  const hub: Hub = { child, root: home.root, stderr: () => err, exit };
  if (!ready) {
    await stopHub(hub);
    throw Error(`BLOCKED: the hub didn't start on the test's home (deep hub run): ${err.slice(0, 2000) || out.slice(0, 2000)}`);
  }
  return hub;
}

export async function stopHub(hub: Hub): Promise<void> {
  if (hub.child.exitCode !== null || hub.child.signalCode !== null) return;
  hub.child.kill('SIGTERM');
  // deadline: bounds the wait for the hub's exit after SIGTERM; a hub still there is then killed by its PID.
  const stopped = await Promise.race([hub.exit.then(() => true), new Promise((resolve) => setTimeout(() => resolve(false), 15_000))]);
  if (!stopped) {
    hub.child.kill('SIGKILL');
    await hub.exit;
  }
}

export type Reply = { result: Record<string, unknown> } | { error: Record<string, unknown> };

export function callHub(hub: Hub, method: string, params: Record<string, unknown>, timeoutMs = 300_000): Promise<Reply> {
  const token = readFileSync(join(hub.root, 'control.token'), 'utf8').trim();
  return new Promise((done, fail) => {
    const socket = net.connect(join(hub.root, 'hub.sock'));
    let buffer = '';
    let step = 0;
    // deadline: bounds the wait for the hub's reply, so a hub that never answers fails as BLOCKED instead of hanging.
    const timer = setTimeout(() => { socket.destroy(); fail(Error(`BLOCKED: the hub gave no reply to ${method} within ${timeoutMs} ms`)); }, timeoutMs);
    socket.setEncoding('utf8');
    socket.on('error', (error) => { clearTimeout(timer); fail(error); });
    socket.on('data', (chunk: string) => {
      buffer += chunk;
      let i: number;
      while ((i = buffer.indexOf('\n')) >= 0) {
        let line: Record<string, unknown> | undefined;
        try { line = JSON.parse(buffer.slice(0, i)) as Record<string, unknown>; } catch { line = undefined; }
        buffer = buffer.slice(i + 1);
        if (step === 0) {
          step = 1;
          socket.write(`${JSON.stringify({ v: 1, hello: 'cli', token })}\n`);
        } else if (step === 1 && line?.role !== undefined) {
          step = 2;
          socket.write(`${JSON.stringify({ v: 1, id: 1, method, params })}\n`);
        } else if (step === 2 && line?.id === 1) {
          clearTimeout(timer);
          socket.destroy();
          done(line.error ? { error: line.error as Record<string, unknown> } : { result: (line.result ?? {}) as Record<string, unknown> });
        }
      }
    });
  });
}
