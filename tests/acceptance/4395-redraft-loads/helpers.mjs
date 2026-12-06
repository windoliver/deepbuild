import { execFileSync, spawn } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import net from 'node:net';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { NOW, REPO, buildRecord } from './fixture.mjs';

export const AC1 = '#4395.951dacbc';
export const NODE = process.execPath;
export const CLI = join(REPO, 'packages', 'cli', 'dist', 'main.js');
const PRELOAD = fileURLToPath(new URL('./preload.cjs', import.meta.url));
export const HOT = ['events', 'asks', 'sessions', 'claims', 'runs', 'verdicts', 'commits', 'turn_events', 'attempts', 'leases', 'wiki_claims', 'wiki_sources', 'session_files', 'returns'];

export function deepHook() {
  const built = ['release', 'debug'].map((profile) => join(REPO, 'target', profile, 'deep-hook')).find((file) => existsSync(file));
  try {
    const pkg = execFileSync(NODE, ['-e', `console.log(require.resolve('@deepbuild/deep-hook-${process.platform}-${process.arch}/package.json'))`], { cwd: REPO, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
    const hook = join(dirname(pkg), 'bin', 'deep-hook');
    return existsSync(hook) ? hook : built;
  } catch {
    return built;
  }
}

export async function thirtyDayRecord(t) {
  if (!deepHook()) throw Error('BLOCKED: no deep-hook is built (target/release, target/debug or its npm package), and the hub stops at its start without one; run cargo build --locked -p deep-hook first');
  const base = realpathSync(mkdtempSync(join(tmpdir(), 'loads4395-')));
  t.after(() => rmSync(base, { recursive: true, force: true }));
  return buildRecord(base);
}

export function startHub(home, statements) {
  const confirm = join(home, 'confirm');
  writeFileSync(confirm, 'confirmed\n');
  const env = {
    PATH: `${dirname(NODE)}:/usr/bin:/bin:/usr/sbin:/sbin`,
    HOME: home,
    XDG_CONFIG_HOME: join(home, '.config'),
    XDG_CACHE_HOME: join(home, '.cache'),
    CODEX_HOME: join(home, '.codex'),
    LC_ALL: 'C',
    TZ: 'UTC',
    NO_COLOR: '1',
    DEEP_HUB_TEST_CONFIRM: confirm,
    LOADS_NOW_4395: String(NOW),
    ...(statements ? { LOADS_STATEMENTS_4395: statements } : {}),
  };
  const child = spawn(NODE, ['--require', PRELOAD, CLI, 'hub', 'run'], { cwd: home, env, stdio: ['ignore', 'pipe', 'pipe'] });
  let stderr = '';
  child.stderr.setEncoding('utf8').on('data', (d) => (stderr = (stderr + d).slice(-20_000)));
  const exited = new Promise((done) => child.on('close', (code) => done(code)));
  const ready = new Promise((done) => {
    let out = '';
    child.stdout.setEncoding('utf8').on('data', (d) => {
      out += d;
      const at = out.indexOf('\n');
      if (at < 0) return;
      try {
        done(JSON.parse(out.slice(0, at)));
      } catch {
        done(undefined);
      }
    });
    exited.then(() => done(undefined));
  });
  const stop = async () => {
    if (child.exitCode === null && child.signalCode === null) child.kill('SIGTERM');
    await exited;
  };
  return { ready, stop, stderr: () => stderr, root: join(home, '.deepbuild') };
}

export async function connectedHub(t, home, statements) {
  const hub = startHub(home, statements);
  t.after(() => hub.stop());
  const ready = await hub.ready;
  if (!ready || ready.ready !== true) throw Error(`BLOCKED: the hub did not start on the 30-day record:\n${hub.stderr().slice(-3000)}`);
  const token = readFileSync(join(hub.root, 'control.token'), 'utf8').trim();
  const request = await connect(ready.socket, token);
  t.after(() => request.close());
  return { hub, request };
}

export function connect(socket, token) {
  return new Promise((connected, refused) => {
    const sock = net.connect(socket);
    const waiting = new Map();
    let buffer = '';
    let step = 0;
    let next = 1;
    const request = (method, params = {}) => new Promise((done, fail) => {
      const id = next++;
      waiting.set(id, { done, fail, method });
      sock.write(`${JSON.stringify({ v: 1, id, method, params })}\n`);
    });
    request.close = () => sock.destroy();
    sock.setEncoding('utf8');
    sock.on('error', (error) => {
      refused(error);
      for (const { fail } of waiting.values()) fail(error);
    });
    sock.on('data', (chunk) => {
      buffer += chunk;
      let at;
      while ((at = buffer.indexOf('\n')) >= 0) {
        const line = JSON.parse(buffer.slice(0, at));
        buffer = buffer.slice(at + 1);
        if (step === 0) {
          step = 1;
          sock.write(`${JSON.stringify({ v: 1, hello: 'cli', token })}\n`);
        } else if (step === 1 && line.role !== undefined) {
          step = 2;
          connected(request);
        } else if (step === 1 && line.error) {
          sock.destroy();
          refused(Error(`the hub refused the hello: ${JSON.stringify(line.error)}`));
        } else if (step === 2 && waiting.has(line.id)) {
          const { done, fail, method } = waiting.get(line.id);
          waiting.delete(line.id);
          if (line.error) fail(Error(`${method} refused: ${JSON.stringify(line.error)}`));
          else done(line.result);
        }
      }
    });
  });
}

export const sizeOf = (file) => (existsSync(file) ? readFileSync(file).length : 0);

export function statementsRun(file, from, to) {
  const text = existsSync(file) ? readFileSync(file) : Buffer.alloc(0);
  const defined = new Map();
  const run = new Set();
  let at = 0;
  for (const line of text.toString('utf8').split('\n')) {
    const start = at;
    at += Buffer.byteLength(line) + 1;
    if (!line) continue;
    const entry = JSON.parse(line);
    if (entry.define) defined.set(entry.define, entry);
    else if (start >= from && start < to) run.add(entry.ran);
  }
  const bySql = new Map();
  for (const key of run) {
    const entry = defined.get(key);
    if (entry && !bySql.has(entry.sql)) bySql.set(entry.sql, entry.params);
  }
  return [...bySql].map(([sql, params]) => ({ sql, params }));
}

const KEYWORDS = new Set(['where', 'join', 'on', 'left', 'inner', 'outer', 'cross', 'natural', 'order', 'group', 'limit', 'set', 'using', 'indexed', 'not', 'window', 'union', 'except', 'intersect', 'values', 'having', 'as', 'and', 'or', 'select', 'from', 'returning']);

function namesOf(sql) {
  const names = new Map(HOT.map((table) => [table, table]));
  for (const table of HOT) {
    for (const found of sql.matchAll(new RegExp(`\\b${table}\\s+(?:AS\\s+)?([A-Za-z_][A-Za-z0-9_]*)\\b`, 'gi'))) {
      if (!KEYWORDS.has(found[1].toLowerCase())) names.set(found[1], table);
    }
  }
  return names;
}

export function plansOf(ledger, statements) {
  const Database = createRequire(join(REPO, 'packages', 'record', 'package.json'))('better-sqlite3');
  const db = new Database(ledger, { readonly: true, fileMustExist: true });
  try {
    return statements.map(({ sql, params }) => {
      let lines;
      try {
        const explain = db.prepare(`EXPLAIN QUERY PLAN ${sql}`);
        const args = Array.isArray(params) ? params : [];
        lines = explain.all(...args).map((row) => row.detail);
      } catch (error) {
        lines = [`UNPLANNED ${error.message}`];
      }
      const names = namesOf(sql);
      const read = lines.map((detail) => /^(SCAN|SEARCH) (?:TABLE )?(\S+)(?: AS (\S+))?(.*)$/.exec(detail)).filter(Boolean)
        .map(([detail, how, name, alias, rest]) => ({ detail, how, table: names.get(name) ?? names.get(alias ?? '') ?? null, indexed: /USING (?:COVERING )?INDEX|USING INTEGER PRIMARY KEY|USING ROWID/.test(rest) }))
        .filter(({ table }) => table !== null);
      return { sql: sql.replace(/\s+/g, ' ').trim(), lines, read };
    });
  } finally {
    db.close();
  }
}

export const unintendedScans = (plans) => plans.flatMap((plan) => plan.read.filter(({ how, indexed }) => how === 'SCAN' && !indexed).map(({ detail, table }) => `${table}: ${detail} in ${plan.sql.slice(0, 220)}`));
