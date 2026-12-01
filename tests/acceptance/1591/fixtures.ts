import { spawn } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import net from 'node:net';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import Database from 'better-sqlite3';
import { openRecord, PROJECTIONS, type Replaying } from '../../../packages/record/src/index.ts';

export const REPO = fileURLToPath(new URL('../../../', import.meta.url));
const OLDER = join(REPO, 'packages/record/test/fixtures/older');
const OLDER_FOLD = join(REPO, 'packages/record/test/fixtures/older-fold');
export const GENERATE = 'node packages/record/test/older-fixtures.mjs all';
const CLI = join(REPO, 'packages/cli/dist/main.js');
export const NODE = process.execPath;
export const FOLD_EVENTS = 1000;
export const NOW = 1_764_000_000_000;

export const AC = {
  opens: '#1591.0ec68b7e',
  dropped: '#1591.8b372a87',
  uncovered: '#1591.a18cf8e3',
  fold: '#1591.09789310',
  once: '#1591.f6e8bec4',
  typed: '#1591.7ba99fce',
} as const;

interface Recorded { columns: string[]; rows: unknown[][] }
interface Projection { commit: string; events: number; tables: Record<string, Recorded> }
export interface Shape { commit: string; tables: Record<string, string[]>; kinds: Record<string, number[]> }
export interface Fixture { name: string; record: string; projection: Projection; shape: Shape }
type Obj = { [key: string]: unknown };

export function requireRecordBuilt(): void {
  if (!existsSync(join(REPO, 'packages/record/dist/versions.json'))) throw Error('BLOCKED: packages/record is not built (no dist/versions.json); run npm run build --workspaces first');
}

const readJson = <T>(file: string): T => JSON.parse(readFileSync(file, 'utf8')) as T;

export function olderFixtures(): Fixture[] {
  const names = existsSync(OLDER) ? readdirSync(OLDER).filter((name) => existsSync(join(OLDER, name, 'record.db'))).sort() : [];
  if (names.length === 0) throw Error(`BLOCKED: no fixture record under packages/record/test/fixtures/older; run ${GENERATE}`);
  return names.map((name) => {
    const dir = join(OLDER, name);
    for (const file of ['projection.json', 'shape.json']) if (!existsSync(join(dir, file))) throw Error(`BLOCKED: fixture ${name} has no ${file}; run ${GENERATE}`);
    return { name, record: join(dir, 'record.db'), projection: readJson<Projection>(join(dir, 'projection.json')), shape: readJson<Shape>(join(dir, 'shape.json')) };
  });
}

export function foldFixture(): { record: string; projection: Projection } {
  const record = join(OLDER_FOLD, 'record.db');
  if (!existsSync(record) || !existsSync(join(OLDER_FOLD, 'projection.json'))) throw Error(`BLOCKED: no fixture record under packages/record/test/fixtures/older-fold; run ${GENERATE}`);
  return { record, projection: readJson<Projection>(join(OLDER_FOLD, 'projection.json')) };
}

const temps: string[] = [];
export function tempDir(prefix = 'd1591-'): string {
  const dir = mkdtempSync(join(tmpdir(), prefix));
  temps.push(dir);
  return dir;
}
export function removeTemps(): void {
  for (const dir of temps.splice(0)) rmSync(dir, { recursive: true, force: true });
}
export function copyOf(file: string, name = 'ledger.db'): string {
  const to = join(tempDir(), name);
  copyFileSync(file, to);
  return to;
}

const cell = (value: unknown): unknown => {
  if (value === null || value === undefined) return null;
  if (typeof value === 'bigint') return `int:${value}`;
  if (typeof value === 'number') return Number.isInteger(value) ? `int:${value}` : value;
  if (typeof value === 'string') return `text:${value}`;
  if (Buffer.isBuffer(value)) return `blob:${value.toString('hex')}`;
  return `other:${String(value)}`;
};

interface TableInfo { name: string; virtual: boolean; columns: string[] }
export function tablesOf(file: string): TableInfo[] {
  const db = new Database(file, { readonly: true, fileMustExist: true });
  try {
    const all = db.prepare("SELECT name, sql FROM sqlite_schema WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name").all() as { name: string; sql: string | null }[];
    const virtual = all.filter((t) => /^CREATE VIRTUAL TABLE/i.test(t.sql ?? '')).map((t) => t.name);
    return all.filter((t) => !virtual.some((v) => t.name.startsWith(`${v}_`))).map((t) => ({
      name: t.name,
      virtual: virtual.includes(t.name),
      columns: (db.prepare('SELECT name FROM pragma_table_info(?)').all(t.name) as { name: string }[]).map((c) => c.name),
    }));
  } finally {
    db.close();
  }
}

function rowsOf(file: string, table: string, columns: readonly string[]): string[] {
  const db = new Database(file, { readonly: true, fileMustExist: true });
  db.defaultSafeIntegers(true);
  try {
    const rows = db.prepare(`SELECT ${columns.map((c) => `"${c}"`).join(', ')} FROM "${table}"`).raw(true).all() as unknown[][];
    return rows.map((row) => JSON.stringify(row.map(cell))).sort();
  } finally {
    db.close();
  }
}

export function rebuildReadings(file: string): number {
  const db = new Database(file, { readonly: true, fileMustExist: true });
  try {
    const has = db.prepare("SELECT 1 FROM sqlite_schema WHERE type = 'table' AND name = 'meta'").get();
    const said = has ? (db.prepare("SELECT value FROM meta WHERE key = 'rebuilds'").get() as { value: string } | undefined)?.value : undefined;
    const kept = said === undefined ? [] : (JSON.parse(said) as unknown);
    return Array.isArray(kept) ? kept.length : 0;
  } finally {
    db.close();
  }
}

export async function openAndClose(path: string): Promise<{ replayed: number }> {
  let told = 0;
  const record = await openRecord({ path, now: () => NOW, replaying: (at?: Replaying) => { if (at === undefined) told++; } });
  await record.close();
  return { replayed: told };
}

const asText = (rows: unknown[]): string => JSON.stringify(rows, (_, v: unknown) => (typeof v === 'bigint' ? `${v}n` : v));
export async function projectionsOf(path: string, replay: boolean): Promise<{ tables: Map<string, unknown[]>; replayed: number }> {
  let told = 0;
  const record = await openRecord({ path, now: () => NOW, replaying: (at?: Replaying) => { if (at === undefined) told++; } });
  try {
    if (replay) await record.rebuild();
    const tables = new Map<string, unknown[]>();
    for (const name of PROJECTIONS) tables.set(name, (await record.table(name)).rows);
    return { tables, replayed: told };
  } finally {
    await record.close();
  }
}

export function firstDiffering(opened: Map<string, unknown[]>, replayed: Map<string, unknown[]>): string | undefined {
  for (const name of PROJECTIONS) {
    const a = opened.get(name) ?? [];
    const b = replayed.get(name) ?? [];
    if (asText(a) === asText(b)) continue;
    const at = a.findIndex((row, i) => asText([row]) !== asText([b[i]]));
    const n = at < 0 ? a.length : at;
    return `${name} (${a.length} rows opened, ${b.length} replayed; first difference at row ${n + 1}: opened ${asText([a[n]]).slice(0, 400)}, replayed ${asText([b[n]]).slice(0, 400)})`;
  }
  return undefined;
}

export function mismatches(f: Fixture, opened: string): string[] {
  const now = new Map(tablesOf(opened).map((t) => [t.name, t.columns]));
  const out: string[] = [];
  for (const [table, recorded] of Object.entries(f.projection.tables)) {
    const columns = now.get(table);
    if (!columns) {
      out.push(`${f.name}: table ${table} is gone, recorded with ${recorded.rows.length} rows`);
      continue;
    }
    const kept = recorded.columns.filter((c) => columns.includes(c));
    const want = recorded.rows.map((row) => JSON.stringify(kept.map((c) => row[recorded.columns.indexOf(c)]))).sort();
    const have = rowsOf(opened, table, kept);
    if (have.length !== want.length) {
      out.push(`${f.name}: ${table} holds ${have.length} rows, recorded ${want.length}`);
      continue;
    }
    const at = want.findIndex((row, i) => row !== have[i]);
    if (at >= 0) out.push(`${f.name}: ${table} (${kept.join(', ')}) recorded ${want[at]!.slice(0, 400)}, opened ${have[at]!.slice(0, 400)}`);
  }
  return out;
}

export function droppedColumns(f: Fixture, opened: string): string[] {
  const now = new Map(tablesOf(opened).map((t) => [t.name, t.columns]));
  const out: string[] = [];
  for (const [table, recorded] of Object.entries(f.projection.tables)) {
    for (const column of recorded.columns) if (!(now.get(table) ?? []).includes(column)) out.push(`${f.name}: ${table}.${column}`);
  }
  return out;
}

export function currentKinds(): Record<string, number[]> {
  const kinds = new Map<string, number[]>();
  const folder = join(REPO, 'packages/contracts/schemas');
  for (const file of readdirSync(folder).filter((f) => f.endsWith('.json')).sort()) {
    const schema = readJson<{ properties?: { kind?: { const?: unknown }; v?: { const?: unknown } } }>(join(folder, file));
    const kind = schema.properties?.kind?.const;
    const v = schema.properties?.v?.const;
    if (typeof kind === 'string' && typeof v === 'number') kinds.set(kind, [...(kinds.get(kind) ?? []), v].sort((a, b) => a - b));
  }
  return Object.fromEntries([...kinds].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)));
}

export function shapeDiff(from: Pick<Shape, 'tables' | 'kinds'>, to: Pick<Shape, 'tables' | 'kinds'>): string[] {
  const out: string[] = [];
  for (const [table, columns] of Object.entries(to.tables)) {
    const had = from.tables[table];
    if (!had) out.push(`table ${table} added`);
    else for (const c of columns) if (!had.includes(c)) out.push(`column ${table}.${c} added`);
  }
  for (const [table, columns] of Object.entries(from.tables)) {
    const has = to.tables[table];
    if (!has) out.push(`table ${table} removed`);
    else for (const c of columns) if (!has.includes(c)) out.push(`column ${table}.${c} removed`);
  }
  for (const [kind, versions] of Object.entries(to.kinds)) for (const v of versions) if (!(from.kinds[kind] ?? []).includes(v)) out.push(`kind ${kind}@${v} added`);
  for (const [kind, versions] of Object.entries(from.kinds)) for (const v of versions) if (!(to.kinds[kind] ?? []).includes(v)) out.push(`kind ${kind}@${v} removed`);
  return out;
}

function deepHook(): string | undefined {
  const supplied = process.env.DEEP_BIN_DIR;
  const target = process.env.CARGO_TARGET_DIR ?? join(REPO, 'target');
  const found = [...(supplied ? [join(supplied, 'deep-hook')] : []), ...['release', 'debug'].map((profile) => join(target, profile, 'deep-hook'))].filter((file) => existsSync(file));
  return supplied && found[0]?.startsWith(supplied) ? found[0] : found.sort((a, b) => statSync(b).mtimeMs - statSync(a).mtimeMs)[0];
}
export function requireHubBuilt(): void {
  if (!existsSync(CLI)) throw Error('BLOCKED: no built CLI at packages/cli/dist/main.js; run npm run build --workspaces first');
  if (!deepHook()) throw Error('BLOCKED: no deep-hook is built under target/; run cargo build --locked -p deep-hook first');
}

interface World { dir: string; home: string; root: string; work: string; ledger: string }
export function world(record: string): World {
  const dir = tempDir();
  const w: World = { dir, home: join(dir, 'h'), root: join(dir, 'r'), work: join(dir, 'w'), ledger: join(dir, 'r', 'ledger.db') };
  for (const folder of [w.home, w.root, w.work, join(w.home, '.deepbuild')]) mkdirSync(folder, { recursive: true, mode: 0o700 });
  copyFileSync(record, w.ledger);
  writeFileSync(join(w.home, '.deepbuild', 'config.json'), `${JSON.stringify({ hub: { address: `unix:${join(w.root, 'hub.sock')}` } })}\n`);
  return w;
}
function childEnv(w: World): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = {};
  for (const [key, value] of Object.entries(process.env)) {
    if (/^(DEEP_|XDG_|CLAUDE|CODEX|ANTHROPIC_|OPENAI_|GH_|GITHUB_|AI_AGENT|VITEST)/.test(key) || key === 'NODE_OPTIONS') continue;
    env[key] = value;
  }
  return { ...env, HOME: w.home, XDG_CONFIG_HOME: join(w.home, '.config'), XDG_CACHE_HOME: join(w.home, '.cache'), PATH: `${dirname(NODE)}:/usr/bin:/bin:/usr/sbin:/sbin`, LC_ALL: 'C' };
}

interface Ran { code: number | null; said: string }
export function deep(w: World, args: readonly string[], ms: number): Promise<Ran> {
  return new Promise((resolve) => {
    const child = spawn(NODE, [CLI, ...args], { cwd: w.work, env: childEnv(w), stdio: ['ignore', 'pipe', 'pipe'] });
    let said = '';
    child.stdout.setEncoding('utf8').on('data', (chunk: string) => { said += chunk; });
    child.stderr.setEncoding('utf8').on('data', (chunk: string) => { said += chunk; });
    // deadline: a command that never ends is ended here, and its test fails on the missing exit code
    const timer = setTimeout(() => { child.kill('SIGKILL'); }, ms);
    child.on('close', (code) => { clearTimeout(timer); resolve({ code, said: said.split(w.dir).join('<tmp>').slice(-2000) }); });
  });
}

type Answer = { kind: 'answer'; result: Obj } | { kind: 'refusal'; error: unknown } | { kind: 'none'; why: string };
export function call(root: string, method: string, params: Obj, ms: number): Promise<Answer> {
  let token: string;
  try {
    token = readFileSync(join(root, 'control.token'), 'utf8').trim();
  } catch {
    return Promise.resolve({ kind: 'none', why: 'the hub wrote no control token' });
  }
  return new Promise((resolve) => {
    const sock = net.connect(join(root, 'hub.sock'));
    let rest = '';
    let step = 0;
    const finish = (answer: Answer): void => { clearTimeout(timer); sock.destroy(); resolve(answer); };
    // deadline: a hub that never answers ends the call as the caller's failure
    const timer = setTimeout(() => finish({ kind: 'none', why: `no answer to ${method} within ${ms} ms` }), ms);
    sock.setEncoding('utf8');
    sock.on('error', (error: NodeJS.ErrnoException) => finish({ kind: 'none', why: error.code ?? error.message }));
    sock.on('close', () => finish({ kind: 'none', why: 'the hub closed the connection' }));
    sock.on('data', (chunk: string) => {
      rest += chunk;
      for (let i = rest.indexOf('\n'); i >= 0; i = rest.indexOf('\n')) {
        const line = JSON.parse(rest.slice(0, i)) as Obj;
        rest = rest.slice(i + 1);
        if (step === 0) {
          step = 1;
          sock.write(`${JSON.stringify({ v: 1, hello: 'cli', token })}\n`);
        } else if (step === 1) {
          if (line.error) return finish({ kind: 'refusal', error: line.error });
          step = 2;
          sock.write(`${JSON.stringify({ v: 1, id: 'call', method, params })}\n`);
        } else if (line.id === 'call') {
          return finish(line.error ? { kind: 'refusal', error: line.error } : { kind: 'answer', result: (line.result ?? {}) as Obj });
        }
      }
    });
  });
}

export async function stopHub(w: World, pid: number | undefined): Promise<void> {
  if (!existsSync(join(w.root, 'hub.sock'))) return;
  const stopped = await deep(w, ['hub', 'stop', '--root', w.root], 60_000);
  if (stopped.code === 0 || pid === undefined) return;
  try { process.kill(pid, 'SIGKILL'); } catch { return; }
}

export function eventIds(file: string): Set<string> {
  const db = new Database(file, { readonly: true, fileMustExist: true });
  try {
    return new Set((db.prepare('SELECT id FROM events').all() as { id: string }[]).map((r) => r.id));
  } finally {
    db.close();
  }
}
